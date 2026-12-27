// Surfaces of the workshop: every texture is a local file painted by scripts/make_workshop_textures.py.
import {
  AdditiveBlending, CanvasTexture, Color, DoubleSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  RepeatWrapping, SpriteMaterial, SRGBColorSpace, TextureLoader, Vector2, MultiplyBlending,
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
  const names = ["walnut", "brass", "paper", "iron", "cork", "walnut-normal", "brass-normal", "paper-normal", "walnut-rough", "brass-rough", "iron-normal", "cork-normal", "smudge"];
  const loaded = await Promise.all(names.map((name, index) => load(name, index < 5)));
  return Object.fromEntries(names.map((name, index) => [name, loaded[index]]));
}

/* Glass that bends what stands behind it, with a little dispersion, fingerprints in its roughness and light gathering at the rim.
   simplify() swaps the bending for a plain see-through film on machines that need the time back. */
function glass(tint, smudge, { rim = 0.6, hot = 0 } = {}) {
  const material = new MeshPhysicalMaterial({
    color: tint, roughness: 0.15, roughnessMap: smudge, metalness: 0, transmission: 1, thickness: 16, ior: 1.47, dispersion: 1.4, attenuationColor: "#cfe3c4", attenuationDistance: 220,
    specularIntensity: 1, envMapIntensity: 2.5, depthWrite: false, emissive: tint, emissiveIntensity: hot * 0.10,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      float edge = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.6);
      outgoingLight += diffuse * edge * ${(0.5 + hot).toFixed(2)};
      #ifndef USE_TRANSMISSION
        outgoingLight -= totalDiffuse;   // clear glass has no colour of its own, only reflections and its rim
        float shine = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        diffuseColor.a = clamp(0.03 + edge * ${rim.toFixed(2)} + smoothstep(0.6, 2.0, shine) * 0.6, 0.0, 1.0);
      #endif
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `glass-${rim}-${hot}`;
  return material;
}

/* Liquid lit from the left glows on the far side, the way a full bottle focuses a lamp. */
function gathered(material, power) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      float lens = smoothstep(-0.25, 1.0, normal.x * 0.85 - normal.y * 0.35);
      float round_ = pow(clamp(normal.z, 0.0, 1.0), 0.8);
      diffuseColor.rgb *= 0.25 + 0.75 * round_;
      totalEmissiveRadiance *= (0.16 + 0.30 * round_) + ${power.toFixed(2)} * lens * lens;`);
  };
  material.customProgramCacheKey = () => `liquid-${power}`;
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

/* The bright net that glass and liquid throw on the wall behind them. */
const causticTexture = () => canvas(256, (g, s) => {
  const picture = g.createImageData(s, s);
  for (let y = 0; y < s; y += 1) for (let x = 0; x < s; x += 1) {
    const u = x / s * 2 - 1, v = y / s * 2 - 1, r = Math.hypot(u, v * 0.92);
    const a = Math.sin(u * 12 + Math.sin(v * 5 + 1.3) * 1.6) , b = Math.sin(v * 13 + Math.sin(u * 6) * 1.9 + 0.6), c = Math.sin((u + v) * 10 + Math.sin(u * 4 - v * 3) * 2);
    const net = Math.pow(1 - Math.min(1, Math.abs(a + b + c) / 3), 2.2), fade = Math.max(0, 1 - r) ** 1.7, streak = Math.exp(-((u + v * 0.18) ** 2) / 0.012) * Math.max(0, 1 - Math.abs(v)) ** 1.2;
    const value = Math.min(1, fade * (0.45 + net * 0.75) + streak * 0.5);
    picture.data.set([255 * value, 255 * value, 255 * value, 255], (y * s + x) * 4);
  }
  g.putImageData(picture, 0, 0);
});

const smokeTexture = () => canvas(128, (g, s) => {
  for (let i = 0; i < 26; i += 1) {
    const a = i * 2.4, r = Math.sqrt(i / 26) * s * 0.26, x = s / 2 + Math.cos(a) * r, y = s / 2 + Math.sin(a) * r, puff = g.createRadialGradient(x, y, 0, x, y, s * 0.2);
    puff.addColorStop(0, "rgba(255,255,255,.075)"); puff.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = puff; g.fillRect(0, 0, s, s);
  }
});

const wingTexture = () => canvas(64, (g, s) => {
  g.fillStyle = "#d9c7a2"; g.beginPath(); g.moveTo(2, s * 0.62); g.bezierCurveTo(10, 4, s - 8, -4, s - 3, 16); g.bezierCurveTo(s, 34, s * 0.7, s * 0.6, s * 0.66, s * 0.62); g.bezierCurveTo(s * 0.7, s * 0.9, 18, s, 2, s * 0.62); g.fill();
  g.strokeStyle = "rgba(90,62,34,.65)"; g.lineWidth = 2;
  for (let i = 0; i < 6; i += 1) { g.beginPath(); g.moveTo(3, s * 0.62); g.lineTo(s * (0.55 + 0.4 * Math.cos(i * 0.32)), s * (0.12 + i * 0.13)); g.stroke(); }
  g.fillStyle = "rgba(92,54,26,.8)"; g.beginPath(); g.arc(s * 0.62, s * 0.3, 5, 0, 7); g.fill();
});

export function createMaterials(t) {
  // Old surfaces: sharp corners are rubbed bare and flat tops hold dust. models.js writes that into the vertices.
  const wood = (color, { varnish = 0, ...extra } = {}) => new MeshPhysicalMaterial({
    map: t.walnut, normalMap: t["walnut-normal"], roughnessMap: t["walnut-rough"], normalScale: new Vector2(0.7, 0.7), vertexColors: true,
    color, roughness: 1, metalness: 0, envMapIntensity: 0.55, clearcoat: varnish, clearcoatRoughness: 0.28, clearcoatRoughnessMap: t.smudge, ...extra,
  });
  const metal = (color, extra) => new MeshPhysicalMaterial({
    map: t.brass, normalMap: t["brass-normal"], roughnessMap: t["brass-rough"], normalScale: new Vector2(0.6, 0.6), vertexColors: true,
    color, roughness: 1, metalness: 1, envMapIntensity: 1.15, anisotropy: 0.55, ...extra,
  });
  const forged = (color, extra) => new MeshStandardMaterial({ map: t.iron, normalMap: t["iron-normal"], normalScale: new Vector2(0.8, 0.8), vertexColors: true, color, roughness: 0.46, metalness: 0.85, envMapIntensity: 1.1, ...extra });
  const enamel = (color, extra) => new MeshPhysicalMaterial({
    color, roughness: 0.38, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.3, clearcoatRoughnessMap: t.smudge, normalMap: t["brass-normal"], normalScale: new Vector2(0.35, 0.35),
    envMapIntensity: 0.7, ...extra,
  });
  const paper = (color, extra) => new MeshPhysicalMaterial({
    map: t.paper, normalMap: t["paper-normal"], normalScale: new Vector2(0.8, 0.8), color, roughness: 0.95, metalness: 0, sheen: 0.25, sheenRoughness: 0.8, sheenColor: new Color("#ffe9c4"), envMapIntensity: 0.4, side: DoubleSide, ...extra,
  });
  const glow = glowTexture(), caustic = causticTexture();
  const still = { normalScale: new Vector2(0.4, 0.4) };
  const set = {
    frame: wood("#a89f8e", { varnish: 0.55 }), shelf: wood("#cfc3ad", { varnish: 0.6 }), board: wood("#38352f", still), back: wood("#3b3831", still), bench: wood("#c8bda8", { varnish: 0.8 }), rack: wood("#b5ab98", { varnish: 0.5 }), slat: wood("#2f2c26", { ...still, varnish: 0.25 }),
    brass: metal("#fff0cc"), trim: new MeshStandardMaterial({ color: "#c08a3a", roughness: 0.38, metalness: 0.9 }), plate: metal("#fffaf0", { metalness: 0.3, envMapIntensity: 0.8 }), copper: metal("#ffb694"), iron: forged("#8a888c"),
    keyBrass: metal("#fff8e8", { metalness: 0.3, envMapIntensity: 0.8 }), keyDark: enamel("#22150d"), keyGreen: enamel("#143717"), keyRed: enamel("#64200f"), keyAmber: enamel("#ffc95e", { emissive: "#ffa01c", emissiveIntensity: 0.25 }),
    paper: paper("#fffaf0"), tag: paper("#fff6e2"), tagHot: paper("#ffc56a", { emissive: "#ff9a20", emissiveIntensity: 0.22 }),
    cork: new MeshStandardMaterial({ map: t.cork, normalMap: t["cork-normal"], normalScale: new Vector2(0.9, 0.9), color: "#f0d9bb", roughness: 0.95 }),
    leather: new MeshPhysicalMaterial({ color: "#4a1d16", normalMap: t["cork-normal"], normalScale: new Vector2(0.35, 0.35), roughness: 0.55, clearcoat: 0.2 }), leatherBlue: new MeshPhysicalMaterial({ color: "#1c2c36", normalMap: t["cork-normal"], normalScale: new Vector2(0.35, 0.35), roughness: 0.55, clearcoat: 0.2 }),
    bottle: new MeshPhysicalMaterial({ color: "#1d3d2b", roughness: 0.3, roughnessMap: t.smudge, clearcoat: 1, envMapIntensity: 1.4, emissive: "#0d3320", emissiveIntensity: 0.25 }), wax: gathered(new MeshPhysicalMaterial({ color: "#f1dfb6", roughness: 0.5, clearcoat: 0.3, emissive: "#d98235", emissiveIntensity: 0.55 }), 0.5),
    ink: new MeshStandardMaterial({ color: "#1a0f08", roughness: 0.5 }), needle: new MeshStandardMaterial({ color: "#8f2413", roughness: 0.4 }),
    dial: new MeshPhysicalMaterial({ map: dialTexture(false), roughness: 0.5, envMapIntensity: 0.6, clearcoat: 1, clearcoatRoughness: 0.3, clearcoatRoughnessMap: t.smudge }), dialPush: new MeshPhysicalMaterial({ map: dialTexture(true), roughness: 0.5, envMapIntensity: 0.6, clearcoat: 1, clearcoatRoughness: 0.3, clearcoatRoughnessMap: t.smudge }),
    glass: glass("#fbfaf0", t.smudge), glassHot: glass("#ffd48c", t.smudge, { rim: 0.85, hot: 0.55 }),
    // drawn with the solid things, so glass in front bends these shadows and pools of light too
    recess: new MeshBasicMaterial({ map: recessTexture(), blending: MultiplyBlending, premultipliedAlpha: true, depthWrite: false }),
    flame: new SpriteMaterial({ map: flameTexture(), color: new Color(3.4, 2.9, 2.2), blending: AdditiveBlending, depthWrite: false, transparent: true }),
    smoke: smokeTexture(), wing: new MeshStandardMaterial({ map: wingTexture(), side: DoubleSide, transparent: true, alphaTest: 0.4, roughness: 0.9, emissive: "#7a5526", emissiveIntensity: 0.25 }),
  };
  const cache = new Map();
  const remember = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  return Object.assign(set, {
    /** Coloured liquid that glows where the light gathers. */
    liquid: (hue) => remember(`liquid${hue}`, () => gathered(new MeshPhysicalMaterial({
      color: new Color().setHSL(hue / 360, 0.92, 0.17), emissive: new Color().setHSL(hue / 360, 1, 0.42), emissiveIntensity: 0.4, roughness: 0.08, clearcoat: 1, envMapIntensity: 0.9,
    }), 2.1)),
    surface: (hue) => remember(`surface${hue}`, () => new MeshPhysicalMaterial({
      color: new Color().setHSL(hue / 360, 0.92, 0.36), emissive: new Color().setHSL(hue / 360, 1, 0.48), emissiveIntensity: 0.3, roughness: 0.06, clearcoat: 1, side: DoubleSide, envMapIntensity: 0.9,
    })),
    marble: (hue, status) => remember(`marble${hue}${status}`, () => status === "candidate"
      ? new MeshPhysicalMaterial({ color: new Color().setHSL(hue / 360, 0.3, 0.16), roughness: 0.1, clearcoat: 1, envMapIntensity: 1.4 })
      : gathered(new MeshPhysicalMaterial({
        color: new Color().setHSL(hue / 360, 0.75, status === "confirmed" ? 0.72 : 0.5), emissive: new Color().setHSL(hue / 360, 0.95, 0.55),
        emissiveIntensity: status === "confirmed" ? 0.7 : 0.25, roughness: 0.08, clearcoat: 1, envMapIntensity: 1.3,
      }), 0.9)),
    glow: (color, opacity) => remember(`glow${color}${opacity}`, () => new SpriteMaterial({ map: glow, color, opacity, blending: AdditiveBlending, depthWrite: false, transparent: true })),
    pool: (color, opacity) => remember(`pool${color}${opacity}`, () => new MeshBasicMaterial({ map: glow, color, opacity, blending: AdditiveBlending, depthWrite: false })),
    caustic: (hue, opacity) => remember(`caustic${hue}${opacity}`, () => new MeshBasicMaterial({ map: caustic, color: new Color().setHSL(hue / 360, 0.9, 0.5), opacity, blending: AdditiveBlending, depthWrite: false })),
    glowMap: glow,
    /** Give back the time that bending light through glass takes. */
    simplify() { for (const g of [set.glass, set.glassHot]) { g.transmission = 0; g.transparent = true; g.needsUpdate = true; } },
  });
}
