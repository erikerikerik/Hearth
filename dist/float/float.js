// Hearth as a small orb on the desktop. This page fills a see-through window made by installer/orb/HearthOrb.swift,
// which passes clicks through everywhere except the regions reported here. It also works in a plain browser tab.
import { VoiceLoop } from "/shell/voice.js";
import { ORB, clampOrb, placePanel, captionTail, micText, micLook } from "./float-core.js";

const $ = (selector) => document.querySelector(selector);
const dock = $("#dock"), face = $("#face"), badge = $("#badge"), menu = $("#menu"), say = $("#say");
const query = new URLSearchParams(location.search);
const native = window.webkit?.messageHandlers?.hearth;
const post = (message) => native?.postMessage(message);
const SLIDERS = [["warmth", "Warmth", "#f0b13c"], ["humor", "Humor", "#9bd63c"], ["depth", "Depth", "#c46bf0"], ["questions", "Questions", "#3fd0cc"]];
const STATUS = { candidate: "Just noticed", reinforced: "Seen more than once", confirmed: "You confirmed it", corrected: "You corrected it", retired: "Let go" };
const KEEP_MS = 5 * 60 * 1000, WORDS_LINGER_MS = 6000, WORDS_PER_LETTER_MS = 60;

const S = {
  authed: false, csrf: "", open: false, view: "main", after: "", tone: null, voice: null, voices: [], kept: null, memories: [],
  wantMic: false, workshop: false, words: query.get("words") !== "0", speaker: "idle", you: "", reply: "", error: "",
};
const fraction = (key, fallback) => { const value = Number(query.get(key)); return query.has(key) && value >= 0 && value <= 1 ? value : fallback; };
let orb = { x: 0, y: 0 }, spot = { x: fraction("x", 0.9), y: fraction("y", 0.08) }, wordsTimer = 0, toneTimer = 0;
const screenSize = () => ({ w: innerWidth, h: innerHeight });

// ---------- server ----------
async function api(method, path, body, retried) {
  const headers = { "Content-Type": "application/json" };
  if (method !== "GET" && S.csrf) headers["X-CSRF-Token"] = S.csrf;
  const response = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (response.ok) return data;
  // The workshop window can sign in again and replace the session this page knew about.
  if (response.status === 403 && data.detail === "csrf_failed" && !retried && (await session())) return api(method, path, body, true);
  if (response.status === 401 && data.detail === "authentication_required") S.authed = false;
  throw Object.assign(new Error(data.detail || "request_failed"), { status: response.status });
}
async function session() {
  const data = await api("GET", "/api/session");
  S.authed = data.authenticated === true;
  S.csrf = data.csrf_token || "";
  return S.authed;
}
async function load() {
  if (!(await session())) return;
  const [shop, voices, privacy] = await Promise.all([api("GET", "/api/workshop"), api("GET", "/api/voices"), api("GET", "/api/privacy")]);
  S.tone = shop.settings.tone; S.voice = shop.settings.voice; S.kept = privacy.kept_count;
  S.memories = shop.shelf_unlocked ? shop.memories.filter((item) => item.status !== "retired") : [];
  S.voices = voices.voice_loop ? voices.voices : [];
}
// A long talk must not run into the 30-minute sign-in limit, so it is renewed only while the microphone is on.
const keep = () => { if (S.authed) api("POST", "/api/session/keep").catch(() => {}); };
setInterval(() => { if (S.wantMic && !S.workshop) keep(); }, KEEP_MS);
const lockShelf = () => { S.memories = []; if (S.authed) api("POST", "/api/shelf/lock").catch(() => {}); };

// ---------- voice ----------
const bands = { attach: (...args) => window.hearthAudioBands?.attach(...args), detach: (...args) => window.hearthAudioBands?.detach(...args) };
const loop = new VoiceLoop({ deliver: onVoice, audioBands: bands });
const micState = () => document.documentElement.dataset.micState || "paused";
const applyMic = () => loop.handleUi({ type: "ui.mic", paused: !S.wantMic || S.workshop });

function onVoice(event) {
  if (event.type === "turn.state") {
    const before = S.speaker;
    S.speaker = event.speaker;
    if (before !== event.speaker) {
      if (before !== "idle") window.hearthOrbRenderer?.event({ type: "turn-end", speaker: before, at: event.ts });
      if (event.speaker !== "idle") window.hearthOrbRenderer?.event({ type: "turn-start", speaker: event.speaker, at: event.ts });
    }
    if (event.speaker === "user") { S.you = ""; S.reply = ""; }
    clearTimeout(wordsTimer);
    if (event.speaker === "idle") wordsTimer = setTimeout(() => { S.you = S.reply = ""; words(); }, WORDS_LINGER_MS + captionTail(S.reply).length * WORDS_PER_LETTER_MS);
  } else if (event.type === "transcript.partial") {
    if (event.role === "user") { S.you = event.text; S.reply = ""; } else S.reply = event.text;
  } else if (event.type === "assistant.delivered") S.reply = event.text_so_far;
  words(); look(); draw();
}

async function setMic(on) {
  if (S.workshop) return;
  S.wantMic = on;
  if (!on) { applyMic(); S.speaker = "idle"; S.you = S.reply = ""; words(); look(); return; }
  try { if (!(await session())) { S.wantMic = false; askPassword("mic"); return; } } catch { S.wantMic = false; look(); return; }
  if (!S.wantMic) return;              // switched off again while checking
  keep();
  applyMic();
  if (loop.needsLogin) document.dispatchEvent(new CustomEvent("hearth:authenticated"));
  look();
}

let checking = false;
new MutationObserver(async () => {
  look();
  if (micState() !== "needsLogin" || !S.wantMic || checking) return;
  checking = true;                     // the old connection ended; a newer sign-in may already be good
  try {
    if (await session()) document.dispatchEvent(new CustomEvent("hearth:authenticated"));
    else { S.wantMic = false; applyMic(); askPassword("mic"); }
  } catch {} finally { checking = false; }
}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-mic-state"] });

// ---------- drawing the menu ----------
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "class") node.className = value;
    else if (key === "style") for (const [name, setting] of Object.entries(value)) node.style.setProperty(name, setting);
    else if (value === true) node.setAttribute(key, ""); else if (value !== false && value != null) node.setAttribute(key, value);
  }
  node.append(...children.filter((child) => child != null));
  return node;
}
const label = (title, note, id) => el("span", {}, title, note ? el("small", { id }, note) : null);
const toggle = (id, title, note, on, change) => el("button", { type: "button", id, class: "row", role: "switch", "aria-checked": String(on), onclick: change }, label(title, note, id + "Note"), el("i", { class: "sw" }));
const go = (id, title, note, act) => el("button", { type: "button", id, class: "row", onclick: act }, label(title, note), el("b", { class: "chev", "aria-hidden": "true" }, "›"));

function mainView() {
  const list = [
    toggle("micRow", "Microphone", micText(micState(), S.workshop), micLook(micState()) !== "off", () => setMic(!S.wantMic)),
    toggle("wordsRow", "Show the words", "Beside the orb while we talk", S.words, () => { S.words = !S.words; post({ type: "words", on: S.words }); words(); render(); }),
    el("hr"),
  ];
  if (S.authed && S.tone) {
    list.push(el("h2", {}, "How I talk"));
    for (const [key, name, colour] of SLIDERS) {
      const value = Math.round(S.tone[key] * 100), output = el("output", {}, String(value));
      list.push(el("label", { class: "sl" }, el("span", {}, name), el("input", { type: "range", id: "tone-" + key, min: 0, max: 100, value, style: { "--c": colour, "--v": value + "%" }, oninput: (event) => {
        const next = Number(event.target.value);
        S.tone[key] = next / 100; output.textContent = next; event.target.style.setProperty("--v", next + "%");
        clearTimeout(toneTimer); toneTimer = setTimeout(() => api("PATCH", "/api/settings", { tone: S.tone }).catch(failed), 350);
      } }), output));
    }
    list.push(el("h2", {}, "Voice"));
    if (S.voices.length) list.push(el("div", { class: "voices", role: "radiogroup", "aria-label": "Voice" }, ...S.voices.map((voice) => el("button", { type: "button", id: "voice-" + voice.id, role: "radio", "aria-checked": String(voice.id === S.voice.id), title: voice.note, onclick: async () => {
      S.voice = { ...S.voice, id: voice.id }; render();
      try { await api("PATCH", "/api/settings", { voice: S.voice }); loop.preview(); } catch (error) { failed(error); }
    } }, voice.label))));
    else list.push(el("p", {}, "No voices are installed on this Mac yet."));
    list.push(el("hr"), go("memoryRow", "What I remember", S.kept === 1 ? "1 thing, locked" : `${S.kept ?? 0} things, locked`, () => askPassword("memory")));
  } else list.push(go("signRow", "Type your password", "To talk and change how I sound", () => askPassword("menu")));
  list.push(go("shopRow", "Open the workshop", S.workshop ? "It’s open now" : "", openWorkshop), el("hr"),
    el("p", { class: "err", role: "alert" }, S.error),
    el("div", { class: "foot" }, el("span", {}, "Everything stays on this Mac"), native ? el("button", { type: "button", id: "quit", onclick: () => post({ type: "quit" }) }, "Quit Hearth") : null));
  return list;
}
const back = () => el("button", { type: "button", id: "back", class: "row", onclick: () => { if (S.view === "memory") lockShelf(); S.view = "main"; S.error = ""; render("#micRow"); } }, label("‹ Back"));

function passwordView() {
  const why = { mic: "Type your password so we can talk.", memory: "Type your password to see what I remember. It stays open for ten minutes, or until you close this menu.", menu: "Type your Hearth password." }[S.after];
  const input = el("input", { type: "password", id: "password", autocomplete: "off", "aria-label": "Hearth password", placeholder: "Password" });
  const button = el("button", { type: "submit", class: "key" }, S.after === "memory" ? "Turn the key" : "Continue");
  const error = el("p", { class: "err", role: "alert" });
  return [back(), el("hr"), el("p", {}, why), el("form", { onsubmit: async (event) => {
    event.preventDefault();
    if (button.disabled || !input.value) return;
    button.disabled = true; error.textContent = "";
    try { const password = input.value; input.value = ""; await unlock(password); }
    catch (problem) {
      error.textContent = problem.status === 429 ? "Too many tries. Wait a few minutes." : problem.status === 401 ? "That password didn’t fit. Try again." : "Hearth isn’t answering. Try again in a moment.";
      button.disabled = false; input.focus(); place();
    }
  } }, input, button), error];
}
async function unlock(password) {
  const goal = S.after;
  if (await session()) await api("POST", "/api/auth/reauthenticate", { password, purpose: "shelf" });
  else { S.csrf = (await api("POST", "/api/auth/login", { password })).csrf_token; S.authed = true; }
  if (goal !== "memory" && !S.workshop) await api("POST", "/api/shelf/lock");   // signing in to talk must not leave the shelf open
  await load();
  document.dispatchEvent(new CustomEvent("hearth:authenticated"));
  if (!S.open) { if (goal === "memory") lockShelf(); return; }
  S.error = ""; S.view = goal === "memory" ? "memory" : "main";
  if (goal === "mic") { setOpen(false); setMic(true); } else render(goal === "memory" ? "#back" : "#micRow");
}
function memoryView() {
  return [back(), el("hr"), el("h2", {}, "What I remember"),
    S.memories.length ? el("div", { class: "notes", tabindex: "0", role: "region", "aria-label": "What I remember" }, ...S.memories.map((item) => el("div", { class: "note" }, item.text, el("small", {}, STATUS[item.status] || "")))) : el("p", {}, "Nothing yet."),
    go("shopRow", "Correct or let go", "In the workshop", openWorkshop)];
}
function render(focus) {
  if (!S.open) return;
  const had = focus || (menu.contains(document.activeElement) && document.activeElement.id ? "#" + document.activeElement.id : "");
  menu.replaceChildren(...{ main: mainView, password: passwordView, memory: memoryView }[S.view]());
  place();
  if (had) menu.querySelector(had)?.focus({ preventScroll: true });
}
const failed = (error) => { S.error = error.status === 401 ? "" : "That change wasn’t saved. Try again."; render(); };
function askPassword(goal) { S.after = goal; S.view = "password"; if (!S.open) setOpen(true, "password"); else render(); $("#password")?.focus(); }

async function setOpen(open, view = "main") {
  if (open === S.open) return;
  if (!open && S.view === "memory" && !S.workshop) lockShelf();
  S.open = open; S.view = view; S.error = "";
  menu.hidden = !open; face.setAttribute("aria-expanded", String(open));
  if (!open) { menu.replaceChildren(); words(); return; }
  render(); words();
  if (view !== "main") return;
  try { await load(); if (S.authed) keep(); } catch { S.error = "Hearth isn’t answering. Try again in a moment."; }
  if (S.open && S.view === "main") render();
}
function openWorkshop() {
  setOpen(false);
  if (native) post({ type: "workshop" }); else window.open("/?workshop=1", "hearth-workshop");
}

// ---------- words, looks and places ----------
function words() {
  const you = captionTail(S.you, 110), reply = captionTail(S.reply);
  $("#sayYou").textContent = "You: " + you; $("#sayYou").hidden = !you;
  $("#sayHearth").textContent = reply; $("#sayHearth").hidden = !reply;
  say.hidden = !S.words || S.open || S.workshop || !(you || reply);
  place();
}
function look() {
  const state = micState(), kind = S.workshop ? "off" : micLook(state);
  dock.className = kind + (S.speaker === "think" && kind === "on" ? " think" : "");
  badge.setAttribute("aria-checked", String(kind !== "off"));
  const row = $("#micRow");
  if (row) { row.setAttribute("aria-checked", String(kind !== "off")); const note = $("#micRowNote"), text = micText(state, S.workshop); if (note.textContent !== text) { note.textContent = text; place(); } }
  draw();
}
let sent = "";
function place() {
  const screen = screenSize();
  dock.style.left = orb.x + "px"; dock.style.top = orb.y + "px";
  const regions = [[orb.x, orb.y, ORB, ORB]];
  for (const [node, kind] of [[menu, "menu"], [say, "words"]]) {
    if (node.hidden) continue;
    const size = { w: node.offsetWidth, h: node.offsetHeight }, at = placePanel(kind, orb, size, screen);
    node.style.left = at.x + "px"; node.style.top = at.y + "px";
    regions.push([at.x, at.y, size.w, size.h]);
  }
  const key = JSON.stringify(regions);
  if (key !== sent) { sent = key; post({ type: "regions", rects: regions }); }
}
function settle() { const screen = screenSize(); orb = clampOrb({ x: spot.x * screen.w, y: spot.y * screen.h }, screen); place(); }
addEventListener("resize", settle);

let grab = null, moved = false;
dock.addEventListener("pointerdown", (event) => { if (event.button) return; grab = { x: event.clientX, y: event.clientY, dx: event.clientX - orb.x, dy: event.clientY - orb.y }; moved = false; });
addEventListener("pointermove", (event) => {
  if (!grab) return;
  if (!moved && Math.hypot(event.clientX - grab.x, event.clientY - grab.y) < 5) return;
  if (!moved) { moved = true; try { dock.setPointerCapture(event.pointerId); } catch {} }
  post({ type: "dragging" });
  orb = clampOrb({ x: event.clientX - grab.dx, y: event.clientY - grab.dy }, screenSize()); place();
});
const drop = () => {
  if (grab && moved) { spot = { x: orb.x / innerWidth, y: orb.y / innerHeight }; post({ type: "moved", ...spot }); }
  grab = null;
};
addEventListener("pointerup", drop); addEventListener("pointercancel", drop);
// A drag that ends on the orb is not a click.
const clicked = (act) => (event) => { if (moved && event.detail) { moved = false; return; } act(event); };
face.addEventListener("click", clicked((event) => { setOpen(!S.open); if (S.open && !event.detail) $("#micRow")?.focus(); }));
badge.addEventListener("click", clicked(() => setMic(!S.wantMic)));
dock.addEventListener("click", (event) => { if (moved && event.target === dock) moved = false; });
addEventListener("keydown", (event) => { if (event.key === "Escape" && S.open) { setOpen(false); face.focus(); } });
document.addEventListener("pointerdown", (event) => { if (S.open && !menu.contains(event.target) && !dock.contains(event.target)) setOpen(false); });
document.addEventListener("contextmenu", (event) => event.preventDefault());

// Called by the Mac app.
window.hearthOrb = Object.freeze({
  clickedElsewhere() { setOpen(false); },
  workshop(open) {
    S.workshop = open; applyMic();
    if (open) { S.speaker = "idle"; S.you = S.reply = ""; } else session().then((ok) => { if (ok) lockShelf(); }).catch(() => {});
    words(); look(); render();
  },
});

// ---------- the orb itself: smooth while talking, slow while resting, still when the microphone is off ----------
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, zero = new Float32Array(8);
let activation = 0.38, clock = 0, last = 0, timer = 0;
const mix = (a, b, amount) => a + (b - a) * amount;
function frame(now) {
  const renderer = window.hearthOrbRenderer;
  if (!renderer) return false;
  const dt = Math.min(0.1, last ? (now - last) / 1000 : 0.016); last = now; clock += dt;
  const live = micLook(micState()) === "on" && !S.workshop;
  const levels = live ? window.hearthAudioBands?.read(S.speaker, clock, dt, false) || zero : zero;
  activation = mix(activation, S.speaker === "assistant" ? 0.72 : 0.38, live ? Math.min(1, dt * 3) : 1);
  let total = 0; for (let index = 0; index < 8; index += 1) total += levels[index] || 0;
  renderer.frame({ t: clock, dt, bands: levels, energy: Math.min(1, total / 8), speaker: S.speaker, calm: 0.62, mood: { activation, hueA: mix(306, 342, activation), hueB: mix(208, 402, activation ** 0.9) } });
  return true;
}
function draw() {
  if (timer) return;
  const step = () => {
    const drawn = frame(performance.now()), live = micLook(micState()) === "on" && !S.workshop;
    timer = !drawn ? setTimeout(step, 100) : live && !calm ? setTimeout(step, S.speaker === "idle" ? 80 : 33) : 0;
  };
  timer = setTimeout(step, 0);
}

settle(); look(); words();
loop.start(true);                        // connected, but the microphone stays off until someone turns it on
session().catch(() => {});
document.documentElement.dataset.float = "ready";
