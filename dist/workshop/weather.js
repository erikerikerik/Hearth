// The air and the small life of the room: moonlight moving through branches, steam, a candle, and what happens when nobody is touching anything.
//
// Nothing here carries information. Needles, levels and labels belong to room.js and always tell the truth; the idle moments only borrow
// parts that look the same afterwards (a wheel turns by exactly one tooth) and all of them stop when someone reaches for the room.
import {
  AdditiveBlending, CanvasTexture, Group, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Sprite, SpriteMaterial, WebGLRenderTarget,
} from "/vendor/three-0.188.0.min.js";
import { moth as makeMoth } from "./models.js";

const TAU = Math.PI * 2;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------- the window the moon shines through ---------- */

/** A bare tree, drawn once. Red is the tree, green how far along the twig a point is, so tips can sway more than the trunk. */
function treeTexture() {
  const size = 512, canvas = document.createElement("canvas"), g = canvas.getContext("2d");
  canvas.width = canvas.height = size;
  g.fillStyle = "#000"; g.fillRect(0, 0, size, size); g.lineCap = "round";
  let seed = 41;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const grow = (x, y, angle, long, wide, depth) => {
    const nx = x + Math.cos(angle) * long, ny = y + Math.sin(angle) * long;
    g.strokeStyle = "#f00"; g.lineWidth = wide; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + nx) / 2 + (random() - 0.5) * long * 0.3, (y + ny) / 2 + (random() - 0.5) * long * 0.3, nx, ny); g.stroke();
    if (depth > 6) { for (let i = 0; i < 2; i += 1) { g.fillStyle = "#f00"; g.beginPath(); g.ellipse(nx + (random() - 0.5) * 18, ny + (random() - 0.5) * 18, 5, 2.6, random() * 3, 0, TAU); g.fill(); } return; }
    const forks = depth < 2 ? 3 : 2;
    for (let i = 0; i < forks; i += 1) grow(nx, ny, angle + (i - (forks - 1) / 2) * 0.72 + (random() - 0.5) * 0.45, long * (0.70 + random() * 0.16), wide * 0.66, depth + 1);
  };
  grow(size * 1.02, size * 0.96, -2.45, 118, 17, 0);
  grow(size * 0.98, -8, 2.55, 84, 9, 2);
  return new CanvasTexture(canvas);
}

/** The picture of light the moon throws: arched panes, glazing bars, swaying branches, a cloud now and then. */
export function createWindow(renderer) {
  const target = new WebGLRenderTarget(384, 384, { depthBuffer: false }), scene = new Scene(), lens = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = new ShaderMaterial({
    depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false,
    uniforms: { tree: { value: treeTexture() }, time: { value: 0 }, gust: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D tree; uniform float time, gust;
      float bar(float x, float at, float w){ return smoothstep(w, w + 0.012, abs(x - at)); }
      void main(){
        vec2 p = (vUv - 0.5) * 2.0;
        float half_ = 0.46, spring = 0.24, top = length(vec2(p.x, max(p.y - spring, 0.0)) / vec2(1.0, 1.0));
        float pane = smoothstep(half_ + 0.012, half_ - 0.012, p.y > spring ? top : abs(p.x)) * smoothstep(-0.74, -0.715, p.y);
        pane *= bar(p.x, 0.0, 0.020) * bar(abs(p.x), 0.235, 0.011) * bar(p.y, spring, 0.017) * bar(p.y, -0.09, 0.011) * bar(p.y, -0.41, 0.011);
        vec2 q = vUv; float loose = (1.0 - q.x) * (0.012 + gust * 0.045);
        q += loose * vec2(sin(time * 0.9 + q.y * 5.0) + 0.5 * sin(time * 2.3 + q.x * 9.0), 0.8 * sin(time * 1.2 + q.x * 6.0));
        float wood = 0.0; for (int i = 0; i < 5; i++) { float a = float(i) * 1.2566; wood += texture2D(tree, q + vec2(cos(a), sin(a)) * 0.006).r; } wood /= 5.0;
        float cloud = 0.80 + 0.20 * sin(time * 0.071 + p.x * 1.6 + sin(time * 0.043) * 2.0);
        gl_FragColor = vec4(vec3(pane * (1.0 - wood * 0.88) * cloud), 1.0);
      }`,
  });
  scene.add(new Mesh(new PlaneGeometry(2, 2), material));
  return {
    texture: target.texture,
    draw(time, gust) { material.uniforms.time.value = time; material.uniforms.gust.value = gust; renderer.setRenderTarget(target); renderer.render(scene, lens); renderer.setRenderTarget(null); },
    dispose() { target.dispose(); material.uniforms.tree.value.dispose(); material.dispose(); },
  };
}

/* ---------- steam and idle life ---------- */

const FIRST = 20, LATE = 60;   // seconds of quiet before the first small moment, and before the room settles for the night

export function createLife({ scene, m, still }) {
  const group = new Group(), steam = [], flies = [];
  scene.add(group);
  for (let i = 0; i < 9; i += 1) {
    const puff = new Sprite(new SpriteMaterial({ map: m.smoke, color: "#c9d6dc", transparent: true, depthWrite: false, opacity: 0 }));
    puff.renderOrder = 7; steam.push(puff); group.add(puff);
  }
  for (let i = 0; i < 8; i += 1) {
    const fly = new Sprite(new SpriteMaterial({ map: m.glowMap, color: "#d6ff6a", transparent: true, depthWrite: false, opacity: 0, blending: AdditiveBlending }));
    fly.renderOrder = 8; flies.push(fly); group.add(fly);
  }
  const visitor = makeMoth(m); visitor.group.visible = false; visitor.group.scale.setScalar(1.45); group.add(visitor.group);

  let quiet = 0, next = FIRST, moment = null, last = "", seed = 11;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const out = { gust: 0, sway: 0, hush: 0, teeth: 0, bob: 0, drawer: null, drawerAt: 0, busy: false, name: "" };
  const LENGTH = { draught: 6, moth: 15, drawer: 7, tick: 1.6 };

  const begin = (name, around) => {
    const drawer = name === "drawer" ? around.freeDrawers()[0] : null;
    if (name === "drawer" && !drawer) return false;
    if (name === "moth" && !around.lamp()) return false;
    if (name === "tick" && !around.gears()) return false;
    moment = { name, age: 0, drawer }; last = name;
    return true;
  };

  return {
    out,
    /** Someone is here: let whatever is happening finish quickly, and start counting again. */
    touch() { quiet = 0; next = FIRST; if (moment && moment.name !== "tick") { moment.leaving = true; if (moment.age > 3) moment.age = Math.max(moment.age, LENGTH[moment.name] - (moment.name === "moth" ? 3 : 1.8)); } },
    /** Test and filming hook: start a moment now. */
    now(name, around) { quiet = Math.max(quiet, FIRST); moment = null; return begin(name, around); },
    rest(seconds) { quiet = seconds; next = Infinity; },
    quiet: () => quiet,
    step(dt, time, around) {
      const spout = around.steam();
      steam.forEach((puff, i) => {
        const u = ((still ? 0.35 : time * 0.085) + i / steam.length) % 1, on = spout ? Math.min(1, u * 7) * (1 - u) ** 1.3 * 0.34 : 0, side = Math.sin(time * 0.6 + i * 2.1 + u * 4) * 9 * u + out.gust * u * 46;
        puff.visible = on > 0.01;
        if (!puff.visible) return;
        puff.position.set(spout.x + side, spout.y + u * spout.tall, spout.z + 6 + i % 3);
        puff.scale.setScalar(spout.wide * (0.7 + u * 2.6)); puff.material.opacity = on; puff.material.rotation = i + time * 0.12;
      });
      if (still) return out;

      quiet += dt;
      if (!moment && quiet > next) {
        const order = ["draught", "moth", "tick", "drawer"].filter((name) => name !== last).sort(() => random() - 0.5);
        for (const name of order) if (begin(name, around)) break;
        next = quiet + 9 + random() * 9 + (moment ? LENGTH[moment.name] : 0);
      }
      const ease = 1 - Math.exp(-dt * (quiet < 1 ? 3.2 : 0.5)), late = quiet > LATE ? 1 : 0;
      out.hush += (late - out.hush) * ease; if (out.hush < 0.002 && !late) out.hush = 0;
      out.bob += ((quiet > FIRST ? 1 : 0) - out.bob) * ease; if (out.bob < 0.002 && quiet < FIRST) out.bob = 0;
      Object.assign(out, { gust: 0, sway: 0, drawer: null, drawerAt: 0, busy: !!moment || out.hush > 0, name: moment ? moment.name : "" });
      visitor.group.visible = false;
      if (moment) {
        moment.age += dt * (moment.leaving ? 3 : 1);
        const age = moment.age, end = LENGTH[moment.name], strength = smooth(0, 1.2, age) * smooth(end, end - 1.8, age);
        if (moment.name === "draught") { out.gust = strength * (0.75 + 0.25 * Math.sin(age * 5)); out.sway = strength * Math.sin(age * 2.6); }
        if (moment.name === "drawer") { out.drawer = moment.drawer; out.drawerAt = strength; }
        if (moment.name === "tick") out.teeth = Math.floor(out.teeth) + Math.min(0.9999, smooth(0, 0.55, age) - 0.06 * Math.sin(Math.min(1, Math.max(0, age - 0.55) / 0.4) * TAU) * (age > 0.55 ? 1 : 0));
        if (moment.name === "moth") {
          const lamp = around.lamp();
          if (lamp) {
            const a = age * 2.1, away = (1 - smooth(0, 3, age) * smooth(end, end - 3, age)) * 420, near = 34 + 15 * Math.sin(age * 1.7) + 8 * Math.sin(age * 4.3);
            const x = lamp.x + Math.cos(a) * near + away, y = lamp.y + 8 + Math.sin(a * 1.31) * near * 0.62 + away * 0.45 + Math.sin(age * 11) * 2.5, z = lamp.z + 40 + Math.sin(a) * 22;
            visitor.group.position.set(x, y, z); visitor.group.rotation.z = Math.cos(a) * 0.7; visitor.group.rotation.x = -0.5; visitor.group.visible = true; visitor.beat(time);
          }
        }
        if (age >= end) { if (moment.name === "tick") out.teeth = Math.floor(out.teeth) + 1; moment = null; }
      }
      const home = around.view();
      flies.forEach((fly, i) => {
        const pulse = Math.max(0, Math.sin(time * (0.55 + i * 0.05) + i * 2.4)) ** 3, on = out.hush * pulse;
        fly.visible = on > 0.01;
        fly.position.set(home.x + home.w * (0.08 + 0.84 * ((i * 0.381) % 1)) + Math.sin(time * 0.31 + i * 1.7) * 60, home.y - home.h * (0.30 + 0.55 * ((i * 0.618) % 1)) + Math.sin(time * 0.43 + i) * 34, 30 + 40 * Math.sin(time * 0.2 + i));
        fly.scale.setScalar(15 + 7 * pulse); fly.material.opacity = on;
      });
      return out;
    },
    dispose() { scene.remove(group); for (const sprite of [...steam, ...flies]) sprite.material.dispose(); },
  };
}
