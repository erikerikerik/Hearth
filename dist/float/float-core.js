// Pure helpers for the floating orb. No browser APIs here, so they are unit-tested in Node.

export const ORB = 112;
const GAP = 14, EDGE = 10;
const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));

// Keeps the whole orb on the screen.
export function clampOrb(orb, screen) {
  return { x: clamp(orb.x, EDGE, screen.w - ORB - EDGE), y: clamp(orb.y, EDGE, screen.h - ORB - EDGE) };
}

// The menu drops below the orb, or goes above it, or beside it when neither fits. Words always sit beside it.
export function placePanel(kind, orb, size, screen) {
  const beside = orb.x + ORB / 2 > screen.w / 2 ? orb.x - size.w - GAP : orb.x + ORB + GAP;
  let x = beside, y = orb.y + ORB / 2 - size.h / 2;
  if (kind === "menu") {
    const below = orb.y + ORB + GAP, above = orb.y - size.h - GAP;
    if (below + size.h <= screen.h - EDGE) { x = orb.x + ORB / 2 - size.w / 2; y = below; }
    else if (above >= EDGE) { x = orb.x + ORB / 2 - size.w / 2; y = above; }
  }
  return { x: Math.round(clamp(x, EDGE, screen.w - size.w - EDGE)), y: Math.round(clamp(y, EDGE, screen.h - size.h - EDGE)) };
}

// The end of a long reply, starting at a sentence when one fits.
export function captionTail(text, room = 190) {
  const clean = String(text || "").trim().replace(/\s+/g, " ");
  if (clean.length <= room) return clean;
  const parts = clean.match(/[^.!?…]+(?:[.!?…]+["”’]?|$)\s*/g) || [clean];
  let tail = "";
  for (let index = parts.length - 1; index >= 0 && (parts[index] + tail).length <= room; index -= 1) tail = parts[index] + tail;
  if (tail.trim()) return tail.trim();
  const cut = clean.slice(-room);
  return "… " + cut.slice(cut.indexOf(" ") + 1);
}

// What the menu says about the microphone. "I can hear you" only when the voice loop reports a live track.
export function micText(state, workshopOpen) {
  if (workshopOpen) return "Off while the workshop is open.";
  return {
    paused: "Off. I can’t hear you.",
    starting: "Turning on…",
    listening: "On. I can hear you.",
    waiting: "On. Waiting while I speak.",
    blocked: "Blocked. Allow Hearth in System Settings, Privacy & Security, Microphone.",
    unavailable: "Voice isn’t installed on this Mac.",
    needsLogin: "Off until you type your password.",
    needsTap: "Click the orb to start.",
    reconnecting: "Off. Reconnecting…",
  }[state] || "Off. I can’t hear you.";
}

// on = a live microphone; wait = asked for but not live yet; off = everything else.
export function micLook(state) {
  if (state === "listening" || state === "waiting") return "on";
  return state === "starting" || state === "needsTap" ? "wait" : "off";
}
