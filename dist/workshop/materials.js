// Surfaces of the workshop: every texture is a local file painted by scripts/make_workshop_textures.py.
import {
  AdditiveBlending, BackSide, CanvasTexture, Color, DoubleSide, FrontSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  RepeatWrapping, SpriteMaterial, SRGBColorSpace, TextureLoader, Vector2,
} from "/vendor/three-0.188.0.min.js";

const FOLDER = "/workshop/textures/";

export async function loadTextures(anisotropy) {
  const loader = new TextureLoader();
  const load = async (name, colour) => {
    const texture = await loader.loadAsync(`${FOLDER}${name}.jpg`);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = anisotropy;
    if (colour) texture.colorSpace = SRGBColorSpace;
    return texture;
  };
  const names = ["walnut", "brass", "paper", "walnut-normal", "brass-normal", "paper-normal", "walnut-rough", "brass-rough"];
  const loaded = await Promise.all(names.map((name, index) => load(name, index < 3)));
  return Object.fromEntries(names.map((name, index) => [name, loaded[index]]));
}

/* Glass you can see: clear in the middle, bright where it curves away or catches a light.
   Cheaper than real transmission, which would draw the whole room twice while the language model shares the same GPU. */
function glass(tint, { rim = 0.62, base = 0.05, side = FrontSide, emissive = 0 } = {}) {
  const material = new MeshPhysicalMaterial({
    color: tint, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.5,
    transparent: true, depthWrite: false, side, emissive: tint, emissiveIntensity: emissive,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      float edge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.2);
      float shine = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
      outgoingLight += diffuse * edge * ${(0.45 + emissive).toFixed(2)};
      diffuseColor.a = clamp(${base.toFixed(2)} + edge * ${rim.toFixed(2)} + smoothstep(0.7, 2.2, shine) * 0.55, 0.0, 1.0);
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `glass-${rim}-${base}-${emissive}`;
  return material;
}

function canvas(size, paint) {
  const element = document.createElement("canvas");
  element.width = element.height = size;
  paint(element.getContext("2d"), size);
  const texture = new CanvasTexture(element);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const glowTexture = () => canvas(128, (g, s) => {
  const fill = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  for (const [at, alpha] of [[0, 1], [0.18, 0.55], [0.45, 0.16], [0.75, 0.035], [1, 0]]) fill.addColorStop(at, `rgba(255,255,255,${alpha})`);
  g.fillStyle = fill;
  g.fillRect(0, 0, s, s);
});

const flameTexture = () => canvas(128, (g, s) => {
  g.filter = "blur(2px)";
  const leaf = (wide, top, bottom) => {
    g.beginPath();
    g.moveTo(s / 2, top);
    g.bezierCurveTo(s / 2 + wide * 0.35, top + 28, s / 2 + wide, bottom - 34, s / 2, bottom);
    g.bezierCurveTo(s / 2 - wide, bottom - 34, s / 2 - wide * 0.35, top + 28, s / 2, top);
    g.fill();
  };
  g.fillStyle = "#ff8a1f"; leaf(40, 6, 122);
  g.fillStyle = "#ffc04d"; leaf(29, 28, 119);
  g.fillStyle = "#fff4cf"; leaf(17, 56, 114);
});

/* The dark that gathers in the corners of a box. */
const recessTexture = () => canvas(256, (g, s) => {
  const picture = g.createImageData(s, s);
  for (let y = 0; y < s; y += 1) for (let x = 0; x < s; x += 1) {
    const u = Math.min(x, s - 1 - x) / s, top = y / s, low = (s - 1 - y) / s;
    const dark = 1 - (1 - 0.80 * Math.exp(-u * 13)) * (1 - 0.88 * Math.exp(-top * 9)) * (1 - 0.62 * Math.exp(-low * 14));
    picture.data[(y * s + x) * 4 + 3] = dark * 255;
  }
  g.putImageData(picture, 0, 0);
});

/* Enamel face for the gauge and the gear hubs. The needle is a separate part. */
const dialTexture = (danger) => canvas(256, (g, s) => {
  const c = s / 2;
  g.fillStyle = "#f7ecd0"; g.fillRect(0, 0, s, s);
  const shade = g.createRadialGradient(c, c, c * 0.5, c, c, c);
  shade.addColorStop(0, "rgba(120,80,30,0)"); shade.addColorStop(1, "rgba(120,80,30,.4)");
  g.fillStyle = shade; g.fillRect(0, 0, s, s);
  g.lineCap = "round";
  if (danger) {
    g.strokeStyle = "#b23a24"; g.lineWidth = 13;
    g.beginPath(); g.arc(c, c, c * 0.72, (30 - 40) * Math.PI / 180, 30 * Math.PI / 180); g.stroke();
  }
  g.strokeStyle = "#20140a";
  for (let i = 0; i <= 20; i += 1) {
    const a = (-120 + i * 12) * Math.PI / 180, major = i % 5 === 0;
    g.lineWidth = major ? 9 : 4;
    g.beginPath();
    g.moveTo(c + Math.sin(a) * c * (major ? 0.62 : 0.74), c - Math.cos(a) * c * (major ? 0.62 : 0.74));
    g.lineTo(c + Math.sin(a) * c * 0.84, c - Math.cos(a) * c * 0.84);
    g.stroke();
  }
});

export function createMaterials(t) {
  const wood = (color, extra) => new MeshStandardMaterial({
    map: t.walnut, normalMap: t["walnut-normal"], roughnessMap: t["walnut-rough"], normalScale: new Vector2(0.42, 0.42),
    color, roughness: 1, metalness: 0, envMapIntensity: 0.35, ...extra,
  });
  const metal = (color, extra) => new MeshStandardMaterial({
    map: t.brass, normalMap: t["brass-normal"], roughnessMap: t["brass-rough"], normalScale: new Vector2(0.5, 0.5),
    color, roughness: 1, metalness: 0.9, envMapIntensity: 1, ...extra,
  });
  const enamel = (color, extra) => new MeshPhysicalMaterial({
    color, roughness: 0.42, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.25, normalMap: t["brass-normal"], normalScale: new Vector2(0.25, 0.25),
    envMapIntensity: 0.7, ...extra,
  });
  const paper = (color, extra) => new MeshStandardMaterial({
    map: t.paper, normalMap: t["paper-normal"], normalScale: new Vector2(0.5, 0.5), color, roughness: 0.92, metalness: 0, envMapIntensity: 0.4, side: DoubleSide, ...extra,
  });
  const glow = glowTexture();
  const set = {
    frame: wood("#a29a8a"), shelf: wood("#cfc3ad"), board: wood("#4d4a43", { normalScale: new Vector2(0.2, 0.2) }), back: wood("#4c4840", { normalScale: new Vector2(0.2, 0.2) }), bench: wood("#c8bda8"), rack: wood("#b5ab98"), slat: wood("#6b665c", { normalScale: new Vector2(0.22, 0.22) }),
    brass: metal("#fff3d2"), plate: metal("#fffaf0", { metalness: 0.42, envMapIntensity: 0.85 }), copper: metal("#ffb48c"), iron: metal("#4b4a4d", { metalness: 0.75, envMapIntensity: 0.8 }),
    keyBrass: metal("#fff8e8", { metalness: 0.4, envMapIntensity: 0.6 }), keyDark: enamel("#2b1a10"), keyGreen: enamel("#1f4a24"), keyRed: enamel("#64200f"), keyAmber: enamel("#ffc95e", { emissive: "#ffa01c", emissiveIntensity: 0.25 }),
    paper: paper("#fffaf0"), tag: paper("#fff6e2"), tagHot: paper("#ffc56a", { emissive: "#ff9a20", emissiveIntensity: 0.22 }),
    cork: new MeshStandardMaterial({ map: t["walnut-rough"], normalMap: t["paper-normal"], color: "#d39a5a", roughness: 0.95 }),
    wax: new MeshPhysicalMaterial({ color: "#f3e2b8", roughness: 0.6, emissive: "#c9772a", emissiveIntensity: 0.3 }),
    ink: new MeshStandardMaterial({ color: "#1a0f08", roughness: 0.5 }), needle: new MeshStandardMaterial({ color: "#8f2413", roughness: 0.4 }),
    dial: new MeshStandardMaterial({ map: dialTexture(false), roughness: 0.5, envMapIntensity: 0.5 }), dialPush: new MeshStandardMaterial({ map: dialTexture(true), roughness: 0.5, envMapIntensity: 0.5 }),
    glassBack: glass("#d9e6d2", { rim: 0.16, base: 0.02, side: BackSide }), glass: glass("#f2efd8", { rim: 0.6, base: 0.015 }),
    glassHotBack: glass("#ffb54a", { rim: 0.18, base: 0.02, side: BackSide, emissive: 0.2 }), glassHot: glass("#ffc768", { rim: 0.85, base: 0.015, emissive: 0.5 }),
    recess: new MeshBasicMaterial({ map: recessTexture(), transparent: true, depthWrite: false }),
    flame: new SpriteMaterial({ map: flameTexture(), blending: AdditiveBlending, depthWrite: false, transparent: true }),
  };
  const cache = new Map();
  const remember = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  return Object.assign(set, {
    /** Coloured, slightly glowing liquid. */
    liquid: (hue) => remember(`liquid${hue}`, () => new MeshPhysicalMaterial({
      color: new Color().setHSL(hue / 360, 0.9, 0.34), emissive: new Color().setHSL(hue / 360, 1, 0.36), emissiveIntensity: 0.5, roughness: 0.12, clearcoat: 1,
      transparent: true, opacity: 0.86, depthWrite: false, envMapIntensity: 0.8,
    })),
    surface: (hue) => remember(`surface${hue}`, () => new MeshPhysicalMaterial({
      color: new Color().setHSL(hue / 360, 0.9, 0.46), emissive: new Color().setHSL(hue / 360, 1, 0.45), emissiveIntensity: 0.5, roughness: 0.08, clearcoat: 1, side: DoubleSide, envMapIntensity: 0.6,
    })),
    marble: (hue, status) => status === "candidate" ? set.glass : remember(`marble${hue}${status}`, () => new MeshPhysicalMaterial({
      color: new Color().setHSL(hue / 360, 0.75, status === "confirmed" ? 0.72 : 0.5), emissive: new Color().setHSL(hue / 360, 0.95, 0.55),
      emissiveIntensity: status === "confirmed" ? 0.85 : 0.2, roughness: 0.12, clearcoat: 1, envMapIntensity: 1,
    })),
    glow: (color, opacity) => remember(`glow${color}${opacity}`, () => new SpriteMaterial({ map: glow, color, opacity, blending: AdditiveBlending, depthWrite: false, transparent: true })),
    pool: (color, opacity) => remember(`pool${color}${opacity}`, () => new MeshBasicMaterial({ map: glow, color, opacity, blending: AdditiveBlending, depthWrite: false, transparent: true })),
    glowMap: glow,
  });
}
