// Turns the workshop into the 3D room when this machine can draw it. The flat workshop underneath is complete on its own,
// so any failure here simply leaves it in place.
const back = document.querySelector("#back"), app = document.querySelector("#app"), root = document.documentElement;
const asked = new URLSearchParams(location.search).get("room");   // ?room=flat or ?room=3d overrides the choice

async function start() {
  const canvas = document.createElement("canvas");
  canvas.id = "room"; canvas.setAttribute("aria-hidden", "true");
  const flat = (reason) => { back.classList.remove("room3d"); canvas.remove(); root.dataset.workshop = "flat"; root.dataset.workshopReason = reason; delete window.hearthRoom; };
  if (asked === "flat") { flat("asked"); return; }
  try {
    const { openRoom } = await import("/workshop/room.js");
    app.insertBefore(canvas, back);
    back.classList.add("room3d");
    window.hearthRoom = await openRoom({ back, canvas, force: asked === "3d", reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches, onLost: flat });
    root.dataset.workshop = "room3d";
  } catch (error) {
    if (location.search.includes("dev=1")) console.warn("3D workshop unavailable; flat workshop kept", error);
    flat("unavailable");
  }
}
// Let the orb and the voice settle first; reaching for the curtain starts it sooner.
if (back && app) {
  let begun = false;
  const begin = () => { if (!begun) { begun = true; start(); } };
  setTimeout(begin, root.classList.contains("own") ? 0 : 2500);
  document.querySelector("#rail")?.addEventListener("pointerenter", begin, { once: true });
}
