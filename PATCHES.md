# Hearth patch ledger

Current build: **`1.3.0-rc1+p018`**. Product release remains `1.3.0-rc1`; `+pNNN` records changes applied to that release candidate. `personal_use_ready` remains false.

The live folder became a local Git repository on 2026-11-06. The recovered P002 state is commit `9e7fbb9b49d6`. Runtime databases, model environments and other private/generated data are ignored. The public remote is `https://github.com/erikerikerik/Hearth`.

| Patch | State | Evidence | Purpose |
| --- | --- | --- | --- |
| P001 `memory` | Applied | `HEARTH-PATCH-memory.zip` SHA-256 `df25cb2bb39c926d1cff4e732f6a92a35517f68f7a6d6dd7bd3b3ef775b2bfd8`; every supplied file matched the live tree except `dist/index.html`, which P002 intentionally superseded | Long-term memory extraction, recall and spoken forget path |
| P002 `thinking-simplified` | Applied | `HEARTH-PATCH-thinking-simplified.zip` SHA-256 `bfea98e05450f7381f1c3e38881fc8a3a90f8d15812a55464a572b921fb547e2`; supplied `dist/index.html` exactly matched the live tree | Replace the enlarged indicator with one thin faint sweep and remove redundant text |
| P003 `takeover-integrity` | Applied | Git tag `v1.3.0-rc1-p003`; full test result recorded below | Establish patch tracking and repair three Mac-local test failures found during takeover |
| P004 `m3-local-testbed-launcher` | Applied | Git tag `v1.3.0-rc1-p004`; real start/health/Brave/Control-C shutdown exercised locally | Run Gemma, Whisper, Kokoro, memory, UI and Brave entirely on one Apple-silicon laptop |
| P005 `public-readiness-and-github` | Applied | Git tag `v1.3.0-rc1-p005`; full test and tracked-file scan recorded below | Publish an honest readiness chart, public-project safety boundary and numbered source state |
| P006 `mit-license` | Applied | Git tag `v1.3.0-rc1-p006`; license text and public README agree | Permit use, modification and redistribution while retaining the owner's copyright and license notice |
| P007 `public-screenshots` | Applied | Git tag `v1.3.0-rc1-p007`; source screenshots visually checked after README optimization | Show the real orb and workshop in the public repository without adding multi-megabyte originals |
| P008 `installer-voice-loop` | In review (branch `p008-installer-voice-loop`) | Linux test results below; tag `v1.3.0-rc1-p008` only after the Mac build and smoke test pass | Make `Hearth.app` carry the whole local voice loop: pinned runtime, consented verified model download, supervised language model |
| P009 `conversation-tone` | In review (branch `p009-conversation-tone`, on top of P008) | Linux test results below | First real test: she liked the listening and asked for a little more back. Make the default slightly more engaging, connect the tone vials, and let her ask for a listener or a chat for the day |
| P010 `gui-polish` | Merged (PR #3) | Linux test results and before/after screenshots below | Visual polish pass over every surface, inline memory correction and narrow-screen repairs, with behaviour and ids unchanged |
| P011 `one-window-setup` | Merged (PR #4) | Install, password and uninstall verified on a Mac mini; window fixes and Run/Stop need a second Mac run | One double-click window with Install, Run and Uninstall for non-technical people, with no Homebrew, admin rights or terminal |
| P012 `visual-craft` | Merged (PR #5) | Linux test results below | Clear the haze over the workshop, stop panels cutting off their contents, one type family, larger paged captions, plainer wording and a confirm step before a memory is let go |
| P013 `contrast` | Merged (PR #6) | Contrast measurements and Linux test results below | Push the background back so the words and controls people use stand out |
| P014 `workshop-3d` | Merged (PR #8) | Contrast measurements and Linux test results below | Build the back of house as a modelled, textured and lit 3D room behind the existing controls |
| P015 `workshop-atmosphere` | Merged (PR #8) | Contrast measurements and Linux test results below | Film-style lighting, refracting glass, moonlight and small idle motion in the 3D workshop |
| P016 `lasting-memory` | Merged (PRs #9 and #10) | Linux test results below | Learn the person over time: find old memories again when they matter and stop losing new ones |
| P017 `changed-facts` | Merged (PRs #9 and #10) | Linux test results below | Go by what is true now when a new fact contradicts a saved one |
| P018 `desktop-orb` | In review (branch `p018-desktop-orb`) | Linux test results below; the Mac app builds and opens on a MacBook Air; not yet used by a person | Show Hearth as a small orb floating over the desktop, with a drop-down menu in place of the curtain |

## P003 repairs

- Makes look-layer rollback symlinks canonical on macOS, avoiding a broken `/private/private/var/...` target.
- Distinguishes an omitted voice engine (production auto-detection) from explicit `None` (deterministic disabled-voice tests).
- Makes browser acceptance select `.venv-ai` or `.venv` explicitly and disables real model startup during synthetic browser checks.
- Keeps configured voice choices hidden unless the local voice loop actually exists, with separate warming and failure states.
- Pins the Python browser-check dependency separately from production requirements and makes the 18-check Brave run deterministic.
- Reconciles stale memory and voice documentation with the implemented four-second extraction delay and durable-note path.
- Exposes `build_id` and `patch_level` in `/healthz` and the release manifest.

## Required process from P008 onward

1. Start from a clean Git worktree and assign the next `P###` before editing.
2. Update `.hearth-build.json`, this ledger and `CHANGELOG.md` in the same commit.
3. Run the full Python, JavaScript and Brave acceptance suites with synthetic data.
4. Commit as `patch P###: <description>` and tag `v<product-version>-p###`.
5. Never copy an unnumbered patch over the live tree. Never commit `runtime/`, `devdata/`, `.venv*`, model weights, credentials or personal data.

## Verification

Before P003, a clean local discovery run found 142 tests with three failures: macOS look rollback, explicit no-engine voice behavior and browser acceptance's hard-coded `.venv` path. These were real reproducible failures, not waived checks.

After P003 on the Mac mini:

- **142 Python tests passed** in 45.271 seconds, with no skips, model downloads or resource warnings.
- **27 JavaScript checks passed** across the three suites.
- **18/18 real-Brave voice checks passed** with a synthetic microphone, fake speech engine and fake local model.

These checks do not verify the real microphone, Whisper, Kokoro, Gemma response quality or real-room latency.

## P004 launcher verification

The launcher prerequisite check passed. A real offline launch started the balanced Gemma endpoint on loopback, started Hearth with isolated persistent test-bed data, returned `/healthz`, opened Brave, and then stopped both owned processes on one Control-C. Ports 4173 and 8081 were confirmed closed afterward. The completed P004 tree passes 147 Python tests, 27 JavaScript checks and 18/18 synthetic voice checks in Brave. This proves process orchestration, not the quality of the real speech loop.

## P005 publication verification

The completed P005 tree passes 147 Python tests, 27 JavaScript checks and 18/18 synthetic voice checks in Brave. A tracked-file scan found no private-key, common token, credential, database, runtime, virtual-environment or model-weight paths. The largest tracked fixture is synthetic. Publication does not change `personal_use_ready`.

## P006 license verification

The completed P006 tree passes 147 Python tests, 27 JavaScript checks and 18/18 synthetic voice checks in Brave. The MIT text, README credit and readiness chart agree on the permission and attribution boundary.

## P007 screenshot verification

The completed P007 tree passes 147 Python tests, 27 JavaScript checks and 18/18 synthetic voice checks in Brave. Both optimized screenshots were visually checked at 2048 pixels wide before publication.

## P008 installer voice loop

What changed:

- `models/manifest.json` (schema 2) pins Whisper, Kokoro and the three Gemma profiles to exact Hugging Face commits and lists every file with its size and hash. It is generated by `scripts/pin_models.py` (developer-only; not shipped in the app).
- `tools/model_manager.py` downloads whole snapshots: resumable, one process at a time, https-only including redirects, every file verified (sha256 or git blob sha1), staged in a `.partial` folder and renamed into place only when complete. Old revisions are pruned. `pending` no longer re-hashes gigabytes on every launch. New `path`, `verify`, `prune` and `downloading` commands.
- The companion reads verified local folders through `app/local_models.py` (it never imports the downloader). The installed LaunchAgent now enables the language model and runs offline (`HF_HUB_OFFLINE=1`).
- New `com.hearth.llm` LaunchAgent supervises `mlx_lm.server` on 127.0.0.1:8081 with the verified local model path, installed only once that model exists.
- `installer/build.sh` installs a pinned Python (URL + sha256) and only hash-locked wheels from `installer/requirements-app.lock` (83 packages, no PyTorch; regenerate with `installer/lock.sh`), ships `config/` (previously missing, so voices and the companion could not read their settings), bundles spaCy's English model and the eSpeak NG library (so names and rare words are spoken), precompiles bytecode before signing, and runs an in-bundle self-check (Metal kernel, speech stack, spaCy offline, eSpeak, server start) before and after signing.
- The launcher asks once for consent, downloads in the background, refreshes both services when models arrive and notifies her; it waits for the language model before opening Brave so the first reply is real.
- `tools/smoke_installed.py` produces the target-Mac evidence: companion health, language-model streaming timings, and a Kokoro → Whisper round trip with timings.
- Minimum macOS is now 14.0 (the MLX wheels require it).

Deviations, documented:

- Model folders are named `<org>--<name>--<revision>` rather than nested by revision, because mlx-audio infers Kokoro's architecture from the folder name (its config has no type field). A test locks this in.
- Kokoro's text front-end is bundled without `misaki[en]` extras, which would pull in PyTorch through `spacy-curated-transformers`; Hearth uses the small spaCy model (`trf=False`).
- `mlx-whisper` stays a developer benchmark dependency; the app hears through mlx-audio's Whisper loader, as it already did in the developer tree.
- The pins are each repo's `main` on 2026-11-09. The build Mac's cache may hold an earlier commit of the 12B model; `scripts/pin_models.py --revision-from-cache` pins exactly what was tested.

Verification so far (Linux build container, synthetic data only):

- **Python:** 168 tests: 167 passed, 1 skipped; the only failure is `test_launcher_check_mode_passes_on_build_machine`, which requires macOS, same as before this patch.
- **JavaScript:** 27 checks passed.
- **Real download:** the pinned Kokoro snapshot (56 files, 0.36 GB) was downloaded from Hugging Face and verified, and `verify` re-hashed it cleanly.
- **Not run:** the 18-check Brave voice acceptance, `build.sh`, signing, notarization, the LaunchAgents, Metal, and the smoke test. These need the Mac mini and the M3 laptop; P008 is tagged only after they pass.

## P009 conversation tone

What changed (details in `docs/CONVERSATION_STYLE.md`):

- The workshop tone vials now reach the model through `app/conversation_style.py`, as instructions under "How to talk right now" plus a per-turn sentence cap (2, 3 or 4). Before this patch they were saved but ignored.
- At the default tone the companion answers in two or three sentences, reflects the feeling behind what she says, and asks a specific follow-up about every other reply. That is slightly more engaging than P008.
- She can say "just listen today", "let's chat" or "back to normal". The mode lasts until the end of the local day, across reloads, and is held in process memory only.
- `config/system_prompt.txt` no longer fixes the length or question rate. Every safety and memory rule in it is unchanged.
- Test bed setup fix found on the first fresh clone: `scripts/install_models.sh` now also installs `requirements.txt` into `.venv-ai`, and `scripts/launch_testbed.sh` checks for FastAPI, uvicorn and argon2 before starting anything. Before this, a fresh clone failed with `No module named 'uvicorn'`.

Deviations, documented:

- The default reply length grows from "one or two short sentences" to "two or three", because the first real test asked for more engagement.
- The tone vials were cosmetic in the UI handoff build; they now steer the model.
- `pace` is still not wired to speech.

Verification (Linux, synthetic data only):

- **Python:** 186 tests: 184 passed, 1 skipped; the only failure is the macOS-only launcher check, unchanged.
- **New tests:** 18 in `test_conversation_style.py`, covering the mapping, the modes, phrase detection including false positives, the day reset, crisis turns never changing the mode or reaching the model, and the sentence cap end to end through the voice session.
- **JavaScript:** 27 checks passed.
- **Not measured:** reply quality and voice-path latency on the target M3 with the real model.

## P010 GUI polish

What changed (all in the look layer, `dist/`):

- Shared control styles: one family of small brass buttons with hover, pressed, focus and disabled states; one `.field` style for every text input (shelf key, melt password, typed MELT, memory correction); primary brass buttons for "Turn the key" and "Unlock".
- Station titles are engraved small-caps plaques with higher contrast; the Privacy Plate shows its lock again and centres its content; the Jar Shelf gains a bead legend (just noticed, seen more than once, she confirmed it); empty and "voices not installed" states read as sentences instead of code text.
- Curtain tabs draw their chevron in CSS (so the accessible names are just "Backstage", "Close the curtain", "Whole workshop") and show a grip line. The half-open detent now reveals the whole bench instead of a fixed 34% that cut off the bench headings.
- The microphone chip is styled by the look layer (`.mic-chip`, `data-live`) and moves to the top-right corner when the curtain is up, so it no longer covers the curtain tabs; on phones it sits at the bottom instead.
- Memory "Correct" opens an inline editor in the row (Enter saves, Escape cancels and returns focus) instead of the browser's `window.prompt`. It still calls the same `PATCH /api/memories/{id}` with `status: corrected`.
- Captions no longer double-space words (each word had both a margin and a space).
- Phones (≤ 820 px): jars sit on a 3 × 2 shelf instead of overflowing, memory actions wrap under the text, Voice and Privacy stack, the gears no longer collide with the gauge, and lantern meta wraps.
- Melt dialog: gentle entrance, grain texture, clearer primary and danger buttons, error text announced with `role="alert"`.
- Reduced motion also stops the dust motes, note pinning, tab glint and dialog entrance.
- `tests/browser_acceptance.mjs` accepts `HEARTH_PLAYWRIGHT` and `HEARTH_BROWSER` so it can run off the build Mac, and now checks the inline correction flow.

Deviations from the UI handoff, documented:

- Body type moves from Georgia to Charter (a macOS system font; Bitstream Charter on Linux, Georgia as fallback). Still system fonts only; nothing is bundled or fetched.
- Station titles use small caps rather than the handoff's mixed case.
- The memory correction prompt is now inline (the handoff used a native prompt).
- The half-open curtain height is measured from the bench rather than fixed at 34% of the window.

Verification (Linux, synthetic data only): Python 188 tests, 186 passed, 1 skipped, and the only failure is the macOS-only launcher check (unchanged). JavaScript 27 checks passed. Browser acceptance passed in headless Chromium (`HEARTH_BROWSER=default`), including the new inline-correction check; not yet run in Brave on the Mac. Screenshots were taken in headless Chromium on Linux, which lacks the Mac fonts, so final type rendering still needs owner sign-off on the Mac.

## P011 one-window setup

What changed:

- New `Hearth.command` at the top of the folder. Double-clicking it opens a small native window (`installer/gui/hearth-window.js`, AppKit through JavaScript for Automation, so nothing is compiled or signed) with three big green buttons, **Install**, **Run** and **Uninstall**, plus a **Forgot password?** link and **Show details**. The window runs `Hearth.command <step> --gui` and shows its progress.
- **Install** asks first, then: if the Mac has no Python 3.11+ (macOS ships 3.9), it installs a private Python 3.12 with uv in the home folder, with no admin rights, Homebrew or Xcode tools. It then creates `.venv-ai`, runs `scripts/install_models.sh` and `scripts/install_voice.sh` with that Python first on `PATH`, asks for a password, and offers Brave's download page if Brave is missing.
- **Run** makes sure a password exists, then runs the existing `scripts/launch_testbed.sh`. In the window, Run becomes a red **Stop**. Closing the window stops Hearth.
- **Password**: chosen in a hidden-answer dialog and passed to `tools/set_password.py` on stdin. Only the Argon2id hash is stored, in `runtime/testbed/auth.json` (0600). `launch_testbed.sh` uses that saved password and no longer asks for a temporary one when it exists; without it, the launcher behaves as before.
- **Uninstall** lists exactly what it will delete with sizes, and needs a "Delete everything" dialog (or typing `UNINSTALL` in a terminal). It removes `.venv-ai`, `.venv`, `runtime/` and only the Hugging Face cache folders of the models named in `config/models.json`. It keeps the source folder, Brave, the private Python and any other models. It says that SSD deletion relies on FileVault rather than claiming secure erasure.
- Setup logs go to `~/Library/Logs/Hearth Setup` (outside `runtime/`, so Uninstall cannot delete the log it is writing). Passwords are never logged.
- New `START-HERE.md` for non-technical people, including the macOS "Open Anyway" step for a file downloaded from GitHub. README links to it.
- New `test_setup_script.py` (9 tests): syntax of both scripts, the three buttons, password only on stdin with a verifiable hash at 0600, uninstall confirmation, and uninstall sparing other models and the source.

Deviations, documented:

- The test-bed password minimum for a saved password is 8 characters (the existing `tools/set_password.py` rule used by the installed app). A typed temporary password still needs 12.
- Network use at install time now also includes the uv installer and a Python build from astral.sh, but only when no Python 3.11+ exists and only after the person agrees. Running Hearth is unchanged: loopback only, offline.

Verification (Linux, synthetic data only): Python 197 tests, 195 passed, 1 skipped, and the only failure is the macOS-only launcher check (unchanged). JavaScript 27 checks passed.

First Mac run (Mac mini, Apple silicon, 2026-12-04, in a separate test copy):

- Passed: `Hearth.command install` (exit 0, existing models reused, voice parts added); password saved as a hash and `status` showed it; uninstall with Cancel deleted nothing, and with `UNINSTALL` removed exactly `.venv-ai`, `.venv`, `runtime/` and Hearth's own model folder while an unrelated model folder survived.
- Found and fixed afterwards:
  1. The window crashed on open: JXA could not call `-[NSAttributedString initWithString:attributes:]`. Titles are now built as `NSMutableAttributedString` with one attribute added at a time.
  2. Centred text came out right-aligned: `NSTextAlignmentCenter` is 1 on Apple silicon, not 2.
  3. The status line never appeared: a bridged `NSString`'s `.length` is not a JS number. The check now unwraps the string.
  4. Any Hearth answering on port 4173 (for example an older copy still running) counted as "running", so Run opened the wrong one and Uninstall refused. Only a server started from this folder's `run_dev.py` now counts; another copy makes Run say so and close that one first.
  5. Found by reading while fixing 4: `run_dev.py` refused to start unless a password was in the environment, so Run with only the saved password would have failed. It now accepts the saved hash through `configured_password_hash()`.
- Four new tests cover these (13 in `test_setup_script.py`). Linux: Python 201 tests, 1 skipped, only the macOS-only launcher check fails (unchanged); JavaScript 27 passed.

Not verified yet: fixes 1 to 3 were checked on the Mac in a scratch copy, but this exact code and the real Run → Stop path still need a second Mac run. The uv download path was not exercised (that Mac already had Python 3.12). Gatekeeper wording depends on the macOS version.

Known trade-off: models live in the shared Hugging Face cache, so uninstalling from one Hearth folder also removes the models another Hearth folder on the same Mac uses. That folder would download them again on its next Install.

## P012 visual craft

A second look at every surface, using six design guides the owner supplied (Refactoring UI, web typography, UX heuristics, microinteractions, The Design of Everyday Things, Apple's guidelines). The guides are not part of the repository.

What changed (all in `dist/index.html`):

- **Haze removed.** The room's grain, stains and vignette were painted on top of the stations, and in the half-open curtain on top of the orb, with visible tile seams. They now sit behind the stations. The scratches, stains and drips are gone, and stations are no longer rotated by a fraction of a degree, which blurred their text.
- **Nothing is cut off.** The top row has a minimum height and the workshop scrolls when the window is shorter. Before, notes, the "pin a note" button, lantern controls and the melt button could be clipped. The half-open curtain always lines up with the bench. Windows between 821 and 1100 px wide now show the Privacy Plate (and its melt button) and the Try it station, which used to be hidden there.
- **Type.** One serif family instead of serif plus typewriter text, no text below 13 px, three text colours, all at least 4.5:1 against the lightest part of a station.
- **Captions** are larger and turn like subtitle pages at a sentence or clause, instead of a sliding 13-word window that opened mid-sentence. Only new words fade in; before, every word faded in again on every update.
- **Controls.** Vials show a grip and brighten on hover; gears brighten on hover; both say how to use them. "Pin a note" is a blank slip beside the notes. Note remove buttons are always visible, so touch screens can reach them. The selected jar's name heads its list.
- **Letting a memory go asks first**, in the row, with focus on "Keep it". It still calls the same `DELETE /api/memories/{id}`.
- **Melt dialog** rests focus on "Never mind" instead of the hold button, and the typed alternative sits beside its field.
- **Wording.** "Argon2id verification · server session" became "Stays open for ten minutes, or until the curtain closes"; "Local TTS voices are not installed" became "No voices are installed on this Mac yet"; "475 ms breathing room" became "0.5 s pauses".

Deviations from the UI handoff, documented: stations sit straight and unstained; monospace text is gone; captions page by sentence; the workshop can scroll on desktop; letting a memory go takes two presses.

`tests/browser_acceptance.mjs` now uses a throwaway data folder, and also checks the let-go step, that no station clips its contents, and caption paging.

Verification (Linux, synthetic data only): Python 201 tests, 199 passed, 1 skipped, and the only failure is the macOS-only launcher check (unchanged). JavaScript 27 checks passed. Browser acceptance and all 18 synthetic voice checks passed in headless Chromium. Screens were compared at 1440 x 900, 1280 x 720, 960 x 800 and 390 x 844 using Bitstream Charter. Not yet run in Brave or seen on the Mac; owner visual sign-off is still open.

## P013 contrast

The owner looked at the P012 stills and asked for more contrast between the background and the items that are useful. P012 had already been merged, so this is its own patch.

What changed (one CSS layer at the end of the styles in `dist/index.html`; no script, id, API or wording changes):

- **Three planes.** The room is near black, stations sit on it, and what you read or touch is the lightest thing there.
- **Controls** have a solid lighter fill and a brass edge. "That's right" is green, the chosen voice is lit, and the melt button is a clearer red.
- **Jars, vials, gears and labels** are brighter. Captions sit on a darker well.
- **Phone.** The "Direct" label was partly hidden behind the next gear and now sits clear of it.

Measured from painted pixels in headless Chromium at 1440x900 and 390x844, P012 against P013: median text contrast 8.4:1 to 11.5:1, and median edge contrast of controls and panels 2.5:1 to 5.4:1. The lowest text in active use is 5.5:1 (the hovered "Yes, let it go" button). Lanterns beside the centre one stay faded because they are out of focus.

Deviation from the UI handoff: the room and stations are darker than its walnut background.

Verification (Linux, synthetic data only): Python 201 tests, 199 passed, 1 skipped, and the only failure is the macOS-only launcher check (unchanged). JavaScript 27 checks, browser acceptance and all 18 synthetic voice checks passed. Not yet run in Brave or seen on the Mac.

## P014 the workshop in 3D

- The back of house is a modelled room: a jar alcove with a cupboard of drawers below, an arched lantern niche, an engraved brass plate and one long bench with a vial rack, meshed gears, a gauge and a flask. A tambour front covers the jar shelf until the key turns.
- `dist/workshop/` holds it: `bootstrap.js` decides, `room.js` places and lights things, `models.js` builds them, `materials.js` surfaces them, `room.css` clears the flat paint away. The HTML controls are unchanged and still own every action, focus and label; the canvas is `aria-hidden`.
- Textures are painted by `scripts/make_workshop_textures.py` from seeded noise, so there is no third-party artwork. three.js 0.188.0 is vendored and trimmed by `scripts/vendor_three.sh`. Nothing is fetched from the network.
- The flat workshop stays as the fallback. It is used when WebGL is missing, drawn in software, lost, or too slow after the resolution has been lowered. `?room=flat` and `?room=3d` override the choice.
- The room draws nothing while the curtain is down, and about 20 frames a second when only candles and dust move, to leave the GPU to the voice path. Reduced motion turns off dust, flicker and parallax.
- The gears now mesh: turning Direct or Challenge turns both wheels, and a dial on each hub shows its own value.

Deviations from the UI handoff: the workshop is a perspective room instead of flat panels, the gears are arranged so their teeth meet, and the small idle gear is gone.

Measured from painted pixels at 1440x900 over 82 pieces of text: median contrast 9.7:1. Against the darkest or brightest patch behind each one, the lowest readable text is 5.8:1 (lantern names); brass nameplates and keys start at 6.1:1. P013's flat workshop had a higher median of 11.5:1, because dark letters on brass replace pale letters on black.

Not measured: frame rate, voice-path latency and battery use on a Mac. Everything here was drawn in software on Linux, so smoothness on a real graphics chip is still unknown.

Verification (Linux, synthetic data only): Python 201 tests, 199 passed, 1 skipped, and the only failure is the macOS-only launcher check (unchanged). JavaScript 27 checks passed. Browser acceptance passed on the flat fallback, and the new `tests/workshop_room.mjs` passed on the 3D room with software drawing. The 18 synthetic voice checks were not rerun. Not yet seen on a Mac. Phone layouts were not reviewed: the owner has said Hearth is for computers only.

## P015 atmosphere, materials and idle motion

- Surfaces: `scripts/make_workshop_textures.py` now paints walnut at 2048 px and brass at 1024 px, each with colour, normal and roughness maps, plus hammered iron, cork, creased paper and a fingerprint map for glass and varnish. Turned parts are unwrapped around the lathe (`wrap()`), and edge wear and dust are written into vertex colours. Still seeded noise, no third-party artwork, about 2.4 MB in total.
- `dist/workshop/finish.js` draws the room in high dynamic range, then adds contact shadows from depth, bloom, light hanging in the air, a slight softening of the far wall and the final grade. The glass uses real transmission with a refractive index and a little dispersion.
- `dist/workshop/weather.js` draws the moonlit window (glazing bars, swaying branches, passing cloud), steam, and the idle moments. After 20 quiet seconds with the curtain open one of four starts now and then: draught, moth, drawer, gear tick. After 60 seconds the light dips by up to 12% and fireflies appear.
- Idle motion never carries or changes information. The needles and levels stay where the controls put them, and a wheel that ticks moves exactly one tooth so the train looks the same afterwards. Pointer, keyboard, scroll or focus ends it. Reduced motion turns it all off.
- The room gives up transmission and contact shadows first when frames are slow, then resolution, then steps aside for the flat workshop as before. It also caps itself at about 4.6 million pixels.
- The candle, books and bottles are ornaments. They are placed only where the bench is empty.

Deviations from the UI handoff: the workshop is lit by moonlight as well as lamps, has ornaments that are not controls, and moves slightly when idle.

Measured from painted pixels at 1440x900 with the shelf open: the median contrast is 9.0:1 (P014 measured 9.7:1) and the lowest typical value for a visible piece of text is 5.6:1 (the small line on the voice keys). Moonlight and lamplight vary behind the words, so the worst patch behind a word drops to about 4.0:1 (a lantern name and the "Her Voice" plate). At 1280x720 the median is 9.3:1.

Not measured: frame rate, voice-path latency and battery use on a Mac. This patch asks more of the graphics chip than P014 did, and everything here was drawn in software on Linux.

Verification (Linux, synthetic data only): Python 201 tests, 199 passed, 1 skipped, and the only failure is the macOS-only launcher check (unchanged). JavaScript 27 checks passed. Browser acceptance passed on the flat fallback. `tests/workshop_room.mjs` passed on the 3D room with software drawing and now also covers idle motion, reduced motion and the lighter drawing path. The 18 synthetic voice checks were not rerun. Not yet seen on a Mac.

## P016 memory that lasts

What was wrong: saved notes were never deleted, but only about nine short ones fit in a prompt, newest confirmed first. Everything else was never seen again.

- **Lookup.** `find_related` in `app/remember.py` matches what she just said against every saved note. Names and rare words count most. No model call, network or stored index.
- **New notes get a place.** The four most recent always go in. Before, about nine confirmed notes were enough to keep anything new from being used until it was confirmed or repeated.
- **Repeats are recognised at any age.** The duplicate check covered only the newest 60 notes. Coming up again now makes a note recent (migration 5, `last_seen_at`), and each note in the prompt shows its month.
- **Nothing said is skipped.** Notes were taken from the last three things she said, so a long quick stretch lost the rest. Words are now processed three at a time until none wait, and are retried if the local model is down.
- **"Forget that"** used to miss words not yet written down: they became a note afterwards, and an older note could be deleted instead. Waiting words are now dropped. A melt also covers them.

Not changed: the model and the wording used to ask it for notes, and the shelf. `privacy.md` and `docs/MEMORY.md` describe the new behaviour.

Not measured: reply time on a Mac (notes in the prompt can now total 1,400 characters, up from about 500, and vary by turn), and note quality with the real model and real speech. Lookup over 5,000 synthetic notes took 67 ms on Linux.

Verification (Linux, synthetic data only): Python 215 tests, 213 passed, 1 skipped, and the only failure is the macOS-only launcher check (unchanged). JavaScript 27 checks, browser acceptance and all 18 synthetic voice checks passed. The new tests for lost words, forgetting, melting and old memories were run against P015 and failed there.

## P017 when life changes

What was wrong: a new fact that shared most of its words with a saved one was treated as a repeat. "She no longer lives with Sam" only refreshed "She lives with Sam", and the news was lost. This rule was in every version since P001. Of ten made-up changes and near-matches tried on P016, eight were lost.

- **Repeats are stricter.** `compare` in `app/remember.py` calls a note a repeat only when a saved one already says all of it.
- **Opposites replace.** "No longer", "not", "stopped" and "used to" mark a change. The new note becomes current, and replies see the old one only as how things were before.
- **Nothing is destroyed on a guess.** The old note keeps its status and stays on the shelf. It becomes current again if the change is forgotten, if she says it again, or if she keeps or corrects it.
- **Links hold ids only** (`provenance.replaces`) and are removed when either note is deleted. No migration.
- The request to the local model gains one sentence asking it to write a changed fact in full. Notes in a prompt now show the day, not the month.

Known limits: a new name, place or number is kept beside the old note, with the later date to be trusted, because words alone cannot tell a move from two similar facts. A fact rephrased with new words can be saved twice.

Not measured: whether the real model writes changes down reliably, and reply time on a Mac.

Verification (Linux, synthetic data only): Python 222 tests, 220 passed, 1 skipped, and the only failure is the macOS-only launcher check (unchanged). JavaScript 27 checks, browser acceptance and all 18 synthetic voice checks passed. All ten made-up changes are now kept.

## P018 an orb on the desktop

The owner asked for the orb to float on the desktop with a drop-down menu instead of the curtain, and chose to keep the 3D workshop, opened from that menu. This is a second front beside the page in Brave, which is unchanged.

- **The page** (`dist/float/`, served at `/float/`) reuses the orb renderer, the voice loop and the existing API. Its background is see-through. `float-core.js` holds the placement and wording rules without browser APIs.
- **The Mac app** (`installer/orb/HearthOrb.swift`) is one see-through window over the screen. The page reports where it has drawn something, and clicks everywhere else go to the app underneath. It watches where the pointer is, never keys or other apps' contents. Web content is limited to `http://127.0.0.1:4173`, the microphone to the orb page, and the camera is always refused. It keeps the sign-in in memory only and saves the orb's place and the words switch.
- **Built on the person's own Mac** by `scripts/build_orb.sh` with Apple's Command Line Tools, into `runtime/orb/`, which Uninstall removes. Nothing is downloaded by the script. If the tools are missing, the setup window asks before opening Apple's installer.
- **Microphone.** It starts off, unlike the page in Brave, because a desktop orb is there all day. It is also off while the workshop window is open.
- **Memory.** Signing in only to talk locks the shelf again at once. "What I remember" asks for the password, and closing the menu locks it.
- **Staying signed in.** `POST /api/session/keep` (session and CSRF token required) renews the 30-minute sign-in every five minutes, only while the orb's microphone is on. It does not extend the shelf. The page in Brave does not use it, and by reading the code a talk there still ends 30 minutes after sign-in.
- **Workshop window.** `/?workshop=1` opens the same page on the workshop, with no curtain and no microphone.

Deviations from the UI handoff: a second front without the curtain, captions beside the orb rather than inside it, and a microphone that starts off.

On a MacBook Air (M2, macOS 26.6.2) commit `5252f2b` built without errors or warnings, and the app's own check reported a visible, see-through window at floating level on every desktop, with the orb renderer loaded, a secure page, the microphone and audio worklet interfaces present, and the microphone paused. Voice and AI were off and nobody looked at or clicked it.

Not measured or proven: clicks passing through to other apps, dragging, the menu and workshop window inside the app, the microphone permission and real speech, full-screen apps, more than one display, battery use and voice-path latency.

Verification (Linux, synthetic data only): Python 232 tests, 230 passed, 1 skipped, and the only failure is the macOS-only launcher check (unchanged). JavaScript 31 checks, browser acceptance, the 3D workshop check and all 18 synthetic voice checks passed. The new `tests/orb_browser_check.py` drives the orb page with a synthetic microphone, voice and model: 27 checks passed.
