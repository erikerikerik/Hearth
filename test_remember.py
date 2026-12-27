"""Memory tests. Synthetic sentences only; the "model" is a fake that returns canned JSON."""
import asyncio
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from app.companion import LlmSettings
from app.remember import (FORGOT_REPLY, NOTHING_TO_FORGET_REPLY, PROMPT_MAX_CHARS, PROMPT_MAX_ITEMS, MemoryKeeper,
                          find_related, is_forget_request, lookup_terms, parse_extraction, compare)
from app.store import Store
from test_voice import FakeEngine, Harness, silence, tone

SETTINGS = LlmSettings("http://127.0.0.1:8081/v1", "fake", "Be kind.")
SYNTH = [{"id": 1, "category": "people", "text": "Seeded fixture about Dana the synthetic coworker", "status": "confirmed"}]


def make_store(tmp):
    return Store(Path(tmp) / "h.sqlite3", SYNTH, [], {})


def llm_with(facts, chat="That sounds like a lot."):
    """Fake model: extraction calls get JSON, ordinary calls get a short reply. Records every system prompt."""
    calls = []

    def call(base_url, model, messages, **kwargs):
        calls.append(messages[0]["content"])
        if "keep notes" in messages[0]["content"]:
            yield json.dumps(facts)
        else:
            yield chat
    call.calls = calls
    return call


class ParsingTests(unittest.TestCase):
    def test_accepts_valid_and_trims(self):
        out = parse_extraction('Sure: [{"category":"People","text":"Dana, a coworker, often talks over her"}]')
        self.assertEqual(out, [{"category": "people", "text": "Dana, a coworker, often talks over her."}])

    def test_rejects_junk(self):
        bad = ['not json', '[]', '{"a":1}', '[{"category":"feelings","text":"She is sad about work today"}]',
               '[{"category":"people","text":"short"}]', '[{"category":"people","text":"%s"}]' % ("x" * 300),
               '[{"category":"habits","text":"Her account number is 123456789 at the bank"}]',
               '[{"category":"habits","text":"Her email is someone@example.com for work"}]']
        for raw in bad:
            self.assertEqual(parse_extraction(raw), [], raw)

    def test_caps_at_two(self):
        items = [{"category": "habits", "text": "Walks every morning before work %d" % i} for i in range(5)]
        self.assertEqual(len(parse_extraction(json.dumps(items))), 2)

    def test_repeats_changes_and_different_facts(self):
        for saved, new, verdict in (
            ("Dana, a coworker, often talks over her in meetings.", "Her coworker Dana talks over her in meetings", "same"),
            ("She lives with Sam in Boston.", "She lives with Sam.", "same"),
            ("She doesn't live with Sam.", "She no longer lives with Sam.", "same"),
            ("She lives with Sam.", "She no longer lives with Sam.", "changed"),
            ("She lives with Sam.", "She doesn\u2019t live with Sam anymore.", "changed"),
            ("She no longer lives with Sam.", "She lives with Sam again.", "changed"),
            ("She is training for a marathon in spring.", "She stopped training for a marathon in spring.", "changed"),
            ("Her mother Ruth is in the hospital.", "Her mother Ruth is not in the hospital.", "changed"),
            ("She used to paint every weekend.", "She paints every weekend.", "changed"),
            ("Her sister Maya lives in Oslo.", "Her sister Maya lives in Boston.", None),
            ("She has 2 cats at home.", "She has 3 cats at home.", None),
            ("She likes her job.", "She wants a job.", None),
            ("Her friend Maya plays violin in the orchestra.", "Her friend Theo plays violin in the orchestra.", None),
            ("Her friend Maya plays violin in the orchestra.", "Her friend Theo no longer plays violin in the orchestra.", None),
            ("She lives with Sam.", "She lives with Sam in Boston.", None),
            ("She walks every morning.", "Her manager schedules Thursday meetings.", None),
        ):
            self.assertEqual(compare(saved, new), verdict, (saved, new))

    def test_forget_phrases(self):
        for yes in ("Forget that.", "please forget it", "Can you forget what I just said?", "Okay, don't remember that.", "delete this"):
            self.assertTrue(is_forget_request(yes), yes)
        for no in ("I can't forget that day.", "Forget about it, it's fine.", "I forgot my keys", "remember that for later"):
            self.assertFalse(is_forget_request(no), no)


class StoreAndKeeperTests(unittest.TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.store = make_store(self.tmp.name)

    def tearDown(self):
        self.store.close()
        self.tmp.cleanup()

    def test_synthetic_and_retired_are_never_used(self):
        self.store.add_memory("habits", "Walks every morning before work.", "candidate", {"source": "conversation"})
        retired = self.store.add_memory("habits", "Used to smoke cigars long ago.", "retired", {"source": "conversation"})
        texts = [r["text"] for r in self.store.memories_for_prompt()]
        self.assertEqual(texts, ["Walks every morning before work."])
        keeper = MemoryKeeper(self.store, SETTINGS)
        block = keeper.prompt_block()
        self.assertNotIn("Seeded fixture", block)
        self.assertNotIn("cigars", block)
        self.assertRegex(block, r"\(habits, tentative, \d\d \w{3} \d{4}\) Walks every morning")

    def test_empty_memory_never_claims_amnesia(self):
        block = MemoryKeeper(self.store, SETTINGS).prompt_block()
        self.assertIn("still getting to know her", block)
        self.assertIn("Never say that you cannot remember", block)

    def test_solid_memories_come_first_and_untagged(self):
        a = self.store.add_memory("people", "Her sister Maya lives far away.", "confirmed", {"source": "conversation"})
        self.store.add_memory("goals", "Wants to speak up earlier in meetings.", "candidate", {"source": "conversation"})
        lines = [l for l in MemoryKeeper(self.store, SETTINGS).prompt_block().splitlines() if l.startswith("- ")]
        self.assertTrue(lines[0].startswith("- (people, ") and "Her sister Maya" in lines[0])
        self.assertIn("tentative", lines[1])
        self.assertEqual(a["status"], "confirmed")

    def test_extract_stores_candidate_with_provenance_and_no_transcript(self):
        keeper = MemoryKeeper(self.store, SETTINGS, llm_with([{"category": "people", "text": "Dana, a coworker, often talks over her in meetings."}]))
        changes = keeper.extract_and_store(["Dana talked over me again in the meeting today"], "c-1")
        self.assertEqual([(c.op, c.status) for c in changes], [("new", "candidate")])
        row = self.store._conn.execute("SELECT text,status,provenance_json FROM memories WHERE id=?", (changes[0].id,)).fetchone()
        prov = json.loads(row["provenance_json"])
        self.assertEqual((prov["source"], prov["session"]), ("conversation", "c-1"))
        self.assertNotIn("talked over me again", row["provenance_json"])
        dump = json.dumps([dict(r) for r in self.store._conn.execute("SELECT * FROM memories")])
        self.assertNotIn("talked over me again", dump)           # her words are not stored anywhere in memories

    def test_repeat_reinforces_instead_of_duplicating(self):
        fact = [{"category": "people", "text": "Dana, a coworker, often talks over her in meetings."}]
        keeper = MemoryKeeper(self.store, SETTINGS, llm_with(fact))
        keeper.extract_and_store(["x"], "c-1")
        again = [{"category": "people", "text": "Her coworker Dana talks over her in meetings."}]
        keeper.llm_call = llm_with(again)
        changes = keeper.extract_and_store(["y"], "c-2")
        self.assertEqual([(c.op, c.status) for c in changes], [("reinforced", "reinforced")])
        self.assertEqual(len(self.store.memories_for_prompt()), 1)

    def test_kept_memory_stays_kept_when_repeated(self):
        row = self.store.add_memory("goals", "Wants to speak up earlier in meetings.", "confirmed", {"source": "conversation"})
        keeper = MemoryKeeper(self.store, SETTINGS, llm_with([{"category": "goals", "text": "She wants to speak up earlier in meetings."}]))
        keeper.extract_and_store(["x"], "c-1")
        self.assertEqual(self.store._conn.execute("SELECT status FROM memories WHERE id=?", (row["id"],)).fetchone()[0], "confirmed")

    def test_model_failure_is_quiet(self):
        def boom(*a, **k):
            raise ConnectionError("down")
            yield
        self.assertEqual(MemoryKeeper(self.store, SETTINGS, boom).extract_and_store(["hello there"], "c"), [])

    def test_forget_deletes_logs_and_leaves_no_residue(self):
        keeper = MemoryKeeper(self.store, SETTINGS, llm_with([{"category": "moments", "text": "Zebracorn sentinel moment she told me about."}]))
        change = keeper.extract_and_store(["x"], "c")[0]
        self.assertEqual(keeper.forget_last(), change.id)
        self.assertEqual(self.store.memories_for_prompt(), [])
        self.assertIn(("memory", str(change.id), "spoken_request"), [(d["entity_type"], d["entity_id"], d["reason"]) for d in self.store.deletion_log()])
        for f in Path(self.tmp.name).iterdir():
            self.assertNotIn(b"Zebracorn", f.read_bytes(), f.name)
        self.assertIsNone(keeper.forget_last())

    def test_memory_survives_a_new_connection(self):
        """The groundhog-day test: a second keeper on the same store sees what the first learned."""
        MemoryKeeper(self.store, SETTINGS, llm_with([{"category": "goals", "text": "Wants to speak up earlier in meetings."}])).extract_and_store(["x"], "c-1")
        later = MemoryKeeper(self.store, SETTINGS).prompt_block()
        self.assertIn("speak up earlier in meetings", later)


class LastingMemoryTests(unittest.TestCase):
    """She talks to it for a long time. What she said early on must still be there when it matters."""

    PEOPLE = ["Maya", "Theo", "Priya", "Hank", "Lucia", "Omar", "Greta", "Felix", "Nadia", "Boris"]
    TOPICS = ["pottery", "swimming", "guitar", "gardening", "baking", "chess", "running", "sewing", "painting", "sailing"]

    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.store = make_store(self.tmp.name)
        self.keeper = MemoryKeeper(self.store, SETTINGS)

    def tearDown(self):
        self.store.close()
        self.tmp.cleanup()

    def add(self, text, status="confirmed", category="people"):
        return self.store.add_memory(category, text, status, {"source": "conversation"})

    def notes(self, *args):
        return [l for l in self.keeper.prompt_block(*args).splitlines() if l.startswith("- ")]

    def fill(self, count, status="confirmed"):
        for i in range(count):
            self.add("%s from the %s group number %d is an acquaintance." % (
                self.PEOPLE[i % 10], self.TOPICS[(i // 10) % 10], i), status)

    def test_an_old_memory_comes_back_when_she_mentions_it(self):
        self.add("Her sister Wren moved to Oslo last spring.")
        self.fill(400)
        self.assertFalse([l for l in self.notes() if "Wren" in l])            # not carried all the time
        for said in ("I called Wren last night", "wren's birthday is soon", "I keep thinking about Oslo", "my sister is upset with me"):
            self.assertIn("Wren", self.notes(said)[0], said)

    def test_what_she_said_just_before_still_counts(self):
        self.add("Her sister Wren moved to Oslo last spring.")
        self.fill(100)
        self.assertTrue([l for l in self.notes("She called again and I didn't pick up", "I had a fight with Wren") if "Wren" in l])

    def test_unrelated_talk_does_not_drag_old_memories_in(self):
        rows = [self.add("Her sister Wren moved to Oslo last spring."), self.add("Her manager schedules Thursday meetings.")]
        self.assertEqual(find_related(rows, "I am just so tired today, you know?"), [])
        self.assertEqual(find_related(rows, ""), [])

    def test_names_and_everyday_words_are_matched(self):
        for said, note in (("My mom is visiting", "Her mother worries about money."),
                           ("we were planning the garden", "Has plans for a garden behind the house."),
                           ("Zoë wrote to me", "Zoë is a friend from school."),
                           ("Jo's being weird", "Jo is her roommate."),
                           ("my kids are loud", "Her children start school soon.")):
            self.assertTrue(lookup_terms(said) & lookup_terms(note), (said, note))

    def test_new_things_are_used_even_when_many_are_confirmed(self):
        self.fill(40, "confirmed")
        self.add("Started learning the cello this week.", "candidate", "habits")
        self.assertTrue([l for l in self.notes("hello") if "cello" in l and "tentative" in l])

    def test_the_prompt_stays_small(self):
        for i in range(60):
            self.add(("Her friend Wren %d " % i) + "x" * 170)
        lines = self.notes("Wren again")
        self.assertLessEqual(len(lines), PROMPT_MAX_ITEMS)
        self.assertLessEqual(sum(len(l) + 1 for l in lines), PROMPT_MAX_CHARS)

    def test_repeating_an_old_memory_refreshes_it_instead_of_copying_it(self):
        old = self.add("Dana, a coworker, often talks over her in meetings.")
        self.store._conn.execute("UPDATE memories SET last_seen_at=1 WHERE id=?", (old["id"],))
        self.fill(80)
        self.keeper.llm_call = llm_with([{"category": "people", "text": "Her coworker Dana talks over her in meetings."}])
        changes = self.keeper.extract_and_store(["Dana did it again"], "c")
        self.assertEqual([(c.op, c.id, c.status) for c in changes], [("reinforced", old["id"], "confirmed")])
        self.assertEqual(self.store.memories_for_prompt()[0]["id"], old["id"])
        self.assertTrue([l for l in self.notes("hello") if "Dana" in l])

    def test_retired_and_deleted_memories_are_never_looked_up(self):
        self.add("Her sister Wren moved to Oslo last spring.", "retired")
        gone = self.add("Wren owes her an apology for the wedding.")
        self.store.delete_memory(gone["id"])
        self.assertEqual(self.notes("Wren"), [])
        self.assertEqual(self.notes("Seeded Dana the synthetic coworker"), [])

    def test_memories_from_before_this_patch_are_kept(self):
        import sqlite3
        from app.store import MIGRATIONS
        path = Path(self.tmp.name) / "old.sqlite3"
        db = sqlite3.connect(str(path))
        db.execute("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at REAL NOT NULL)")
        for version, sql in MIGRATIONS[:4]:
            db.executescript(sql)
            db.execute("INSERT INTO schema_migrations VALUES(?,0)", (version,))
        db.execute("INSERT INTO app_meta VALUES('synthetic_seeded','1')")
        db.execute("INSERT INTO memories VALUES(9,'people','Her sister Wren moved to Oslo.','confirmed','{\"source\":\"conversation\"}',1234.5)")
        db.commit()
        db.close()
        store = Store(path, SYNTH, [], {})
        try:
            self.assertEqual(store.memories_for_prompt(), [{"id": 9, "category": "people", "text": "Her sister Wren moved to Oslo.",
                                                            "status": "confirmed", "last_seen_at": 1234.5, "replaces": []}])
        finally:
            store.close()


class ChangedFactTests(unittest.TestCase):
    """Life changes. What is true now is what gets used, and nothing she confirmed is destroyed by a guess."""

    OLD, NEW = "She lives with Sam.", "She no longer lives with Sam."

    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.store = make_store(self.tmp.name)
        self.keeper = MemoryKeeper(self.store, SETTINGS)
        self.old = self.store.add_memory("people", self.OLD, "confirmed", {"source": "conversation"})

    def tearDown(self):
        self.store.close()
        self.tmp.cleanup()

    def learn(self, text):
        self.keeper.llm_call = llm_with([{"category": "people", "text": text}])
        return self.keeper.extract_and_store(["synthetic words"], "c")[0]

    def notes(self, said="Sam called"):
        return [l.split(") ", 1)[1] for l in self.keeper.prompt_block(said).splitlines() if l.startswith("- ")]

    def test_the_change_is_saved_and_used_as_how_things_are_now(self):
        change = self.learn(self.NEW)
        self.assertEqual((change.op, change.status), ("new", "candidate"))
        self.assertEqual(self.notes(), [self.NEW + " (Before this changed: " + self.OLD + ")"])
        self.assertEqual(self.store._conn.execute("SELECT status FROM memories WHERE id=?", (self.old["id"],)).fetchone()[0], "confirmed")
        prov = self.store._conn.execute("SELECT provenance_json FROM memories WHERE id=?", (change.id,)).fetchone()[0]
        self.assertEqual(json.loads(prov)["replaces"], [self.old["id"]])
        self.assertNotIn("Sam", prov)                    # ids only, so there is no copy to clean up

    def test_a_new_place_or_name_is_kept_beside_the_old_one(self):
        self.store.add_memory("people", "Her sister Maya lives in Oslo.", "confirmed", {"source": "conversation"})
        self.learn("Her sister Maya lives in Boston.")
        self.assertEqual(len([n for n in self.notes("Maya called") if "Maya" in n]), 2)

    def test_changing_back(self):
        self.learn(self.NEW)
        back = self.learn("She lives with Sam again.")
        self.assertEqual((back.op, back.id), ("reinforced", self.old["id"]))
        self.assertEqual(self.notes(), [self.OLD + " (Before this changed: " + self.NEW + ")"])
        self.learn(self.NEW)
        self.assertTrue(self.notes()[0].startswith(self.NEW))
        self.assertEqual(len(self.notes()), 1)

    def test_forgetting_the_change_brings_the_old_memory_back(self):
        self.learn(self.NEW)
        self.keeper.forget_last()
        self.assertEqual(self.notes(), [self.OLD])

    def test_deleting_the_old_memory_leaves_no_trace_of_it(self):
        change = self.learn(self.NEW)
        self.store.delete_memory(self.old["id"])
        self.assertEqual(self.notes(), [self.NEW])
        prov = self.store._conn.execute("SELECT provenance_json FROM memories WHERE id=?", (change.id,)).fetchone()[0]
        self.assertEqual(json.loads(prov)["replaces"], [])

    def test_her_word_on_the_shelf_wins(self):
        for act in (lambda: self.store.keep_memory(self.old["id"]),
                    lambda: self.store.update_memory(self.old["id"], {"text": "She lives with Sam most weeks."})):
            self.learn(self.NEW)
            self.assertEqual(len(self.notes()), 1)
            act()
            self.assertEqual(len(self.notes()), 2)

    def test_the_model_is_not_reminded_of_the_outdated_fact(self):
        self.learn(self.NEW)
        seen = []

        def llm(base_url, model, messages, **kwargs):
            seen.append(messages[1]["content"])
            yield "[]"
        self.keeper.llm_call = llm
        self.keeper.extract_and_store(["Sam called"], "c")
        self.assertIn("- " + self.NEW, seen[0])
        self.assertNotIn("- " + self.OLD, seen[0])


class VoiceMemoryTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.store = make_store(self.tmp.name)

    def tearDown(self):
        self.store.close()
        self.tmp.cleanup()

    def harness(self, llm, engine=None, unlocked=False):
        keeper = MemoryKeeper(self.store, SETTINGS, llm)
        return Harness(engine=engine or FakeEngine("Dana talked over me again today."), llm=llm,
                       memory=keeper, shelf_unlocked=lambda: unlocked, memory_delay=0.05, session_tag="c-test")

    async def talk(self, h):
        await h.say(tone(1.0) + silence(1.2))
        await h.finish_playback()

    async def settle(self, h):
        for _ in range(100):
            await asyncio.sleep(0.05)
            if h.session._memory_task is None or h.session._memory_task.done():
                break

    FACT = [{"category": "people", "text": "Dana, a coworker, often talks over her in meetings."}]

    async def test_learns_after_a_turn_and_tells_the_page_without_text_when_locked(self):
        h = self.harness(llm_with(self.FACT), unlocked=False)
        await self.talk(h)
        await self.settle(h)
        events = [m for m in h.json if m["type"] == "memory.candidate"]
        self.assertEqual(len(events), 1)
        self.assertEqual((events[0]["category"], events[0]["status"], events[0]["text"]), ("people", "candidate", ""))
        self.assertEqual(len(self.store.memories_for_prompt()), 1)

    async def test_unlocked_shelf_gets_the_text(self):
        h = self.harness(llm_with(self.FACT), unlocked=True)
        await self.talk(h)
        await self.settle(h)
        event = [m for m in h.json if m["type"] == "memory.candidate"][0]
        self.assertIn("Dana", event["text"])

    async def test_memory_reaches_the_next_reply_prompt(self):
        llm = llm_with(self.FACT)
        h = self.harness(llm)
        await self.talk(h)
        await self.settle(h)
        llm.calls.clear()
        await self.talk(h)
        chat_prompts = [c for c in llm.calls if "keep notes" not in c]
        self.assertTrue(chat_prompts)
        self.assertIn("Dana, a coworker, often talks over her", chat_prompts[0])

    async def test_crisis_turn_is_never_mined(self):
        llm = llm_with(self.FACT)
        h = self.harness(llm, engine=FakeEngine("I want to kill myself"))
        await self.talk(h)
        await self.settle(h)
        self.assertEqual(self.store.memories_for_prompt(), [])
        self.assertFalse([c for c in llm.calls if "keep notes" in c])

    async def test_spoken_forget_removes_the_last_memory(self):
        llm = llm_with(self.FACT)
        h = self.harness(llm)
        await self.talk(h)
        await self.settle(h)
        self.assertEqual(len(self.store.memories_for_prompt()), 1)
        h.engine.heard = "Forget that."
        await self.talk(h)
        self.assertEqual(self.store.memories_for_prompt(), [])
        self.assertTrue([m for m in h.json if m["type"] == "memory.removed"])
        self.assertEqual(h.engine.spoken[-1][0], FORGOT_REPLY)

    async def test_forget_with_nothing_learned_says_so(self):
        h = self.harness(llm_with([]), engine=FakeEngine("Forget that."))
        await self.talk(h)
        self.assertEqual(h.engine.spoken[-1][0], NOTHING_TO_FORGET_REPLY)

    async def test_pending_notes_are_written_when_the_connection_closes(self):
        h = self.harness(llm_with(self.FACT))
        h.session.memory_delay = 60
        await self.talk(h)
        self.assertEqual(self.store.memories_for_prompt(), [])
        await h.session.flush_memory()
        self.assertEqual(len(self.store.memories_for_prompt()), 1)

    async def test_nothing_is_dropped_in_a_long_quick_conversation(self):
        mined = []

        def llm(base_url, model, messages, **kwargs):
            if "keep notes" in messages[0]["content"]:
                mined.append(messages[1]["content"].split("She said:\n")[1])
                yield "[]"
            else:
                yield "I hear you."
        h = self.harness(llm)
        h.session.memory_delay = 60                       # she never leaves a quiet moment
        for i in range(10):
            h.engine.heard = "Synthetic remark number %d about pottery." % i
            await self.talk(h)
        await h.session.flush_memory()
        heard = "\n".join(mined)
        for i in range(10):
            self.assertIn("remark number %d " % i, heard)

    async def test_words_wait_when_the_model_is_down(self):
        good, down, mined = llm_with(self.FACT), [True], []

        def llm(base_url, model, messages, **kwargs):
            if "keep notes" in messages[0]["content"]:
                if down[0]:
                    raise ConnectionError("down")
                mined.append(messages[1]["content"])
            yield from good(base_url, model, messages, **kwargs)
        h = self.harness(llm)
        await self.talk(h)
        await self.settle(h)
        self.assertEqual(self.store.memories_for_prompt(), [])
        down[0] = False
        h.engine.heard = "Something else entirely."
        await self.talk(h)
        await self.settle(h)
        self.assertIn("Dana talked over me again today.", mined[0])
        self.assertEqual(len(self.store.memories_for_prompt()), 1)

    async def test_forget_before_it_was_written_down(self):
        kept = self.store.add_memory("goals", "Wants to speak up earlier in meetings.", "confirmed", {"source": "conversation"})
        llm = llm_with(self.FACT)
        h = self.harness(llm)
        h.session.memory.last_touched = kept["id"]
        h.session.memory_delay = 60
        await self.talk(h)
        h.engine.heard = "Forget that."
        await self.talk(h)
        await h.session.flush_memory()
        self.assertEqual(h.engine.spoken[-1][0], FORGOT_REPLY)
        self.assertFalse([c for c in llm.calls if "keep notes" in c])          # never turned into a note
        self.assertEqual([r["id"] for r in self.store.memories_for_prompt()], [kept["id"]])   # and nothing older was lost

    async def test_melt_covers_words_still_waiting(self):
        h = self.harness(llm_with(self.FACT))
        h.session.memory_delay = 60
        await self.talk(h)
        self.store.schedule_melt(1.0)
        self.assertTrue(self.store.execute_due_melt())
        await h.session.flush_memory()
        self.assertEqual(self.store.memories_for_prompt(), [])

    async def test_an_old_memory_reaches_the_reply_when_she_mentions_it(self):
        self.store.add_memory("people", "Her sister Wren moved to Oslo last spring.", "confirmed", {"source": "conversation"})
        for i in range(100):
            self.store.add_memory("habits", "Synthetic pottery note number %d for the shelf." % i, "confirmed", {"source": "conversation"})
        llm = llm_with([])
        h = self.harness(llm, engine=FakeEngine("I miss Wren so much."))
        await self.talk(h)
        self.assertIn("Her sister Wren moved to Oslo", [c for c in llm.calls if "keep notes" not in c][0])


if __name__ == "__main__":
    unittest.main()
