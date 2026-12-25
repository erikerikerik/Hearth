// The things in the workshop, built from code. One unit is one CSS pixel; every model is centred on its own origin.
import {
  BoxGeometry, BufferAttribute, CircleGeometry, CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry, Mesh, Path, PlaneGeometry, RoundedBoxGeometry, Shape,
  SphereGeometry, Sprite, TorusGeometry, Vector2,
} from "/vendor/three-0.188.0.min.js";

const TAU = Math.PI * 2;
let seed = 7;
const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export const resetRandom = () => { seed = 7; };

/** Lay a tileable texture over a shape in real units, grain along x or y, so boards of any size keep the same grain. */
export function grain(geometry, along = "x", tile = 620) {
  const p = geometry.attributes.position, n = geometry.attributes.normal, uv = new Float32Array(p.count * 2), ox = random(), oy = random();
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let a, b;
    if (az >= ax && az >= ay) { a = x; b = y; } else if (ax >= ay) { a = z; b = y; } else { a = x; b = z; }
    if (along === "y") [a, b] = az >= ax && az >= ay ? [y, x] : ax >= ay ? [y, z] : [z, x];
    uv[i * 2] = a / tile + ox; uv[i * 2 + 1] = b / tile + oy;
  }
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  return geometry;
}

export function mesh(geometry, material, { cast = true, receive = true, order = 0 } = {}) {
  const item = new Mesh(geometry, material);
  item.castShadow = cast; item.receiveShadow = receive; item.renderOrder = order;
  return item;
}

export function board(w, h, d, material, along = w >= h ? "x" : "y", radius = 2.5) {
  return mesh(grain(new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 2.01, h / 2.01, d / 2.01)), along), material);
}

/** A row of upright planks, each a little different in depth. */
export function planks(w, h, material, width = 96) {
  const group = new Group(), count = Math.max(1, Math.round(w / width)), each = w / count;
  for (let i = 0; i < count; i += 1) {
    const plank = board(each - 1.2, h, 14, material, "y", 2);
    plank.position.set(-w / 2 + each * (i + 0.5), 0, -7 + random() * 3);
    plank.castShadow = false;
    group.add(plank);
  }
  return group;
}

/** A bank of small drawers with brass knobs. */
export function drawers(w, h, m) {
  const group = new Group(), across = Math.max(2, Math.round(w / 150)), down = Math.max(1, Math.round(h / 66)), dw = w / across, dh = h / down;
  for (let i = 0; i < across * down; i += 1) {
    const x = -w / 2 + dw * (i % across + 0.5), y = h / 2 - dh * (Math.floor(i / across) + 0.5), front = board(dw - 7, dh - 7, 14, m.board, "x", 4), knob = mesh(new SphereGeometry(5.5, 18, 12), m.brass), rose = mesh(new CylinderGeometry(8, 9, 3, 24), m.brass);
    front.position.set(x, y, random() * 3); knob.position.set(x, y, 17); rose.position.set(x, y, 9.5); rose.rotation.x = Math.PI / 2;
    group.add(front, knob, rose);
  }
  return group;
}

/** Paper with lifted corners. */
export function sheet(w, h, material, curl = 5) {
  const geometry = new PlaneGeometry(w, h, 14, 10), p = geometry.attributes.position, tilt = random() - 0.5;
  for (let i = 0; i < p.count; i += 1) {
    const u = p.getX(i) / w * 2, v = p.getY(i) / h * 2;
    p.setZ(i, curl * (Math.abs(u * v) ** 3 * (1 + 0.6 * u * Math.sign(tilt)) + 0.22 * u * u));
  }
  geometry.computeVertexNormals();
  return mesh(grain(geometry, "x", 420), material);
}

export function key(w, h, material) {
  return mesh(grain(new RoundedBoxGeometry(w, h, 12, 3, Math.min(5, h / 2.05)), "x", 260), material);
}

const screw = (material, dark, r = 3) => {
  const group = new Group(), head = mesh(new SphereGeometry(r, 14, 8, 0, TAU, 0, Math.PI / 2), material), slot = mesh(new BoxGeometry(r * 1.6, r * 0.35, r), dark, { cast: false });
  head.rotation.x = Math.PI / 2; head.scale.y = 0.6;
  slot.rotation.z = random() * 3; slot.position.z = r * 0.22;
  group.add(head);
  if (r > 3) group.add(slot);
  return group;
};

export function plate(w, h, d, m, inset = 8) {
  const group = new Group();
  group.add(mesh(grain(new RoundedBoxGeometry(w, h, d, 2, Math.min(2.4, d / 2.05)), "x", 380), m.plate));
  if (h > 60) for (const [bw, bh, x, y] of [[w - 34, 2.4, 0, h / 2 - 15], [w - 34, 2.4, 0, 15 - h / 2], [2.4, h - 34, w / 2 - 15, 0], [2.4, h - 34, 15 - w / 2, 0]]) {   // a raised border
    const line = board(bw, bh, 5, m.brass, "x", 1.1);
    line.position.set(x, y, d / 2); group.add(line);
  }
  const spots = h > 60 ? [[-1, 1], [1, 1], [-1, -1], [1, -1]] : [[-1, 0], [1, 0]];
  for (const [sx, sy] of spots) {
    const s = screw(m.brass, m.ink, h > 60 ? 4.5 : 2.2);
    s.position.set(sx * (w / 2 - inset), sy * (h / 2 - inset), d / 2);
    group.add(s);
  }
  return group;
}

const lathe = (points, segments = 40) => new LatheGeometry(points.map(([x, y]) => new Vector2(Math.max(0.01, x), y)), segments);

/* A soft-cornered vessel profile from the middle of the base, up the side. */
function jarProfile(r, h, inset = 0) {
  const R = r - inset, base = -h / 2 + inset, foot = Math.min(12, r * 0.3), points = [[0, base]];
  for (let i = 0; i <= 6; i += 1) { const a = i / 6 * Math.PI / 2; points.push([R - foot + Math.sin(a) * foot, base + foot - Math.cos(a) * foot]); }
  if (!inset) {
    const top = h / 2, neck = r * 0.74;
    for (let i = 0; i <= 8; i += 1) { const a = i / 8 * Math.PI / 2; points.push([neck + (R - neck) * Math.cos(a), top - 20 + Math.sin(a) * 11]); }
    points.push([neck, top - 5], [neck + 3, top - 4], [neck + 3, top]);
  }
  return points;
}

/** beads: [{hue, status}], fill: 0..1 */
export function jar(w, h, hue, fill, beads, hot, m) {
  const group = new Group(), r = w / 2, shell = lathe(jarProfile(r, h), 48), inside = jarProfile(r, h, 4);
  const back = mesh(shell, hot ? m.glassHotBack : m.glassBack, { cast: false, receive: false, order: 1 }), front = mesh(shell, hot ? m.glassHot : m.glass, { receive: false, order: 5 });
  front.castShadow = false;
  const level = -h / 2 + 4 + Math.max(0.17, Math.min(0.72, fill)) * (h - 26);
  const body = mesh(lathe([...inside.filter(([, y]) => y < level), [r - 4, level]], 48), m.liquid(hue), { cast: false, receive: false, order: 3 });
  const surface = mesh(new CircleGeometry(r - 4, 40), m.surface(hue), { cast: false, receive: false });
  surface.rotation.x = -Math.PI / 2; surface.position.y = level;
  const lid = mesh(grain(new CylinderGeometry(r * 0.80, r * 0.82, 12, 48), "x", 200), m.brass), rim = mesh(new TorusGeometry(r * 0.81, 1.8, 8, 48), m.brass), knob = mesh(new SphereGeometry(5, 18, 12), m.brass);
  lid.position.y = h / 2 + 4; rim.rotation.x = Math.PI / 2; rim.position.y = h / 2 - 1; knob.position.y = h / 2 + 13;
  group.add(back, body, surface, lid, rim, knob, front);
  const size = Math.min(10.5, r * 0.26), perRow = Math.max(1, Math.floor((w - 14) / (size * 2.1)));
  beads.slice(0, perRow * 4).forEach((bead, i) => {
    const row = Math.floor(i / perRow), inRow = Math.min(perRow, beads.length - row * perRow), x = (i % perRow - (inRow - 1) / 2) * size * 2.1 + (row % 2 ? size * 0.4 : 0), y = Math.max(-h / 2 + 5 + size, level + size * 0.2) + row * size * 1.8;   // marbles float, so their colour and glow stay readable
    const ball = mesh(new SphereGeometry(size, 28, 18), m.marble(bead.hue, bead.status), { cast: false, order: 4 });
    ball.position.set(x, y, r * 0.34);
    group.add(ball);
    if (bead.status === "candidate") {
      const ring = mesh(new TorusGeometry(size, 1.5, 8, 36), m.surface(bead.hue), { cast: false, order: 4 });
      ring.position.copy(ball.position); ring.position.z += 1;
      group.add(ring);
    }
    if (bead.status === "confirmed") {
      const halo = new Sprite(m.glow("#ffe9bd", 0.55));
      halo.scale.setScalar(size * 5); halo.position.set(x, y, r * 0.36); halo.renderOrder = 6;
      group.add(halo);
    }
  });
  if (hot) {
    const halo = new Sprite(m.glow("#ff9a2e", 0.6));
    halo.scale.set(w * 2.5, h * 2.1, 1); halo.position.z = -r - 14; halo.renderOrder = 0;
    group.add(halo);
  }
  return group;
}

/** A corked tube. Returns {group, pour(level)} so the liquid can move without rebuilding glass. */
export function vial(w, h, hue, m) {
  const group = new Group(), r = w / 2, points = [], inner = [], R = r - 3.2;
  for (let i = 0; i <= 10; i += 1) { const a = i / 10 * Math.PI / 2; points.push([Math.sin(a) * r, -h / 2 + r - Math.cos(a) * r]); inner.push([Math.sin(a) * R, R - Math.cos(a) * R]); }
  points.push([r, h / 2 - 3], [r + 3, h / 2 - 2], [r + 3, h / 2]);
  const shell = lathe(points, 36), bottom = mesh(lathe(inner, 36), m.liquid(hue), { cast: false, order: 3 }), column = mesh(new CylinderGeometry(R, R, 1, 36, 1, true), m.liquid(hue), { cast: false, order: 3 });
  const surface = mesh(new CircleGeometry(R, 32), m.surface(hue), { cast: false });
  surface.rotation.x = -Math.PI / 2;
  const floor = -h / 2 + 3.2, cork = mesh(new CylinderGeometry(r * 0.86, r * 0.70, 22, 28), m.cork);
  bottom.position.y = floor; cork.position.y = h / 2 + 5;
  const bubbles = [0, 1, 2].map((i) => { const b = mesh(new SphereGeometry(1.6 + i * 0.5, 10, 8), m.glass, { cast: false, order: 4 }); b.position.set((i - 1) * r * 0.42, 0, R * 0.6); group.add(b); return b; });
  group.add(mesh(shell, m.glassBack, { cast: false, receive: false, order: 1 }), bottom, column, surface, cork, mesh(shell, m.glass, { cast: false, receive: false, order: 5 }));
  let tall = 1;
  return {
    group,
    pour(level) { tall = Math.max(1, level * h - r); column.scale.y = tall; column.position.y = floor + R + tall / 2; surface.position.y = floor + R + tall; },
    fizz(time) { bubbles.forEach((b, i) => { const u = (time * (0.10 + i * 0.03) + i * 0.37) % 1; b.position.y = floor + 8 + u * (tall + R - 12); b.visible = tall > 14; }); },
  };
}

/* Teeth sit on a pitch circle at 0.92 of the radius; the first tooth points along +x. */
function gearShape(teeth, r, spokes) {
  const shape = new Shape(), step = TAU / teeth, root = r * 0.84;
  for (let i = 0; i < teeth; i += 1) {
    const a = i * step;
    [[root, -0.29], [r * 0.93, -0.215], [r, -0.13], [r, 0.13], [r * 0.93, 0.215], [root, 0.29]].forEach(([d, at], j) => {
      const x = Math.cos(a + at * step) * d, y = Math.sin(a + at * step) * d;
      if (i === 0 && j === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    });
  }
  shape.closePath();
  const hub = r * 0.52, rim = r * 0.72;
  for (let i = 0; i < spokes; i += 1) {
    const a = (i + 0.16) * TAU / spokes, b = (i + 0.84) * TAU / spokes, hole = new Path();
    hole.absarc(0, 0, rim, a, b, false);
    hole.absarc(0, 0, hub, b - 0.05, a + 0.05, true);
    hole.closePath();
    shape.holes.push(hole);
  }
  return shape;
}

/** Returns {group, wheel, needle}: the wheel turns with the train, the needle shows this gear's own value. */
export function gear(teeth, r, metal, m) {
  const group = new Group(), wheel = new Group();
  const body = grain(new ExtrudeGeometry(gearShape(teeth, r, 6), { depth: 11, bevelEnabled: true, bevelThickness: 2.4, bevelSize: 1.5, bevelOffset: -1.5, bevelSegments: 2, curveSegments: 10 }), "x", 330);
  const disc = mesh(body, metal), collar = mesh(new TorusGeometry(r * 0.62, 1.6, 8, 48), metal);
  disc.position.z = -8; collar.position.z = 5.4;
  wheel.add(disc, collar);
  const hub = dial(r * 0.46, m.dial, m, metal);
  hub.group.position.z = 6;
  const axle = mesh(new CylinderGeometry(r * 0.2, r * 0.2, 40, 24), m.iron);
  axle.rotation.x = Math.PI / 2; axle.position.z = -28;
  group.add(wheel, hub.group, axle);
  return { group, wheel, needle: hub.needle };
}

export function dial(r, face, m, metal = m.brass) {
  const group = new Group(), needle = new Group();
  const bezel = mesh(grain(lathe([[r * 1.24, -6], [r * 1.22, 4], [r * 1.12, 7.5], [r * 1.02, 6], [r * 0.98, 0]], 56), "x", 200), metal);
  bezel.rotation.x = Math.PI / 2;
  const plateFace = mesh(new CircleGeometry(r, 48), face, { cast: false }), hand = mesh(new BoxGeometry(Math.max(2.4, r * 0.09), r * 0.86, 1.6), m.needle), cap = mesh(new SphereGeometry(r * 0.13, 16, 10), metal);
  plateFace.position.z = 2; hand.position.set(0, r * 0.32, 5); cap.position.z = 5;
  needle.add(hand);
  group.add(bezel, plateFace, needle, cap);
  return { group, needle };
}

const FLASK = [[0, -0.5], [0.38, -0.5], [0.435, -0.485], [0.455, -0.455], [0.445, -0.42], [0.135, 0.20], [0.12, 0.25], [0.12, 0.455], [0.155, 0.475], [0.155, 0.5]];

export function flask(w, h, hue, level, m) {
  const group = new Group(), shell = lathe(FLASK.map(([x, y]) => [x * w, y * h]), 56);
  const inner = FLASK.slice(0, 7).map(([x, y]) => [Math.max(0, x * w - 3.5), y * h + (y < -0.49 ? 3.5 : 0)]), top = -h / 2 + level * h;
  const cut = [], at = (y) => { for (let i = 1; i < inner.length; i += 1) if (inner[i][1] >= y && inner[i][1] > inner[i - 1][1]) { const u = (y - inner[i - 1][1]) / (inner[i][1] - inner[i - 1][1]); return inner[i - 1][0] + (inner[i][0] - inner[i - 1][0]) * u; } return inner[inner.length - 1][0]; };
  for (const point of inner) if (point[1] < top) cut.push(point);
  cut.push([at(top), top]);
  const surface = mesh(new CircleGeometry(at(top), 40), m.surface(hue), { cast: false });
  surface.rotation.x = -Math.PI / 2; surface.position.y = top;
  const collar = mesh(new TorusGeometry(w * 0.15, 3, 10, 40), m.brass), halo = new Sprite(m.glow(`hsl(${hue},90%,55%)`, 0.34));
  collar.rotation.x = Math.PI / 2; collar.position.y = h * 0.40;
  halo.scale.set(w * 2, h * 1.3, 1); halo.position.set(0, -h * 0.25, -w * 0.5);
  group.add(halo, mesh(shell, m.glassBack, { cast: false, receive: false, order: 1 }), mesh(lathe(cut, 56), m.liquid(hue), { cast: false, order: 3 }), surface, collar, mesh(shell, m.glass, { cast: false, receive: false, order: 5 }));
  return group;
}

/** heat 0 is unlit. Returns {group, flame, halo}. */
export function lantern(w, h, heat, empty, m) {
  const group = new Group(), r = w * 0.36, low = -h / 2, add = (geometry, material, y, options) => { const part = mesh(geometry, material, options); part.position.y = y; group.add(part); return part; };
  add(grain(lathe([[0, 0], [r * 1.24, 0], [r * 1.24, 4], [r * 1.02, 9], [r * 0.96, 11], [0, 11]]), "x", 160), m.brass, low);
  if (empty) {
    const post = add(new TorusGeometry(h * 0.33, 1.6, 8, 40, Math.PI), m.iron, low + 11);
    post.scale.x = 0.62;
    return { group };
  }
  const top = h / 2 - 25;
  add(grain(lathe([[r * 1.2, 0], [r * 1.2, 3], [r * 0.78, 10], [r * 0.40, 14], [r * 0.40, 18], [0, 19]]), "x", 160), m.brass, top);
  for (let i = 0; i < 4; i += 1) {
    const a = Math.PI / 4 + i * Math.PI / 2, bar = add(new CylinderGeometry(1.3, 1.3, top - low - 9, 8), m.brass, (top + low + 10) / 2);
    bar.position.x = Math.cos(a) * r; bar.position.z = Math.sin(a) * r;
  }
  add(new TorusGeometry(6.5, 1.5, 8, 24), m.brass, h / 2 - 3);
  const tall = (top - low) * 0.30;
  add(new CylinderGeometry(r * 0.36, r * 0.4, tall, 20), m.wax, low + 11 + tall / 2, { cast: false });
  add(new CylinderGeometry(0.8, 0.8, 5, 6), m.ink, low + 13 + tall, { cast: false });
  add(new CylinderGeometry(r * 0.92, r * 0.92, top - low - 11, 32, 1, true), m.glass, (top + low + 11) / 2, { cast: false, receive: false, order: 5 });
  if (!heat) return { group };
  const flame = new Sprite(m.flame), halo = new Sprite(m.glow("#ff9c36", 0.75)), size = 0.62 + heat * 0.55;
  flame.center.set(0.5, 0.06);
  flame.scale.set(w * 0.36 * size, w * 0.60 * size, 1); flame.position.set(0, low + 13 + tall, r * 0.2); flame.renderOrder = 4;
  halo.scale.setScalar(w * (1.9 + heat * 1.9)); halo.position.set(0, low + 24 + tall, 2); halo.renderOrder = 6;
  group.add(flame, halo);
  return { group, flame, halo };
}

export function doorKey(size, m) {
  const group = new Group(), bow = mesh(new TorusGeometry(size * 0.2, size * 0.055, 12, 32), m.brass), stem = mesh(new CylinderGeometry(size * 0.05, size * 0.05, size * 0.56, 14), m.brass);
  bow.position.x = -size * 0.28; stem.rotation.z = Math.PI / 2; stem.position.x = size * 0.2;
  group.add(bow, stem);
  for (const [x, long] of [[0.42, 0.17], [0.31, 0.12]]) { const bit = mesh(new BoxGeometry(size * 0.07, size * long, size * 0.05), m.brass); bit.position.set(size * x, -size * long / 2, 0); group.add(bit); }
  return group;
}

/** A panel with an arched window, and the brass trim around it. window: {x,y,w,h} relative to the panel centre. */
export function archedWall(w, h, window, material, m) {
  const outline = (Kind, grow) => {
    const path = new Kind(), left = window.x - window.w / 2 - grow, right = window.x + window.w / 2 + grow, top = window.y + window.h / 2 + grow, low = window.y - window.h / 2 - grow, r = window.h * 0.42;
    path.moveTo(left, low); path.lineTo(right, low); path.lineTo(right, top - r);
    path.bezierCurveTo(right, top - r * 0.3, right - r * 0.5, top, right - r * 1.2, top);
    path.lineTo(left + r * 1.2, top);
    path.bezierCurveTo(left + r * 0.5, top, left, top - r * 0.3, left, top - r);
    path.closePath();
    return path;
  };
  const wall = new Shape([new Vector2(-w / 2, -h / 2), new Vector2(w / 2, -h / 2), new Vector2(w / 2, h / 2), new Vector2(-w / 2, h / 2)]);
  wall.holes.push(outline(Path, 0));
  const trim = outline(Shape, 6);
  trim.holes.push(outline(Path, -1));
  const group = new Group(), panel = mesh(grain(new ExtrudeGeometry(wall, { depth: 16, bevelEnabled: false, curveSegments: 24 }), "x"), material);
  const edge = mesh(grain(new ExtrudeGeometry(trim, { depth: 5, bevelEnabled: true, bevelSize: 1.5, bevelThickness: 2, bevelSegments: 2, curveSegments: 24 }), "x", 300), m.brass);
  panel.position.z = -16;
  group.add(panel, edge);
  return group;
}
