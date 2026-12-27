"""Long-term memory for the companion: learn short facts, use them quietly, forget on request.

What is stored: one short sentence per fact (people, patterns, goals, moments, habits, open threads),
with provenance (source + connection tag + time). What is NOT stored: her words, transcripts, audio.
New facts are written as status "candidate" (shown on the shelf for her to keep, correct or delete)
and are used tentatively in replies, so the companion stops starting from zero each time.

Rules kept here (each covered by test_remember.py):
  * Crisis turns are never mined for memories, and the model is not asked about them.
  * Synthetic fixture rows are never fed to the model.
  * Numbers that look like identifiers, emails and over-long text are dropped before saving.
  * "Forget that" deletes the most recently touched memory through the store's logged, scrubbed delete.
  * Every saved memory stays findable: the few that fit in a prompt are chosen by what she just said,
    then by how recently they came up. Nothing ages out on its own.
  * A new fact is dropped as a repeat only when a saved memory already says all of it. When it says the
    opposite ("no longer", "stopped"), it becomes the current one and the old one is shown as the past.
  * Extraction runs on the local model only (same loopback-only client as replies).
"""
from __future__ import annotations

import json
import logging
import re
import time
from dataclasses import dataclass
from math import log as ln
from typing import Callable, Dict, Iterable, List, Optional

from .companion import LlmSettings
from .llm import stream_chat

log = logging.getLogger("uvicorn.error")

CATEGORIES = ("people", "patterns", "goals", "moments", "habits", "threads")
MAX_NEW_PER_TURN = 2
MIN_LEN, MAX_LEN = 12, 200
PROMPT_MAX_ITEMS = 14
PROMPT_MAX_CHARS = 1400          # notes only; the header is not counted
PROMPT_MATCHED = 6               # at most this many looked up from what she just said
PROMPT_RECENT = 4                # always room for the newest ones, confirmed or not
KNOWN_FOR_EXTRACTION = 15
SOLID = {"confirmed", "corrected", "reinforced"}

EXTRACT_SYSTEM = (
    "You keep notes for a gentle companion. From what she just said, write down at most two lasting facts "
    "worth remembering: people in her life and how she relates to them, recurring patterns, goals, meaningful "
    "moments, habits, and open threads worth following up. Write each as one short sentence about her in the "
    "third person, for example: Dana, a coworker, often talks over her in meetings. "
    "Skip small talk, passing moods, anything you are guessing, medical or psychiatric labels, and anything "
    "about harming herself. Never write phone, account, ID or street-address details. "
    "If something already known has changed, write how it is now in full, for example: She no longer lives with Sam. "
    "If nothing is worth keeping, answer []. Answer with JSON only: a list of objects "
    '{"category": "people|patterns|goals|moments|habits|threads", "text": "..."}.'
)

MEMORY_HEADER = (
    "\n\nWHAT YOU REMEMBER ABOUT HER\n"
    "These are real notes from earlier conversations. Use them quietly, the way a friend who listens would: let one "
    "shape your reply only when it truly fits; never list them or announce that you remember. Items marked tentative "
    "may be wrong, so hold them lightly. Each shows the day it last came up; if two disagree, trust the later one. If she says something that differs, trust her now. Never say that you cannot "
    "remember past conversations or that each time starts fresh."
)
NOTHING_YET = "You have not learned anything lasting about her yet; you are still getting to know her."

_STOP = frozenset("the and for with that this she her has have had was were are about from into over when then they them their his him not but who what you your".split())
_ID_LIKE = re.compile(r"\d{6,}|\b\d{3}[-. ]\d{2,3}[-. ]\d{3,4}\b|@|https?://", re.I)
_FORGET = re.compile(
    r"^\W*(?:(?:please|hey|okay|ok|um|uh|actually|and|so)\W+)*(?:(?:can|could|would) you\W+)?(?:just\W+)?"
    r"(?:(?:forget|erase|delete|remove)\s+(?:that|it|this|what i (?:just )?(?:said|told you))\b"
    r"|(?:don'?t|do not)\s+remember\s+(?:that|it|this)\b)",
    re.I,
)
FORGOT_REPLY = "Okay. It's gone."
NOTHING_TO_FORGET_REPLY = "There's nothing from today that I'm holding onto."


def is_forget_request(text: str) -> bool:
    return bool(_FORGET.search(text.strip()))


# Words that say nothing about which memory is meant.
_LOOKUP_STOP = _STOP | frozenset(
    "a an i me my mine we us our im ive id ill it its is am be been being do does did done doing dont didnt can cant could "
    "would should will wont to of in on at as so if or no not yes yeah ok okay oh um uh well just really very much more "
    "some any all also too again still even ever never now today yesterday tomorrow tonight day time thing things lot bit "
    "like know think feel feels feeling felt want wants wanted need say says said tell told talk talked get gets got go "
    "goes going went come came make made take took see saw good bad there here how why where because one out up down off "
    "by he him himself herself myself often always sometimes remember something anything someone".split()
)
# A few plain family and work words that mean the same person or place.
_SAME = {word: group[0] for group in (
    ("mother", "mom", "mum", "mama", "mommy", "mummy"), ("father", "dad", "papa", "daddy"),
    ("sister", "sis"), ("brother", "bro"), ("grandmother", "grandma", "granny", "nana"),
    ("grandfather", "grandpa", "granddad"), ("boss", "manager", "supervisor"), ("work", "job", "office"),
    ("child", "kid", "children"), ("coworker", "colleague"),
) for word in group}


def _stem(word: str) -> str:
    for ending in ("ing", "ed", "es", "s"):
        if word.endswith(ending) and len(word) - len(ending) >= 4 and not word.endswith("ss"):
            word = word[: -len(ending)]
            break
    if len(word) > 4 and word[-1] == word[-2]:      # planning -> plann -> plan
        word = word[:-1]
    return word[:-1] if len(word) > 4 and word[-1] in "ey" else word


def lookup_terms(text: str) -> frozenset:
    """The words worth looking a memory up by: names and subjects, lightly normalised."""
    found = set()
    for word in re.findall(r"[^\W\d_]+(?:['\u2019][^\W\d_]+)?", text.lower()):
        word = re.sub(r"['\u2019]s$", "", word).replace("'", "").replace("\u2019", "")
        if len(word) < 2 or word in _LOOKUP_STOP:
            continue
        plural = word[:-1] if word.endswith("s") else word
        found.add(_SAME.get(word) or _SAME.get(plural) or _stem(word))
    return frozenset(found)


def find_related(rows: List[dict], said: str, before: str = "", limit: int = PROMPT_MATCHED) -> List[dict]:
    """The saved memories that share subjects with what she just said, best match first.

    Plain word matching on this computer: no model call, no network, nothing derived is stored.
    Rare words count for more, so a name outweighs a word that half the notes contain. `before` is
    what she said just earlier, at half weight, so "she called again" can still find the right person.
    """
    now_terms, before_terms = lookup_terms(said), lookup_terms(before)
    if not rows or not (now_terms or before_terms):
        return []
    row_terms = [lookup_terms(row["text"]) for row in rows]
    seen_in: Dict[str, int] = {}
    for terms in row_terms:
        for term in terms:
            seen_in[term] = seen_in.get(term, 0) + 1
    scored = []
    for position, (row, terms) in enumerate(zip(rows, row_terms)):
        score = sum((1.0 if term in now_terms else 0.5) * ln(1 + len(rows) / seen_in[term])
                    for term in terms & (now_terms | before_terms))
        if score > 0:
            scored.append((-score, position, row))   # equal scores: the more recent one first
    scored.sort(key=lambda item: item[:2])
    return [row for _, _, row in scored[:limit]]


# Wording that turns a fact around or ends it, reduced to what it means.
_TURNS = (
    ("not", re.compile(r"\b(?:no longer|not|never|cannot|no|without)\b|n['\u2019]t\b", re.I)),
    ("stopped", re.compile(r"\b(?:stop(?:s|ped|ping)?|quit(?:s|ting)?|gave up|gives up|giving up)\b", re.I)),
    ("past", re.compile(r"\b(?:used to|formerly|former|previously|ex)\b", re.I)),
)
_SAYS_NOTHING_NEW = re.compile(r"\b(?:any ?more|any longer|again|now|currently|these days|still)\b", re.I)
_GLUE = frozenset(
    "a an the she her hers herself is are was were be been being am has have had do does did doe and that this who which "
    "in on at to of for with by about as it its often usually really very just also".split()
)


def _fact(text: str) -> tuple:
    """(what a note is about, how it is turned around), for telling a repeat from a change."""
    turns = frozenset(name for name, pattern in _TURNS if pattern.search(text))
    plain = _SAYS_NOTHING_NEW.sub(" ", text)
    for _, pattern in _TURNS:
        plain = pattern.sub(" ", plain)
    words = (re.sub(r"['\u2019]s$", "", w) for w in re.findall(r"\w+(?:['\u2019]\w+)?", plain.lower()))
    return frozenset(_SAME.get(w) or _stem(w) for w in words if w not in _GLUE), turns


def compare(saved: str, new: str) -> Optional[str]:
    """"same": the saved note already says all of the new one. "changed": the new one turns it around.

    None: they are about different things, or the new one has something the saved one lacks (another
    name, place or number, or more detail). Those are kept side by side, because words alone cannot
    tell "moved from Oslo to Boston" from "two friends who both play the violin".
    """
    (saved_words, saved_turns), (new_words, new_turns) = _fact(saved), _fact(new)
    shared = saved_words & new_words
    if not shared or len(shared) / len(saved_words | new_words) < 0.5:
        return None
    if saved_turns != new_turns:
        return "changed" if saved_words <= new_words or new_words <= saved_words else None
    return "same" if new_words <= saved_words else None


def parse_extraction(raw: str) -> List[Dict[str, str]]:
    """Pull a validated list of {category, text} out of whatever the model wrote."""
    start, end = raw.find("["), raw.rfind("]")
    if start < 0 or end <= start:
        return []
    try:
        data = json.loads(raw[start:end + 1])
    except ValueError:
        return []
    out: List[Dict[str, str]] = []
    for item in data if isinstance(data, list) else []:
        if not isinstance(item, dict):
            continue
        category = str(item.get("category", "")).strip().lower()
        text = " ".join(str(item.get("text", "")).split())
        if category not in CATEGORIES or not (MIN_LEN <= len(text) <= MAX_LEN) or _ID_LIKE.search(text):
            continue
        if not text.endswith((".", "!", "?")):
            text += "."
        out.append({"category": category, "text": text})
        if len(out) == MAX_NEW_PER_TURN:
            break
    return out


@dataclass
class Change:
    op: str                # "new" | "reinforced"
    id: int
    category: str
    status: str
    text: str


class MemoryKeeper:
    def __init__(self, store, llm_settings: Optional[LlmSettings], llm_call: Callable = stream_chat,
                 clock: Callable[[], float] = time.time):
        self.store = store
        self.llm_settings = llm_settings
        self.llm_call = llm_call
        self.clock = clock
        self.last_touched: Optional[int] = None
        self.failed = False              # the last extraction never reached the model; its words can be retried

    # ----- use -----
    def choose(self, said: str = "", before: str = "") -> List[dict]:
        """Which memories go into this prompt: what fits her words, then the newest, then the surest."""
        rows = self.store.memories_for_prompt()          # most recently mentioned first
        by_id = {r["id"]: r for r in rows}
        newer = {old: r["id"] for r in rows for old in r["replaces"] if old in by_id}

        def current(row: dict) -> dict:
            while row["id"] in newer:                    # an outdated note stands for what replaced it
                row = by_id[newer[row["id"]]]
            return row

        for row in rows:
            row["was"] = next((by_id[old]["text"] for old in reversed(row["replaces"]) if old in by_id), None)
        now = [r for r in rows if r["id"] not in newer]
        solid = [r for r in now if r["status"] in SOLID]
        chosen: Dict[int, dict] = {}
        used = 0
        for row in [current(r) for r in find_related(rows, said, before)] + now[:PROMPT_RECENT] + solid + now:
            if len(chosen) >= PROMPT_MAX_ITEMS:
                break
            size = len(self._line(row)) + 1
            if row["id"] in chosen or used + size > PROMPT_MAX_CHARS:
                continue
            chosen[row["id"]] = row
            used += size
        return list(chosen.values())

    @staticmethod
    def _line(row: dict) -> str:
        day = time.strftime("%d %b %Y", time.localtime(row["last_seen_at"]))
        was = " (Before this changed: %s)" % row["was"] if row["was"] else ""
        return "- (%s%s, %s) %s%s" % (row["category"], "" if row["status"] in SOLID else ", tentative", day, row["text"], was)

    def prompt_block(self, said: str = "", before: str = "") -> str:
        rows = self.choose(said, before)
        if not rows:
            return MEMORY_HEADER + "\n" + NOTHING_YET
        rows.sort(key=lambda row: row["status"] not in SOLID)      # stable: sure ones first, best match first within each
        return MEMORY_HEADER + "\n" + "\n".join(self._line(row) for row in rows)

    # ----- learn -----
    def extract_and_store(self, utterances: Iterable[str], session_tag: str) -> List[Change]:
        """Synchronous; call from a worker thread. Returns what changed so the page can be told."""
        self.failed = False
        said = [u.strip() for u in utterances if u and u.strip()]
        if not said or self.llm_settings is None:
            return []
        existing = self.store.memories_for_prompt()
        outdated = {old for r in existing for old in r["replaces"]}
        current = [r for r in existing if r["id"] not in outdated]      # the model must not echo a fact that has changed
        related = find_related(current, " ".join(said), limit=KNOWN_FOR_EXTRACTION)
        ids = {r["id"] for r in related}
        known = [r["text"] for r in (related + [r for r in current if r["id"] not in ids])[:KNOWN_FOR_EXTRACTION]]
        user = "Already known:\n" + ("\n".join("- " + k for k in known) or "(nothing yet)") + "\n\nShe said:\n" + "\n".join(said)
        messages = [{"role": "system", "content": EXTRACT_SYSTEM}, {"role": "user", "content": user}]
        try:
            raw = "".join(self.llm_call(self.llm_settings.base_url, self.llm_settings.model, messages,
                                        max_tokens=220, temperature=0.2))
        except Exception as error:   # never log what she said
            log.warning("hearth: memory extraction failed: %s: %s", type(error).__name__, str(error)[:200])
            self.failed = True
            return []
        changes: List[Change] = []
        for item in parse_extraction(raw):
            verdicts = [(compare(r["text"], item["text"]), r) for r in existing]
            same = next((r for verdict, r in verdicts if verdict == "same"), None)
            changed = [r["id"] for verdict, r in verdicts if verdict == "changed"]
            if same is not None:
                row = self.store.reinforce_memory(same["id"])
                if row is None:
                    continue
            else:
                row = self.store.add_memory(item["category"], item["text"], "candidate",
                                            {"source": "conversation", "session": session_tag, "extracted_at": self.clock()})
                existing.insert(0, row)
            if changed:
                self.store.replace_memories(row["id"], changed)
            self.last_touched = row["id"]
            changes.append(Change("new" if same is None else "reinforced", row["id"], row["category"], row["status"], row["text"]))
        return changes

    # ----- forget -----
    def forget_last(self) -> Optional[int]:
        """Delete the memory touched most recently in this connection. Returns its id, or None."""
        target, self.last_touched = self.last_touched, None
        if target is None:
            return None
        return target if self.store.delete_memory(target, reason="spoken_request") else None
