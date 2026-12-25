// The workshop as a lit 3D room.
//
// The page stays in charge. Every jar, gear, button and label is still the HTML control it always was, with its own keyboard and
// screen-reader behaviour; this module reads where those controls are and stands a modelled object behind each one. If WebGL is
// missing or fails, removing the "room3d" class brings the flat workshop back with nothing lost.
import {
  BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera,
  Plane, PlaneGeometry, PMREMGenerator, PointLight, Points, PointsMaterial, Scene, SphereGeometry, SpotLight, Sprite, SRGBColorSpace, Vector3, WebGLRenderer, AdditiveBlending,
} from "/vendor/three-0.188.0.min.js";
import { createMaterials, loadTextures } from "./materials.js";
import { createFinish } from "./finish.js";
import { createLife, createWindow } from "./weather.js";
import { archedWall, board, books, bottle as makeBottle, candle as makeCandle, dial, doorKey, drawers, flask, gear, jar, key, lantern, mesh, planks, plate, resetRandom, sheet, vial } from "./models.js";

const EYE = 1500;         // distance from the eye to the plane the controls sit on
const DEEP = 150;         // how far the alcoves go back
const BENCH = 230;        // the bench is deeper
const RAD = Math.PI / 180, TAU = Math.PI * 2;
const TRAIN = { dir: 14, cha: 10, pace: 12 };

/* What the glass and brass reflect: a tall cool window on the left, a warm lamp on the right, a dark room. */
function surroundings(renderer) {
  const scene = new Scene(), shell = new Mesh(new SphereGeometry(20, 24, 16), new MeshBasicMaterial({ color: "#1a120c", side: 1 }));
  scene.add(shell);
  const panel = (w, h, x, y, z, color, power) => {
    const light = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: 2 }));
    light.position.set(x, y, z); light.lookAt(0, 0, 0); scene.add(light);
  };
  for (const [dx, dy] of [[-1.3, 1.9], [1.3, 1.9], [-1.3, -1.9], [1.3, -1.9]]) panel(2.3, 3.5, -8 + dx, 4 + dy, 8, "#dfe9f5", 7);
  panel(5, 5, 10, 5, 6, "#ffb866", 7);
  panel(16, 3, 0, 14, 3, "#ffd9a0", 4);
  panel(20, 5, 0, -9, 7, "#6b3f1c", 1.4);
  const generator = new PMREMGenerator(renderer), target = generator.fromScene(scene, 0.02);
  generator.dispose();
  return target.texture;
}

export async function openRoom({ back, canvas, reducedMotion = false, force = false, onLost = () => {} }) {
  // A browser without a real graphics chip would draw this on the processor and starve everything else, so it keeps the flat workshop.
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: !force });
  const gl = renderer.getContext(), info = gl.getExtension("WEBGL_debug_renderer_info"), chip = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  if (!force && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(chip)) { renderer.dispose(); throw new Error("no graphics chip"); }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.localClippingEnabled = true;
  let m;
  try { m = createMaterials(await loadTextures(Math.min(8, renderer.capabilities.getMaxAnisotropy()))); } catch (error) { renderer.dispose(); throw error; }

  const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 60, 4000), room = new Group(), things = new Group();
  scene.background = new Color("#050302");
  scene.environment = surroundings(renderer);
  scene.environmentIntensity = 0.7;
  scene.add(room, things);

  const sky = new HemisphereLight("#eef0f4", "#5a3a20", 0.62), sun = new DirectionalLight("#fff0dc", 3.7), moon = new SpotLight("#a9c8ff", 18, 0, 0.36, 0.25, 0);
  const pane = createWindow(renderer), finish = createFinish(renderer), life = createLife({ scene, m, still: reducedMotion });
  moon.map = pane.texture; moon.shadow.camera.near = 200; moon.shadow.camera.far = 5000;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 1.2; sun.shadow.radius = 3.5;
  const lamps = [0, 1, 2, 3].map(() => { const lamp = new PointLight("#ff9c45", 0, 330, 1); scene.add(lamp); return lamp; });
  scene.add(sky, sun, sun.target, moon, moon.target);

  const $ = (selector) => back.querySelector(selector), $$ = (selector) => [...back.querySelectorAll(selector)];
  const state = { width: 1, height: 1, scroll: 0, ratio: Math.min(devicePixelRatio || 1, 2), rich: true, look: { x: 0, y: 0, tx: 0, ty: 0 } };
  const live = new Map();   // element -> the object standing behind it
  let origin = { left: 0, top: 0 }, shape = "", shutter = null, disposed = false, dirty = true, shadows = true, lit = [], vials = [], gears = {}, gauge = null, bank = null, lampStand = null, spout = null, hovered = null, pressed = null;

  /* ---------- measuring the page ---------- */
  const measure = () => { const r = back.getBoundingClientRect(); origin = { left: r.left, top: r.top }; state.scroll = back.scrollTop; };
  const rectOf = (target) => { const r = target.getBoundingClientRect(); return { x: r.left - origin.left, y: r.top - origin.top + state.scroll, w: r.width, h: r.height }; };
  const boxOf = (element) => {
    const r = rectOf(element), transform = getComputedStyle(element).transform;
    let angle = 0;
    if (transform !== "none") { const v = transform.match(/-?[\d.e-]+/g).map(Number); angle = Math.atan2(v[1], v[0]); }
    return { cx: r.x + r.w / 2, cy: r.y + r.h / 2, w: element.offsetWidth, h: element.offsetHeight, angle };
  };
  /** Stand an object at depth z so that, from the middle of the room, it lines up with a point on the page. */
  const stand = (object, cx, cy, z = 0, angle = 0) => {
    const k = (EYE - z) / EYE, ex = state.width / 2, ey = state.scroll + state.height / 2;
    object.position.set(ex + (cx - ex) * k, -(ey + (cy - ey) * k), z);
    object.scale.setScalar(k);
    object.rotation.z = -angle;
  };
  const visible = (element) => element.offsetParent !== null && element.offsetWidth > 0;

  /* ---------- the fixed carpentry ---------- */
  const put = (object, x, y, z) => { object.position.set(x, -y, z); room.add(object); return object; };
  const shade = (x, y, w, h, z) => put(mesh(new PlaneGeometry(w, h), m.recess, { cast: false, receive: false, order: 1 }), x + w / 2, y + h / 2, z);
  const pool = (x, y, w, h, z, color, opacity) => put(mesh(new PlaneGeometry(w, h), m.pool(color, opacity), { cast: false, receive: false, order: 2 }), x, y, z);
  const net = (x, y, w, h, z, hue, opacity) => put(mesh(new PlaneGeometry(w, h), m.caustic(hue, opacity), { cast: false, receive: false, order: 2 }), x, y, z);
  const FRONT = 18;

  /* The carcass does not cast shadows: its corners are shaded by shade(), and real ones cut the back walls into hard black blocks. */
  function frameBay(r, depth, near) {
    const d = depth + FRONT, z = (FRONT - depth) / 2, { l, r: rr, t, b } = near;
    const parts = [
      put(board(l, r.h + t + b, d, m.frame, "y"), r.x - l / 2, r.y + r.h / 2 + (b - t) / 2, z),
      put(board(rr, r.h + t + b, d, m.frame, "y"), r.x + r.w + rr / 2, r.y + r.h / 2 + (b - t) / 2, z),
      put(board(r.w, t, d, m.frame, "x"), r.x + r.w / 2, r.y - t / 2, z),
      put(board(r.w, b, d, m.frame, "x"), r.x + r.w / 2, r.y + r.h + b / 2, z),
    ];
    for (const part of parts) part.castShadow = false;
  }

  const purge = (group) => {
    group.traverse((part) => { if (part.geometry && !part.isSprite) part.geometry.dispose(); });
    group.clear();
  };

  function build() {
    purge(room);
    resetRandom();
    for (const item of live.values()) { things.remove(item.object); purge(item.object); }
    live.clear();
    vials = []; gears = {}; gauge = null; shutter = null; bank = null; lampStand = null;
    const shelf = rectOf($("#shelf")), lanterns = rectOf($("#lanterns").closest(".station")), voice = rectOf($(".voicest")), privacy = rectOf($(".plate"));
    const rows = [];
    for (const station of $$(".bench .station").filter(visible)) {
      const r = rectOf(station), row = rows.find((other) => Math.abs(other.y - r.y) < 4);
      if (row) { row.w = r.x + r.w - row.x; row.h = Math.max(row.h, r.h); } else rows.push(r);
    }
    const bays = [shelf, lanterns, voice, privacy, ...rows];
    const gapTo = (r, side) => {   // half way to the neighbour, or on past the edge of the room
      let best = Infinity;
      for (const o of bays) {
        if (o === r) continue;
        const across = side === "l" || side === "r" ? o.y < r.y + r.h && o.y + o.h > r.y : o.x < r.x + r.w && o.x + o.w > r.x;
        if (!across) continue;
        const gap = side === "l" ? r.x - o.x - o.w : side === "r" ? o.x - r.x - r.w : side === "t" ? r.y - o.y - o.h : o.y - r.y - r.h;
        if (gap >= 0 && gap < best) best = gap;
      }
      return best < 200 ? best / 2 : 130;
    };
    for (const r of bays) frameBay(r, r === shelf ? DEEP : rows.includes(r) ? BENCH : r === lanterns ? 130 : 30, { l: gapTo(r, "l"), r: gapTo(r, "r"), t: gapTo(r, "t"), b: gapTo(r, "b") });
    // a strip of brass along the front edge of each bench
    for (const r of rows) put(board(r.w + 8, 3, 3, m.brass, "x", 1), r.x + r.w / 2, r.y + r.h + 3, FRONT + 1);

    /* jar alcove above, a plain cupboard front below */
    const glass = $$(".bjar .glass").map(rectOf), lines = [...new Set(glass.map((g) => Math.round(g.y + g.h)))].filter((y, i, all) => all.findIndex((o) => Math.abs(o - y) < 6) === i);
    const tags = $$(".bjar .nm").map(rectOf), under = Math.max(...tags.map((t) => t.y + t.h)) + 26;
    put(planks(shelf.w, under - shelf.y, m.back), shelf.x + shelf.w / 2, (shelf.y + under) / 2, -DEEP);
    shade(shelf.x, shelf.y, shelf.w, under - shelf.y, -DEEP + 4);
    put(planks(shelf.w, shelf.y + shelf.h - under, m.board, 220), shelf.x + shelf.w / 2, (under + shelf.y + shelf.h) / 2, -26);
    shade(shelf.x, under, shelf.w, shelf.y + shelf.h - under, -24);
    const list = rectOf($("#memlist"));
    if (list.h > 60) bank = put(drawers(shelf.w - 16, list.h + 8, m), shelf.x + shelf.w / 2, list.y + list.h / 2, -30);
    put(board(shelf.w, 14, DEEP - 10, m.shelf, "x"), shelf.x + shelf.w / 2, under + 4, -DEEP / 2 - 14);
    for (const y of lines) {
      const plank = put(board(shelf.w + 4, 15, DEEP + 28, m.shelf, "x"), shelf.x + shelf.w / 2, y + 7.5, (30 - DEEP) / 2);
      plank.castShadow = true;
      const tall = glass[0].h;
      for (const g of glass.filter((o) => Math.abs(o.y + o.h - y) < 6)) pool(g.x + g.w / 2, y - tall * 0.45, g.w * 1.9, tall * 1.9, -DEEP + 8, "#ffb765", 0.24);
    }

    // light that came through the jars lands on the wall behind them in their own colour
    for (const button of $$(".bjar")) { const g = rectOf(button.querySelector(".glass")); net(g.x + g.w * 0.66, g.y + g.h * 0.62, g.w * 1.5, g.h * 1.1, -DEEP + 10, Number(button.style.getPropertyValue("--h")), 0.34); }

    /* lanterns hang in an arched niche */
    const port = rectOf($("#lport")), cx = lanterns.x + lanterns.w / 2, cy = lanterns.y + lanterns.h / 2;
    put(archedWall(lanterns.w, lanterns.h, { x: port.x + port.w / 2 - cx, y: cy - port.y - port.h / 2, w: port.w, h: port.h }, m.board, m), cx, cy, -8);
    put(planks(port.w + 60, port.h + 40, m.back, 80), port.x + port.w / 2, port.y + port.h / 2, -120);
    shade(port.x - 10, port.y - 10, port.w + 20, port.h + 20, -116);
    put(board(port.w + 40, 12, 110, m.shelf, "x"), port.x + port.w / 2, port.y + port.h + 4, -66);
    pool(port.x + port.w / 2, port.y + port.h * 0.4, port.w * 0.95, port.h * 1.5, -112, "#ff9a3c", 0.34);

    put(planks(voice.w, voice.h, m.board, 150), voice.x + voice.w / 2, voice.y + voice.h / 2, -14);
    shade(voice.x, voice.y, voice.w, voice.h, -12);
    put(planks(privacy.w, privacy.h, m.back, 150), privacy.x + privacy.w / 2, privacy.y + privacy.h / 2, -20);
    put(plate(privacy.w - 14, privacy.h - 14, 8, m, 11), privacy.x + privacy.w / 2, privacy.y + privacy.h / 2, -7);

    /* the bench: one long top, with the back wall in shadow */
    for (const r of rows) {
      put(planks(r.w, r.h, m.back, 118), r.x + r.w / 2, r.y + r.h / 2, -BENCH);
      shade(r.x, r.y, r.w, r.h, -BENCH + 4);
      put(board(r.w, 6, BENCH, m.bench, "x"), r.x + r.w / 2, r.y + r.h + 1, -BENCH / 2 + 6);
    }
    const bench = (r) => rows.find((row) => r.y >= row.y - 2 && r.y < row.y + row.h), tubes = $$(".vial .tube").map(rectOf);
    if (tubes.length) {   // the rack
      const first = tubes[0], last = tubes[tubes.length - 1], left = first.x - 26, right = last.x + last.w + 26, floor = bench(first).y + bench(first).h - 2, foot = first.y + first.h - 5, mid = (left + right) / 2;
      put(board(right - left, floor - foot, 74, m.rack, "x", 4), mid, (floor + foot) / 2, -12);
      put(board(right - left, 13, 52, m.rack, "x", 4), mid, first.y + 30, -25);
      for (const x of [left + 7, right - 7]) put(board(14, floor - first.y + 4, 54, m.rack, "y", 4), x, (floor + first.y - 4) / 2, -28);
      pool(mid, first.y + first.h * 0.5, (right - left) * 1.5, first.h * 2, -BENCH + 8, "#ffb765", 0.34);
    }
    for (const tube of $$(".vial")) { const t = rectOf(tube.querySelector(".tube")); net(t.x + t.w * 1.05, t.y + t.h * 0.6, t.w * 1.9, t.h * 0.9, -BENCH + 10, Number(tube.style.getPropertyValue("--h")), 0.22); }
    for (const r of rows) furnish(r);
    const cog = $("#cogs");
    if (visible(cog)) {   // the iron stand the gears turn on
      const r = rectOf(cog), floor = bench(r).y + bench(r).h, dir = boxOf($("#cDir")), cha = boxOf($("#cCha")), pace = boxOf($("#cPace")), face = boxOf($(".gauge svg") ? $(".gauge") : $("#cPace"));
      const from = dir.cx - dir.w * 0.32, to = Math.max(face.cx + 20, pace.cx + 20);
      put(board(to - from, 13, 9, m.iron, "x", 3), (from + to) / 2, dir.cy, -36);
      for (const x of [dir.cx, pace.cx]) put(board(13, floor - dir.cy + 30, 9, m.iron, "y", 3), x, (floor + dir.cy - 30) / 2, -44);
      put(board(11, Math.abs(cha.cy - dir.cy) + 40, 9, m.iron, "y", 3), cha.cx, (cha.cy + dir.cy) / 2, -40);
      put(board(to - from + 40, 12, 80, m.rack, "x", 4), (from + to) / 2, floor - 7, -44);
      pool((from + to) / 2, dir.cy + 20, (to - from) * 1.5, r.h * 1.7, -BENCH + 8, "#ffb765", 0.34);
    }
    const bottle = $("#flask");
    if (visible(bottle)) {
      const r = rectOf(bottle), floor = bench(r).y + bench(r).h, tall = Math.max(8, floor - r.y - r.h);
      put(board(r.w * 1.12, tall, 96, m.rack, "x", 4), r.x + r.w / 2, r.y + r.h + tall / 2, -16);
    }

    /* the shelf is shut behind a tambour until the key turns */
    const gate = rectOf($("#gate").hidden ? $("#shelf") : $("#gate")), top = $("#gate").hidden ? shelf.y + 52 : gate.y, slats = Math.round((shelf.y + shelf.h - top) / 27), tall = (shelf.y + shelf.h - top) / slats;
    const clip = [new Plane(new Vector3(0, -1, 0), -top)], slat = m.slat.clone(), pull = m.brass.clone();
    slat.clippingPlanes = pull.clippingPlanes = clip;
    const roll = new Group();
    for (let i = 0; i < slats; i += 1) { const strip = board(shelf.w + 2, tall + 0.6, 14, slat, "x", 6); strip.position.set(0, -tall * (i + 0.5), 0); roll.add(strip); }
    const handle = board(120, 9, 12, pull, "x", 4); handle.position.set(0, top - shelf.y - shelf.h + 24, 12); roll.add(handle);
    room.add(roll);
    shutter = { clip: clip[0], x: shelf.x + shelf.w / 2, top, roll, height: shelf.y + shelf.h - top + 30, at: $("#gate").hidden ? 1 : 0, materials: [slat, pull], header: put(board(shelf.w, 9, 60, m.frame, "x"), shelf.x + shelf.w / 2, top - 5, 20) };
  }

  /* Books, bottles and a lit candle stand only where the bench is empty, never behind a word or a control. */
  function furnish(row) {
    const floor = row.y + row.h, taken = $$(".bench *").filter((e) => visible(e) && (!e.children.length || e.matches("button, svg, input, .tube, .note, .try .a, h3"))).map(rectOf).filter((r) => r.w && r.y + r.h > floor - 150 && r.y < floor && r.x < row.x + row.w && r.x + r.w > row.x);
    const free = (wide, tall) => {
      const wall = taken.filter((r) => r.y + r.h > floor - tall).map((r) => [r.x - 5, r.x + r.w + 5]).sort((a, b) => a[0] - b[0]);
      let at = row.x + 10, best = null;
      for (const [from, to] of [...wall, [row.x + row.w - 10, Infinity]]) { const room_ = from - at; if (room_ >= wide && (!best || room_ < best.room_)) best = { room_, x: at + room_ / 2 }; at = Math.max(at, to); }
      return best && best.x;
    };
    const place = (wide, tall, make, z) => { const x = free(wide, tall); if (!x) return null; const made = make(), object = made.group || made; put(object, x, floor - 3, z); taken.push({ x: x - wide / 2, w: wide, y: floor - tall, h: tall }); return made; };
    if (!lampStand) { lampStand = place(40, 128, () => makeCandle(m), -30); }
    place(112, 60, () => books(m), -52);
    place(46, 104, () => makeBottle(18, 86, m), -60);
    place(40, 76, () => makeBottle(14, 62, m), -48);
  }

  /* ---------- the things people use ---------- */
  const TITLES = ".station h2, .station h3", PAPERS = ".mrow, .note, .try .a", TAGS = ".bjar .nm, .vial .tag, .cog .tag, .gauge span", BUTTONS = "button.keybtn, .mrow button, .lcard .cyc, .reset, .addnote, .hear, .lnav, .vchips button, .plate .melt";
  function keyLook(b) {
    if (b.matches('[data-a="keep"]')) return "keyGreen";
    if (b.matches(".gone, .melt:not(.pending)")) return "keyRed";
    if (b.matches('[aria-checked="true"], .pending')) return "keyAmber";
    return b.closest(".mrow, .plate") ? "keyDark" : "keyBrass";
  }
  // Lists that scroll cut their objects at the same edge the page cuts the words.
  const cuts = new Map();
  function cutMaterial(name, box) {
    let entry = cuts.get(box);
    if (!entry) cuts.set(box, entry = { planes: [new Plane(new Vector3(0, -1, 0), 0), new Plane(new Vector3(0, 1, 0), 0)], made: {} });
    updateCuts();
    if (!entry.made[name]) { entry.made[name] = m[name].clone(); entry.made[name].clippingPlanes = entry.planes; entry.made[name].clipShadows = true; }
    return entry.made[name];
  }
  function updateCuts() {
    for (const [box, entry] of cuts) { const r = rectOf(box); entry.planes[0].constant = -(r.y - 3); entry.planes[1].constant = r.y + r.h + 3; }
  }

  function keep(element, signature, make, place) {
    let item = live.get(element);
    if (!item || item.signature !== signature) {
      if (item) { things.remove(item.object); purge(item.object); }
      const made = make();
      item = { signature, object: made.group || made, made, lift: item ? item.lift : 0 };
      live.set(element, item); things.add(item.object);
    }
    item.seen = true;
    place(item);
    return item;
  }

  function titleRect(heading) {
    const range = document.createRange();
    range.selectNode(heading.firstChild);
    const r = rectOf(range);
    return { cx: r.x + r.w / 2, cy: r.y + r.h / 2, W: r.w };
  }

  function sync() {
    measure();
    const now = [state.width, back.scrollHeight, ...$$(".station, .bjar .glass, #lport, .vial, .cog, #flask").map((e) => { const r = rectOf(e); return `${r.x | 0},${r.y | 0},${r.w | 0},${r.h | 0}`; })].join("|");
    if (now !== shape) { shape = now; build(); }
    updateCuts();
    for (const item of live.values()) item.seen = false;
    const locked = !$("#gate").hidden;

    for (const heading of $$(TITLES).filter(visible)) {
      if (heading.closest(".plate")) continue;
      const t = titleRect(heading), w = Math.round(t.W + 34), h = 30;
      keep(heading, `t${w}`, () => plate(w, h, 6, m, 8), (i) => stand(i.object, t.cx, t.cy + 1, 4));
    }
    for (const button of $$(BUTTONS).filter(visible)) {
      if (locked && button.closest("#shelf") && !button.closest("#gate")) continue;
      const b = boxOf(button), look = keyLook(button), scroller = button.closest("#memlist"), niche = button.closest("#lport"), gate = button.closest("#gate"), w = Math.round(b.w), h = Math.round(b.h);
      if (niche && Math.abs(b.cx - rectOf(niche).x - niche.clientWidth / 2) > niche.clientWidth / 2 + 30) continue;
      keep(button, `k${look}${w},${h}`, () => { const material = scroller ? cutMaterial(look, scroller) : m[look], cap = key(w, h, material), group = new Group(); group.add(cap); return Object.assign(group, { cap }); },
        (i) => { i.z = gate ? 60 : niche ? -40 : button.closest(".mrow") ? 9 : button.closest(".plate") ? 3 : 1; stand(i.object, b.cx, b.cy, i.z, b.angle); });
    }
    for (const item of $$(PAPERS).filter(visible)) {
      if (locked && item.closest("#shelf")) continue;
      const b = boxOf(item), scroller = item.closest("#memlist"), note = item.matches(".note"), w = Math.round(b.w), h = Math.round(b.h);
      keep(item, `p${w},${h}`, () => {
        const group = new Group();
        group.add(sheet(w, h, scroller ? cutMaterial("paper", scroller) : m.paper, note ? 9 : 5));
        if (note) { const pin = mesh(new SphereGeometry(5.5, 18, 12), m.keyRed); pin.position.set(0, h / 2 - 9, 8); group.add(pin); }
        return group;
      }, (i) => { i.tall = h; stand(i.object, b.cx, b.cy, note ? -4 : item.matches(".a") ? -8 : 0, b.angle); });
    }
    for (const label of $$(TAGS).filter(visible)) {
      const b = boxOf(label), hot = !!label.closest('.bjar[aria-pressed="true"]'), w = Math.round(b.w), h = Math.round(b.h);
      if (locked && label.closest("#shelf")) continue;
      keep(label, `g${w},${h},${hot}`, () => sheet(w, h, hot ? m.tagHot : m.tag, 3), (i) => stand(i.object, b.cx, b.cy, label.closest(".bjar") ? 32 : label.closest(".vial") ? 27 : 22, b.angle));
    }
    for (const button of $$(".bjar")) {
      const glass = button.querySelector(".glass"), r = rectOf(glass), w = Math.round(r.w), h = Math.round(r.h), hue = Number(button.style.getPropertyValue("--h")), fill = Number(button.style.getPropertyValue("--fill")), hot = button.getAttribute("aria-pressed") === "true";
      const beads = [...glass.querySelectorAll(".bead")].map((bead) => ({ hue, status: bead.classList.contains("candidate") ? "candidate" : bead.classList.contains("reinforced") ? "reinforced" : "confirmed" }));
      keep(button, `j${w},${h},${fill},${hot},${beads.map((b) => b.status[0]).join("")}`, () => jar(w, h, hue, fill, beads, hot, m), (i) => { i.z = -w / 2 + 14; stand(i.object, r.x + r.w / 2, r.y + r.h / 2 + 1, i.z); });
    }
    vials = [];
    for (const tube of $$(".vial")) {
      const r = rectOf(tube.querySelector(".tube")), w = Math.round(r.w), h = Math.round(r.h), item = keep(tube, `v${w},${h}`, () => vial(w, h, Number(tube.style.getPropertyValue("--h")), m), (i) => stand(i.object, r.x + r.w / 2, r.y + r.h / 2, 0));
      item.target = Number(tube.style.getPropertyValue("--v")) || 0;
      vials.push(item);
    }
    gears = {};
    const value = (id) => Number($(id).getAttribute("aria-valuenow") || 0) / 100;
    for (const [name, id, metal] of [["dir", "#cDir", "brass"], ["cha", "#cCha", "copper"], ["pace", "#cPace", "brass"]]) {
      const element = $(id);
      if (!visible(element)) continue;
      const r = rectOf(element.querySelector("svg")), radius = Math.round(r.w / 2 * 0.94 * 10) / 10;
      const item = keep(element, `c${radius}`, () => gear(TRAIN[name], radius, m[metal], m), (i) => stand(i.object, r.x + r.w / 2, r.y + r.h / 2, 0));
      item.value = value(id); item.centre = [r.x + r.w / 2, r.y + r.h / 2];
      gears[name] = item;
    }
    const face = $(".gauge svg");
    if (face && visible($(".gauge"))) {
      const r = rectOf(face), radius = Math.round(r.w / 2 / 1.24);
      gauge = keep(face, `d${radius}`, () => dial(radius, m.dialPush, m), (i) => stand(i.object, r.x + r.w / 2, r.y + r.h / 2, 0));
      gauge.target = Number((($("#gNeedle").getAttribute("transform") || "").match(/rotate\((-?[\d.]+)/) || [])[1] || -120);
    }
    const bottle = $("#flask"); spout = null;
    if (visible(bottle) && bottle.querySelector("svg rect")) {
      const r = rectOf(bottle), liquid = bottle.querySelector("svg g rect"), hue = Math.round(Number((liquid.getAttribute("fill").match(/hsl\((\d+)/) || [])[1] || 40) / 3) * 3, level = (150 - Number(liquid.getAttribute("y"))) / 150 * 0.9;
      spout = { x: r.x + r.w / 2, top: r.y + 4, wide: r.w * 0.3 };
      keep(bottle, `f${r.w | 0},${r.h | 0},${hue},${level.toFixed(2)}`, () => flask(r.w, r.h, hue, level, m), (i) => stand(i.object, r.x + r.w / 2, r.y + r.h / 2, -8));
    }
    const lock = $(".plate .lock");
    lit = [];
    const port = $("#lport"), hole = rectOf(port), dark = $("#lanterns").classList.contains("dark");
    for (const lamp of $$(".lcard .lamp")) {
      const r = rectOf(lamp), card = lamp.closest(".lcard");
      if (r.x + r.w < hole.x - 40 || r.x > hole.x + hole.w + 40) continue;
      const flameSize = lamp.querySelector(".flame"), strength = flameSize ? (Number((flameSize.style.transform.match(/scale\(([\d.]+)/) || [])[1] || 0.55) - 0.55) / 0.9 : 0, heat = dark || !flameSize ? 0 : Math.max(0.12, strength), w = Math.round(r.w), h = Math.round(r.h);
      const item = keep(lamp, `l${w},${h},${heat.toFixed(2)},${card.classList.contains("empty")}`, () => lantern(w, h, heat, card.classList.contains("empty"), m), (i) => stand(i.object, r.x + r.w / 2, r.y + r.h / 2, -46));
      if (heat) lit.push({ item, heat, away: Math.abs(r.x + r.w / 2 - hole.x - hole.w / 2) });
    }
    const keyIcon = locked && $("#gate svg");
    if (keyIcon) { const r = rectOf(keyIcon); keep(keyIcon, "key", () => doorKey(74, m), (i) => stand(i.object, r.x + r.w / 2, r.y + r.h / 2, 66)); }
    if (lock) lock.dataset.kept = "";

    for (const [element, item] of live) if (!item.seen) { things.remove(item.object); purge(item.object); live.delete(element); }
    lit.sort((a, b) => a.away - b.away);
    shutter.target = locked ? 0 : 1;
    light();
    shadows = true;
  }

  function light() {
    const cx = state.width / 2, cy = -(state.scroll + state.height / 2), half = Math.max(state.width, state.height) / 2 + 60;
    sun.position.set(cx - 520, cy + 820, 1150); sun.target.position.set(cx, cy, -40);
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 200, far: 2600 });
    sun.shadow.camera.updateProjectionMatrix();
    // The moon stands outside a tall window behind the visitor's left shoulder.
    moon.position.set(cx - state.width * 0.95, cy + state.height * 0.95, 1150); moon.target.position.set(cx - state.width * 0.10, cy - state.height * 0.10, -140);
    moon.angle = Math.atan(half * 0.56 / moon.position.distanceTo(moon.target.position));
    lamps.forEach((lamp, index) => {
      const source = lit[index], candle = index === 3 && lampStand;
      lamp.userData.power = source && index < 3 ? 26 + source.heat * 46 : candle ? 34 : 0;
      if (candle) lamp.position.copy(lampStand.group.position).add(new Vector3(0, 116, 30));
      else if (source) lamp.position.copy(source.item.object.position).add(new Vector3(0, 0, 26));
      lamp.intensity = lamp.userData.power;
    });
  }

  /* What the idle room is allowed to play with right now. */
  const around = {
    lamp: () => (lit[0] ? lit[0].item.object.position : lampStand ? lamps[3].position : null),
    gears: () => !!(gears.dir && gears.cha),
    steam: () => { if (!spout) return null; const p = new Group(); stand(p, spout.x, spout.top, -8); return { x: p.position.x, y: p.position.y, z: -8, tall: 150, wide: spout.wide }; },
    view: () => ({ x: 0, y: -state.scroll, w: state.width, h: state.height }),
    /** Drawers nothing on the page is lying in front of, nearest the bottom first. */
    freeDrawers: () => {
      if (!bank || !shutter || shutter.at < 0.99) return [];
      const covers = $$("#memlist .mrow, #memlist p, #memlist li, #shelf button, #shelf p").filter(visible).map(rectOf), { width: w, height: h } = bank.userData.each;
      return bank.userData.fronts.filter((drawer) => {
        const x = bank.position.x + drawer.position.x, y = -bank.position.y - drawer.position.y;
        return y > state.scroll + h && y < state.scroll + state.height - h && !covers.some((r) => r.x < x + w / 2 && r.x + r.w > x - w / 2 && r.y < y + h / 2 && r.y + r.h > y - h / 2);
      }).reverse();
    },
  };

  /* ---------- dust in the light ---------- */
  const DUST = 70, dust = new BufferGeometry(), specks = new Float32Array(DUST * 3), drift = Array.from({ length: DUST }, (_, i) => [((i * 97) % 101) / 101, ((i * 57) % 89) / 89, ((i * 31) % 47) / 47]);
  dust.setAttribute("position", new BufferAttribute(specks, 3));
  const motes = new Points(dust, new PointsMaterial({ map: m.glowMap, size: 5, color: "#ffd9a0", transparent: true, opacity: 0.34, blending: AdditiveBlending, depthWrite: false }));
  motes.frustumCulled = false; motes.renderOrder = 9;
  scene.add(motes);
  function blowDust(time) {
    drift.forEach(([a, b, c], i) => {
      specks[i * 3] = ((a + Math.sin(time * 0.07 + i) * 0.02) % 1) * state.width;
      specks[i * 3 + 1] = -(state.scroll + ((b - time * (0.004 + c * 0.006)) % 1 + 1) % 1 * state.height);
      specks[i * 3 + 2] = -120 + c * 150;
    });
    dust.attributes.position.needsUpdate = true;
  }

  /* ---------- drawing ---------- */
  function resize() {
    const w = Math.max(1, back.clientWidth), h = Math.max(1, back.clientHeight);
    state.ratio = Math.min(state.ratio, Math.max(1, Math.sqrt(4.6e6 / (w * h))));   // a very large screen does not need every last pixel
    if (w !== state.width || h !== state.height || renderer.getPixelRatio() !== state.ratio) {
      state.width = w; state.height = h;
      renderer.setPixelRatio(state.ratio);
      renderer.setSize(w, h, false);
      finish.resize(Math.round(w * state.ratio), Math.round(h * state.ratio), state.rich ? (state.ratio > 1.5 ? 2 : 4) : 2);
      shape = "";
    }
  }
  function aim() {
    const near = 60, { x, y } = state.look;   // the eye moves a little; the plane the controls sit on stays exactly put
    camera.position.set(state.width / 2 + x, -(state.scroll + state.height / 2) + y, EYE);
    camera.near = near; camera.userData.tall = state.height;
    const k = near / EYE;
    camera.projectionMatrix.makePerspective((-state.width / 2 - x) * k, (state.width / 2 - x) * k, (state.height / 2 - y) * k, (-state.height / 2 - y) * k, near, camera.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); camera.updateMatrixWorld();
  }
  const ease = (from, to, dt, speed) => (reducedMotion || Math.abs(to - from) < 0.0004 ? to : from + (to - from) * (1 - Math.exp(-dt * speed)));

  /** Move everything one step. Returns true while something is still travelling. */
  function move(dt, time) {
    let moving = false;
    const idle = life.step(dt, time, around);
    const go = (from, to, speed) => { const next = ease(from, to, dt, speed); if (next !== to) moving = true; return next; };
    for (const item of vials) { item.at = go(item.at ?? item.target, item.target, 14); item.made.pour(item.at); item.made.fizz(reducedMotion ? 2 : time); }
    if (gears.dir && gears.cha) {
      // Two meshed wheels: turning either one turns both, teeth always in the gaps.
      const { dir, cha } = gears, turn = (dir.value * 170 + cha.value * 120) * RAD, angle = Math.atan2(-(cha.centre[1] - dir.centre[1]), cha.centre[0] - dir.centre[0]);
      dir.turn = go(dir.turn ?? turn, turn, 9);
      let a = -dir.turn;
      a -= life.out.teeth * TAU / TRAIN.dir;   // idling, the train moves on by whole teeth and looks the same after
      dir.made.wheel.rotation.z = a;
      cha.made.wheel.rotation.z = angle + Math.PI + Math.PI / TRAIN.cha - (a - angle) * TRAIN.dir / TRAIN.cha;
    }
    if (gears.pace) { const turn = -gears.pace.value * 300 * RAD; gears.pace.turn = go(gears.pace.turn ?? turn, turn, 9); gears.pace.made.wheel.rotation.z = gears.pace.turn + life.out.teeth * TAU / TRAIN.pace; }
    for (const item of Object.values(gears)) { const at = (120 - item.value * 240) * RAD; item.hand = go(item.hand ?? at, at, 12); item.made.needle.rotation.z = item.hand; }
    if (gauge) { const at = -gauge.target * RAD; gauge.hand = go(gauge.hand ?? at, at, 7); gauge.made.needle.rotation.z = gauge.hand; }
    if (shutter) { shutter.at = go(shutter.at, shutter.target ?? shutter.at, 4.2); stand(shutter.roll, shutter.x, shutter.top, 38); shutter.clip.constant = shutter.roll.position.y; shutter.roll.position.y += shutter.at * shutter.height; shutter.roll.visible = shutter.at < 0.995; shutter.header.visible = shutter.roll.visible; }
    for (const [element, item] of live) {
      if (item.z === undefined) continue;
      const want = element === pressed ? -5 : element === hovered ? (element.matches(".bjar") ? 14 : 5) : 0;
      item.lift = go(item.lift || 0, want, 18);
      item.object.position.z = item.z + item.lift;
    }
    state.look.x = go(state.look.x, state.look.tx, 5); state.look.y = go(state.look.y, state.look.ty, 5);
    if (moving) shadows = true;
    if (!reducedMotion) {
      const flames = lit.slice(0, 3).map((source, index) => [source.item.made, lamps[index], index]);
      if (lampStand) flames.push([lampStand, lamps[3], 3]);
      for (const [{ flame, halo }, lamp, index] of flames) {
        const flicker = 1 + 0.07 * Math.sin(time * 9.1 + index * 2) + 0.05 * Math.sin(time * 14.7 + index * 5) - idle.gust * (0.22 + 0.2 * Math.sin(time * 17 + index));
        lamp.intensity = lamp.userData.power * flicker;
        if (!flame) continue;
        flame.userData.tall ??= flame.scale.y; flame.scale.y = flame.userData.tall * (0.94 + 0.09 * flicker); halo.userData.wide ??= halo.scale.x; halo.scale.setScalar(halo.userData.wide * (0.5 + 0.5 * flicker));
      }
      m.flame.rotation = -idle.gust * 0.55 + 0.03 * Math.sin(time * 3.1);
      for (const [element, item] of live) {
        if (item.made.flame || element.matches(".lamp")) item.object.rotation.z = idle.sway * 0.07;
        else if (element.matches(".note")) {   // it hangs from its pin, so only the foot lifts and the top never sinks into the wall
          const lift = idle.gust * 0.10 * (1 + Math.sin(time * 13 + item.object.position.x));
          item.object.rotation.x = -lift; item.object.position.z = -4 + Math.sin(lift) * item.tall / 2;
        }
        else if (item.object.userData.marbles) item.object.userData.marbles.forEach(({ ball, y }, i) => { ball.position.y = y + idle.bob * 1.8 * Math.sin(time * 1.1 + i * 1.9 + item.object.position.x); ball.rotation.z = idle.bob * time * 0.2; });
      }
      if (bank) for (const drawer of bank.userData.fronts) {
        const at = drawer === idle.drawer ? idle.drawerAt : 0;
        drawer.userData.home ??= drawer.position.z;
        if (drawer.position.z !== drawer.userData.home + at * 84) { drawer.position.z = drawer.userData.home + at * 84; shadows = true; }
        if (at && !ember.parent) scene.add(ember);
        if (at) { ember.position.set(bank.position.x + drawer.position.x, bank.position.y + drawer.position.y + bank.userData.each.height * 0.46, -6); ember.material.opacity = at * 0.8; ember.scale.set(bank.userData.each.width * 1.25, 70, 1); }
      }
      ember.visible = !!idle.drawer;
      if (idle.name === "tick") shadows = true;
    }
    blowDust(reducedMotion ? 3 : time);
    return moving;
  }

  const ember = new Sprite(m.glow("#ffab4a", 0.79)); ember.renderOrder = 8;
  let clock = 0, last = 0, painted = 0, request = 0, slow = 0, smooth = 0;
  const stats = { frames: 0, quality: "high", ratio: state.ratio };
  function paint(dt) {
    if (dirty) { dirty = false; resize(); sync(); }
    clock += dt;
    const moving = move(dt, clock);
    if (shadows) { renderer.shadowMap.needsUpdate = true; shadows = false; }
    aim();
    const time = reducedMotion ? 3 : clock, { out } = life, air = finish.air;
    renderer.info.reset();
    pane.draw(time, out.gust);
    moon.updateMatrixWorld(); moon.target.updateMatrixWorld(); moon.shadow.updateMatrices(moon);
    air.moonMatrix.value.copy(moon.shadow.matrix); air.gobo.value = pane.texture; air.moonColor.value.set(0.42, 0.62, 1).multiplyScalar(0.00055);
    lamps.forEach((lamp, i) => { air.lampAt.value[i].copy(lamp.position); air.lampColor.value[i].set(1, 0.50, 0.17).multiplyScalar(lamp.intensity * 0.02); });
    finish.develop.exposure.value = 1.08 - out.hush * 0.12;
    finish.render(scene, camera, { rich: state.rich, time });
    stats.frames += 1;
    return moving;
  }
  function economise() {
    if (state.rich) { state.rich = false; m.simplify(); state.width = 0; } else state.ratio = state.ratio > 1.5 ? 1.5 : 1;
    stats.quality = "balanced"; stats.ratio = state.ratio; dirty = true;
  }
  let travelling = false;
  function tick(now) {
    request = 0;
    if (disposed || back.inert || document.hidden) { last = 0; return; }
    const gap = last ? now - last : 16;
    // The browser asks for frames at its own pace; long gaps mean the room is too heavy here. First draw fewer pixels, then step aside.
    if (gap > 40) slow += gap > 200 ? 6 : 1; else if ((smooth += 1) > 30) slow = smooth = 0;
    // Nothing moving but candles and dust: draw at a third of the rate and leave the GPU to the voice.
    if (dirty || travelling || (!reducedMotion && now - painted > (life.out.busy ? 30 : 48))) {
      if (slow > 14 && !force && (state.rich || state.ratio > 1)) {   // first give up bent glass and contact shadows, then pixels
        slow = 0;
        economise();
      }
      if (slow > 40 && !force) { close(); onLost("too-slow"); return; }
      travelling = paint(Math.min(0.05, (now - (painted || now - 16)) / 1000));
      painted = now;
    }
    last = now;
    if (!reducedMotion || travelling || dirty) request = requestAnimationFrame(tick);
  }
  const wake = () => { dirty = true; if (!request && !disposed) request = requestAnimationFrame(tick); };

  /* ---------- listening to the page ---------- */
  const watcher = new MutationObserver(wake);
  watcher.observe(back, { subtree: true, childList: true, attributes: true, characterData: true, attributeFilter: ["class", "style", "hidden", "inert", "aria-pressed", "aria-checked", "aria-valuenow", "transform", "open"] });
  const sizes = new ResizeObserver(wake);
  sizes.observe(back);
  const control = (event) => (event.target.closest ? event.target.closest("button") : null);
  const on = (target, name, handler, options) => { target.addEventListener(name, handler, options); return () => target.removeEventListener(name, handler, options); };
  const present = () => life.touch();
  const off = [
    ...["pointermove", "pointerdown", "wheel", "scroll", "focusin"].map((name) => on(back, name, present, { passive: true, capture: true })), on(window, "keydown", present, true),
    on(back, "scroll", wake, { passive: true, capture: true }),
    on(window, "resize", wake),
    on(document, "visibilitychange", wake),
    on(back, "pointerover", (e) => { hovered = control(e); wake(); }),
    on(back, "pointerleave", () => { hovered = null; state.look.tx = state.look.ty = 0; wake(); }),
    on(back, "pointerdown", (e) => { pressed = control(e); wake(); }),
    on(window, "pointerup", () => { if (pressed) { pressed = null; wake(); } }),
    on(back, "pointermove", (e) => {
      if (reducedMotion || e.pointerType !== "mouse") return;
      state.look.tx = (e.clientX / state.width - 0.5) * 70; state.look.ty = (0.5 - e.clientY / state.height) * 44; travelling = true;
    }, { passive: true }),
    on(canvas, "webglcontextlost", (e) => { e.preventDefault(); close(); onLost("context-lost"); }),
  ];
  if (document.fonts) document.fonts.ready.then(wake);

  function close() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(request);
    watcher.disconnect(); sizes.disconnect(); off.forEach((stop) => stop());
    purge(room); purge(things); life.dispose(); pane.dispose(); finish.dispose(); renderer.dispose();
  }

  dirty = true;
  paint(0.016);   // compile everything while the curtain is still shut, so the first lift is smooth
  wake();
  return {
    close, wake, stats: () => ({ ...stats, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, objects: live.size }),
    /** Test hook: settle every movement and draw one frame. */
    settle(seconds = 3) { cancelAnimationFrame(request); request = -1; dirty = true; resize(); sync(); for (let t = 0; t < seconds; t += 0.05) move(0.05, clock += 0.05); dirty = false; shadows = true; paint(0); },
    resume() { request = 0; wake(); },
    /** Test and filming hooks: start one idle moment, or step the stopped clock by hand and draw. */
    moment(name) { return life.now(name, around); },
    rest(seconds) { life.rest(seconds); },
    touch() { life.touch(); },
    economise,
    step(seconds) { paint(seconds); return { ...life.out, drawer: !!life.out.drawer, quiet: life.quiet(), needles: Object.values(gears).map((g) => g.made.needle.rotation.z) }; },
  };
}
