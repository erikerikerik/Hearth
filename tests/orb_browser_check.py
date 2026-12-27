"""Real-browser check of the floating orb page with a FAKE microphone, FAKE speech engine and FAKE model.

Proves the page: microphone off until asked, menu, words, sign-in, memory lock, dragging, and the workshop in its own window.
It does NOT prove the Mac app (installer/orb), a real microphone, or real speech: that needs a Mac.

Run:  python3 tests/orb_browser_check.py          (HEARTH_BROWSER overrides the browser, HEARTH_STILLS=dir saves pictures)
"""
import json, math, os, struct, sys, tempfile, threading, time, wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import uvicorn
from argon2 import PasswordHasher
from playwright.sync_api import sync_playwright

from app.main import create_app

PASSWORD, PORT = "synthetic-orb-check", 4181
ORIGIN = f"http://127.0.0.1:{PORT}"


class FakeEngine:
    sample_rate = 24000
    def transcribe(self, pcm): return "I had a long day at work."
    def synthesize(self, text, voice_id):
        n = int(24000 * 0.6)
        return b"".join(struct.pack("<h", int(5000 * math.sin(2 * math.pi * 440 * i / 24000))) for i in range(n))


def fake_llm(base_url, model, messages, **_options):
    # Keep the synthetic thinking state observable to the browser poller.
    time.sleep(0.2)
    yield "That sounds heavy. "
    yield "What part of it stayed with you?"


def mic_wav(path):
    rate = 48000
    frames = bytearray()
    frames += b"\x00\x00" * int(rate * 0.6)
    frames += b"".join(struct.pack("<h", int(9000 * math.sin(2 * math.pi * 220 * i / rate))) for i in range(int(rate * 1.2)))
    frames += b"\x00\x00" * int(rate * 6)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(bytes(frames))


tmp = tempfile.TemporaryDirectory()
app = create_app(
    password_hash=PasswordHasher().hash(PASSWORD), cookie_secure=False, db_path=Path(tmp.name) / "h.sqlite3",
    dev_tools=False, data_dir=Path(tmp.name), llm_enabled=True, llm_stream=fake_llm, voice_engine=FakeEngine(),
)
# llm_enabled=True loads config/models.json for settings only; the model call is the fake above.
server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=PORT, log_level="warning"))
server_thread = threading.Thread(target=server.run, daemon=True)
server_thread.start()
for _ in range(100):
    if server.started: break
    time.sleep(0.1)
wav = Path(tmp.name) / "mic.wav"; mic_wav(wav)

results, failures = [], []
def check(name, ok, detail=""):
    results.append((name, ok, detail)); print(("PASS " if ok else "FAIL ") + name + (" - " + detail if detail else ""))
    if not ok: failures.append(name)

exe = os.environ.get("HEARTH_BROWSER") or None
stills = os.environ.get("HEARTH_STILLS")
with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path=exe, args=[
        "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
        f"--use-file-for-fake-audio-capture={wav}", "--autoplay-policy=no-user-gesture-required"])
    context = browser.new_context(viewport={"width": 1440, "height": 900}); context.set_default_timeout(8000)
    page = context.new_page()
    errors, console = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: console.append(m.text))
    page.add_init_script("""window.__posts=[];window.__gum=0;window.webkit={messageHandlers:{hearth:{postMessage:m=>window.__posts.push(m)}}};
      const g=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=(...a)=>{window.__gum++;return g(...a)}""")
    def wait(expr, timeout=15):
        end = time.time() + timeout
        while time.time() < end:
            if page.evaluate(expr): return True
            time.sleep(0.05)
        raise TimeoutError(expr)
    def still(name):
        if stills: page.screenshot(path=f"{stills}/{name}.png", omit_background=True)
    def posts(kind): return page.evaluate("k=>window.__posts.filter(m=>m.type===k)", kind)
    def shelf_open(): return context.request.get(f"{ORIGIN}/api/session").json()["shelf_unlocked"]
    mic = "document.documentElement.dataset.micState"

    page.goto(f"{ORIGIN}/float/", wait_until="domcontentloaded")
    wait("document.documentElement.dataset.float === 'ready' && document.documentElement.dataset.orbRenderer")
    time.sleep(1.5)
    check("microphone is never opened on its own", page.evaluate("window.__gum") == 0)
    check("page behind the orb is see-through", page.evaluate("getComputedStyle(document.body).backgroundColor") == "rgba(0, 0, 0, 0)")
    check("only the orb takes clicks at rest", len(posts("regions")[-1]["rects"]) == 1)
    still("off")

    page.click("#badge")
    page.wait_for_selector("#password")
    check("microphone asks for the password first", page.evaluate("window.__gum") == 0)
    page.fill("#password", "wrong"); page.click(".key")
    wait("document.querySelector('.err')?.textContent.includes('fit')")
    page.fill("#password", PASSWORD); page.click(".key")
    wait(f"{mic} === 'listening'")
    check("after the password the microphone is on", page.evaluate("window.__gum") == 1)
    check("signing in to talk leaves the memory shelf locked", not shelf_open())
    check("menu closes so we can talk", not page.is_visible("#menu"))

    seen, words, deadline = set(), "", time.time() + 25
    while time.time() < deadline and not ("long day at work" in words and "stayed with you" in words):
        seen.add(page.evaluate("document.querySelector('#dock').className")); words += page.inner_text("#say") if page.is_visible("#say") else ""; time.sleep(0.04)
    check("both sides of the talk show beside the orb", "long day at work" in words and "stayed with you" in words, words[-90:])
    check("orb shows it is thinking", any("think" in s for s in seen), str(seen))
    check("words take clicks only where they are", len(posts("regions")[-1]["rects"]) == 2)
    still("talking")

    page.click("#face"); page.wait_for_selector("#tone-warmth"); page.wait_for_selector(".voices")
    still("menu")
    check("menu says it can hear", "I can hear you" in page.inner_text("#micRow") or "Waiting" in page.inner_text("#micRow"), page.inner_text("#micRow"))
    page.evaluate("const r=document.querySelector('#tone-humor');r.value=81;r.dispatchEvent(new Event('input',{bubbles:true}))")
    page.click("#voice-moss"); time.sleep(0.8)
    unlocked = context.request.get(f"{ORIGIN}/api/workshop").json()["settings"]
    check("sliders and voice are saved", abs(unlocked["tone"]["humor"] - 0.81) < 0.001 and unlocked["voice"]["id"] == "moss", json.dumps(unlocked)[:200])
    page.click("#micRow"); wait(f"{mic} === 'paused'")
    check("menu turns the microphone off", page.get_attribute("#micRow", "aria-checked") == "false" and page.get_attribute("#badge", "aria-checked") == "false")

    page.click("#memoryRow"); page.wait_for_selector("#password"); still("lock")
    page.fill("#password", PASSWORD); page.click(".key"); page.wait_for_selector("#back:focus")
    check("password opens what Hearth remembers", shelf_open() and "What I remember" in page.inner_text("#menu"), page.inner_text("#menu")[:200])
    still("memory")
    page.keyboard.press("Escape"); time.sleep(0.4)
    check("closing the menu locks it again", not page.is_visible("#menu") and not shelf_open())

    box = page.locator("#face").bounding_box()
    page.mouse.move(box["x"] + 50, box["y"] + 40); page.mouse.down(); page.mouse.move(400, 600, steps=6); page.mouse.up()
    now = page.locator("#face").bounding_box()
    check("the orb drags without opening the menu", abs(now["x"] - 350) < 2 and abs(now["y"] - 560) < 2 and not page.is_visible("#menu"), str(now))
    check("its place is remembered", abs(posts("moved")[-1]["x"] * 1440 - now["x"]) < 1)
    page.click("#face"); page.wait_for_selector("#menu"); time.sleep(0.5)
    m = page.locator("#menu").bounding_box()
    check("menu fits on screen near the bottom", m["y"] >= 0 and m["y"] + m["height"] <= 900, str(m))
    page.evaluate("window.hearthOrb.clickedElsewhere()"); check("clicking another app closes the menu", not page.is_visible("#menu"))

    page.click("#badge"); wait(f"{mic} === 'listening' || {mic} === 'waiting'")
    page.click("#face"); page.wait_for_selector("#shopRow"); page.click("#shopRow")
    check("menu asks for the workshop window", len(posts("workshop")) == 1)
    page.evaluate("window.hearthOrb.workshop(true)"); wait(f"{mic} === 'paused'")
    check("microphone is off while the workshop is open", True)
    shop = context.new_page(); shop.on("pageerror", lambda e: errors.append(str(e)))
    shop.add_init_script("window.__gum=0;navigator.mediaDevices.getUserMedia=()=>{window.__gum++;return Promise.reject(new Error('no'))}")
    shop.goto(f"{ORIGIN}/?workshop=1&room=flat", wait_until="domcontentloaded"); time.sleep(2)
    state = "({pos:window.__hearth.S.paused,rail:getComputedStyle(document.querySelector('#rail')).display,gum:window.__gum,mic:document.documentElement.dataset.micState})"
    check("workshop window opens on the workshop, with no microphone", shop.evaluate(state) == {"pos": True, "rail": "none", "gum": 0, "mic": "paused"}, str(shop.evaluate(state)))
    shop.keyboard.press("Escape"); shop.set_viewport_size({"width": 1240, "height": 760}); time.sleep(0.6)
    check("Escape and resizing leave the workshop open", shop.evaluate("window.__hearth.S.paused") is True and shop.evaluate("window.__gum") == 0)
    if stills: shop.set_viewport_size({"width": 1240, "height": 790}); time.sleep(0.5); shop.screenshot(path=f"{stills}/workshop.png")
    shop.close()
    page.evaluate("window.hearthOrb.workshop(false)"); wait(f"{mic} === 'listening' || {mic} === 'waiting'")
    check("closing the workshop gives the microphone back", True)

    # Someone signs in again elsewhere: the orb must notice its old session is gone and ask, never pretend to listen.
    context.clear_cookies()
    page.click("#badge"); wait(f"{mic} === 'paused'"); page.click("#badge"); page.wait_for_selector("#password")
    check("signed out: asks for the password, microphone stays off", page.get_attribute("#badge", "aria-checked") == "false")
    check("no page errors", not errors, "; ".join(errors)[:300])
    blocked = [t for t in console if "Content Security Policy" in t or "Refused" in t]
    check("no CSP violations", not blocked, "; ".join(blocked)[:300])
    browser.close()

server.should_exit = True
server_thread.join(timeout=5)
tmp.cleanup()
print("\n%d checks, %d failed" % (len(results), len(failures)))
sys.exit(1 if failures else 0)
