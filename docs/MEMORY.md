# Memory

The companion remembers her across conversations and restarts. Everything is local (SQLite `memories` table).

- **Learning:** after ~4 s of quiet, or when the connection closes, the local model is asked for up to two lasting facts from each three things she said. When six things are waiting it writes at the next free moment. If the model is down her words wait in process memory (24 at most) and are tried again after the next turn. Output is validated: category in people/patterns/goals/moments/habits/threads, 12-200 chars, no numbers that look like IDs, no emails or links. Junk is dropped silently.
- **Status:** new = `candidate`; repeated (similarity >= 0.55, checked against every saved note) = `reinforced`; `confirmed`/`corrected` are never downgraded; `retired` and `synthetic-fixture` rows are never used. Coming up again also makes a note recent (`last_seen_at`).
- **Use:** nothing ages out. Each reply gets at most 14 notes and 1,400 characters: up to six that share subjects with what she just said (and, at half weight, the thing before), then the four most recent, confirmed or not, then confirmed ones, then the rest. Each shows the month it last came up, so the later of two conflicting notes wins.
- **Lookup:** plain word matching in `app/remember.py`. Rare words such as names count for more, and a few family and work words are treated as the same (mom/mother, boss/manager). No model call, no network, and no derived index is stored, so deletion has nothing extra to clean up.
- **Not stored:** her words. Only the note and provenance (source, session tag).
- **Not mined:** crisis turns, forget requests, canned replies.
- **Forgetting:** "forget that" drops the last thing she said if it is still waiting to be written; otherwise it deletes the last note touched, scrubs the WAL and logs the deletion. Melt deletes everything, including words still waiting.
- **Locked shelf:** realtime events carry category and status but no text.
- **Limits:** extraction quality with real speech is unmeasured; a note is only as good as the local model's judgement. Lookup matches words, not meaning: "my sibling" does not find a note about a sister. The added prompt text and per-turn changes to it have an unmeasured cost in reply time on a Mac.
