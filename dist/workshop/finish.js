// The camera: everything that happens to light between the room and the screen.
//
//   room (HDR, antialiased) -> contact shadows from depth -> bloom -> moonlight and lamplight hanging in the air
//   -> distance softening -> filmic grade
//
// All passes run on this machine's graphics chip and read nothing but the picture the room just drew.
import {
  DepthTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, UnsignedIntType,
  Vector2, Vector3, WebGLRenderTarget,
} from "/vendor/three-0.188.0.min.js";

const LEVELS = 5;
const VERTEX = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const DEPTH = `
  uniform sampler2D depthMap; uniform mat4 unproject;
  vec3 place(vec2 uv){ vec4 p = unproject * vec4(vec3(uv, texture2D(depthMap, uv).r) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  float hash(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

/* Darkness where surfaces meet: a spiral of depth samples around each point. */
const CONTACT = `
  varying vec2 vUv; ${DEPTH}
  uniform vec2 texel; uniform float reach;
  void main(){
    vec3 p = place(vUv);
    vec3 dx1 = place(vUv + vec2(texel.x, 0.0)) - p, dx2 = p - place(vUv - vec2(texel.x, 0.0));
    vec3 dy1 = place(vUv + vec2(0.0, texel.y)) - p, dy2 = p - place(vUv - vec2(0.0, texel.y));
    vec3 n = normalize(cross(abs(dx1.z) < abs(dx2.z) ? dx1 : dx2, abs(dy1.z) < abs(dy2.z) ? dy1 : dy2));
    float spin = hash(gl_FragCoord.xy) * 6.2831, dark = 0.0;
    for (int i = 0; i < 14; i++) {
      float f = (float(i) + 0.5) / 14.0, a = spin + float(i) * 2.39996;
      vec3 v = place(vUv + vec2(cos(a), sin(a)) * texel * reach * f) - p;
      float d2 = dot(v, v);
      dark += max(0.0, dot(v, n) - 1.2) / (d2 + 90.0) * 26.0 * smoothstep(110.0, 20.0, sqrt(d2));
    }
    gl_FragColor = vec4(clamp(1.0 - dark / 14.0 * 1.9, 0.0, 1.0), p.z / 4000.0, 0.0, 1.0);
  }`;

const SOFTEN = `
  varying vec2 vUv; uniform sampler2D source; uniform vec2 step_;
  void main(){
    vec4 c = texture2D(source, vUv); float sum = c.r, w = 1.0;
    for (int i = -4; i <= 4; i++) { if (i == 0) continue;
      vec4 s = texture2D(source, vUv + step_ * float(i));
      float k = exp(-float(i * i) / 9.0) * exp(-abs(s.g - c.g) * 900.0);
      sum += s.r * k; w += k; }
    gl_FragColor = vec4(sum / w, c.g, 0.0, 1.0);
  }`;

const DOWN = `
  varying vec2 vUv; uniform sampler2D source; uniform vec2 texel; uniform float first;
  vec3 tap(vec2 o){ vec3 c = min(texture2D(source, vUv + o * texel).rgb, vec3(24.0)); return first > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b))) : c; }
  void main(){
    vec3 c = tap(vec2(0.0)) * 0.125 + (tap(vec2(-1.0,-1.0)) + tap(vec2(1.0,-1.0)) + tap(vec2(-1.0,1.0)) + tap(vec2(1.0,1.0))) * 0.125
      + (tap(vec2(-2.0,0.0)) + tap(vec2(2.0,0.0)) + tap(vec2(0.0,-2.0)) + tap(vec2(0.0,2.0))) * 0.0625
      + (tap(vec2(-2.0,-2.0)) + tap(vec2(2.0,-2.0)) + tap(vec2(-2.0,2.0)) + tap(vec2(2.0,2.0))) * 0.03125;
    gl_FragColor = vec4(first > 0.5 ? c / max(1.0 - max(c.r, max(c.g, c.b)), 0.04) : c, 1.0);
  }`;

const UP = `
  varying vec2 vUv; uniform sampler2D source, wider; uniform vec2 texel; uniform float spread;
  void main(){
    vec3 w = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) w += texture2D(wider, vUv + vec2(float(x), float(y)) * texel).rgb * (2.0 - abs(float(x))) * (2.0 - abs(float(y))) / 16.0;
    gl_FragColor = vec4(mix(texture2D(source, vUv).rgb, w, spread), 1.0);
  }`;

/* Air. The moon is marched through the window picture, so its shafts have the real gaps of the glazing bars and branches.
   Each lamp's glow is the exact integral of 1/distance^2 along the line of sight. */
const AIR = `
  varying vec2 vUv; ${DEPTH}
  uniform mat4 toWorld, moonMatrix; uniform vec3 eye, moonColor; uniform sampler2D gobo; uniform float time, haze;
  uniform vec3 lampAt[4]; uniform vec3 lampColor[4];
  float puff(vec3 p){ return 0.62 + 0.22 * sin(p.x * 0.011 + time * 0.17 + sin(p.y * 0.013 - time * 0.11) * 1.7) + 0.16 * sin(p.y * 0.021 + p.z * 0.017 - time * 0.13); }
  void main(){
    vec3 far = (toWorld * vec4(place(vUv), 1.0)).xyz, ray = far - eye; float reach = length(ray); ray /= reach;
    float start = max(0.0, (eye.z - 520.0) / max(0.001, -ray.z)), jitter = hash(gl_FragCoord.xy), stride = (reach - start) / 26.0;
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 26; i++) {
      vec3 p = eye + ray * (start + (float(i) + jitter) * stride);
      vec4 m = moonMatrix * vec4(p, 1.0); vec2 uv = m.xy / m.w;
      if (m.w > 0.0 && uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) sum += moonColor * texture2D(gobo, uv).rgb * puff(p) * stride;
    }
    sum *= haze;
    for (int i = 0; i < 4; i++) {
      vec3 q = eye - lampAt[i]; float b = dot(ray, q), h = sqrt(max(dot(q, q) - b * b, 0.0) + 500.0);
      sum += lampColor[i] * (atan((reach + b) / h) - atan(b / h)) / h;
    }
    gl_FragColor = vec4(sum, 1.0);
  }`;

const DEVELOP = `
  varying vec2 vUv; ${DEPTH}
  uniform sampler2D picture, contact, bloom, blurred, air; uniform float time, contactOn, exposure, night; uniform vec2 halfTexel;
  vec3 neutral(vec3 c){ // Khronos PBR Neutral: keeps the colours of paper and brass true
    float x = min(c.r, min(c.g, c.b)), offset = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= offset;
    float peak = max(c.r, max(c.g, c.b)); if (peak < 0.76) return c;
    float d = 0.24, next = 1.0 - d * d / (peak + d - 0.76); c *= next / peak;
    return mix(c, vec3(next), 1.0 - 1.0 / (0.15 * (peak - next) + 1.0));
  }
  void main(){
    float z = -place(vUv).z;
    vec3 c = texture2D(picture, vUv).rgb;
    c = mix(c, texture2D(blurred, vUv).rgb, smoothstep(1590.0, 1760.0, z) * 0.35);
    float ao = mix(1.0, texture2D(contact, vUv).r, contactOn);
    c *= mix(mix(vec3(0.05, 0.03, 0.03), vec3(1.0), ao), vec3(1.0), smoothstep(0.9, 2.2, max(c.r, max(c.g, c.b))));
    vec3 a = texture2D(air, vUv).rgb * 0.4;
    a += (texture2D(air, vUv + halfTexel * vec2(1.5, 0.5)).rgb + texture2D(air, vUv + halfTexel * vec2(-1.5, -0.5)).rgb + texture2D(air, vUv + halfTexel * vec2(-0.5, 1.5)).rgb + texture2D(air, vUv + halfTexel * vec2(0.5, -1.5)).rgb) * 0.15;
    c = mix(c, texture2D(bloom, vUv).rgb, 0.05) + a;
    c *= exposure;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c * mix(vec3(0.90, 0.97, 1.14), vec3(1.0), smoothstep(0.0, 0.16, l)), c, 0.35);   // cool shadows, warm lights
    c = neutral(c);
    vec2 q = (vUv - 0.5) * vec2(1.05, 1.1); c *= 1.0 - dot(q, q) * 0.62 * night;
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    c += (hash(gl_FragCoord.xy + fract(time) * 61.0) - 0.5) * 0.014;
    gl_FragColor = vec4(c, 1.0);
  }`;

export function createFinish(renderer) {
  const scene = new Scene(), lens = new OrthographicCamera(-1, 1, 1, -1, 0, 1), screen = new Mesh(new PlaneGeometry(2, 2));
  screen.frustumCulled = false; scene.add(screen);
  const pass = (fragmentShader, uniforms) => new ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false });
  const target = (w, h, extra) => new WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, ...extra });
  const eyeInverse = new Matrix4();
  const contact = pass(CONTACT, { depthMap: null, unproject: eyeInverse, texel: new Vector2(), reach: 40 });
  const soften = pass(SOFTEN, { source: null, step_: new Vector2() }), down = pass(DOWN, { source: null, texel: new Vector2(), first: 0 }), up = pass(UP, { source: null, wider: null, texel: new Vector2(), spread: 0.62 });
  const air = pass(AIR, {
    depthMap: null, unproject: eyeInverse, toWorld: new Matrix4(), moonMatrix: new Matrix4(), eye: new Vector3(), moonColor: new Vector3(), gobo: null, time: 0, haze: 1,
    lampAt: [0, 1, 2, 3].map(() => new Vector3()), lampColor: [0, 1, 2, 3].map(() => new Vector3()),
  });
  const develop = pass(DEVELOP, { depthMap: null, unproject: eyeInverse, picture: null, contact: null, bloom: null, blurred: null, air: null, time: 0, contactOn: 1, exposure: 1, night: 1, halfTexel: new Vector2() });
  let room = null, dark = [], chain = [], rise = [], mist = null, width = 0, height = 0, samples = 4;

  const drop = () => { if (room) { room.depthTexture.dispose(); room.dispose(); } for (const t of [...dark, ...chain, ...rise, mist]) t?.dispose(); };
  const draw = (material, to) => { screen.material = material; renderer.setRenderTarget(to); renderer.render(scene, lens); };

  return {
    air: air.uniforms, develop: develop.uniforms,
    resize(w, h, smooth) {
      if (w === width && h === height && smooth === samples && room) return;
      drop();
      width = w; height = h; samples = smooth;
      room = target(w, h, { depthBuffer: true, samples: smooth, depthTexture: new DepthTexture(w, h, UnsignedIntType) });
      dark = [target(w / 2, h / 2), target(w / 2, h / 2)];
      chain = Array.from({ length: LEVELS }, (_, i) => target(w / 2 ** (i + 1), h / 2 ** (i + 1)));
      rise = chain.slice(0, -1).map((t) => target(t.width, t.height));
      mist = target(w / 2, h / 2);
    },
    render(world, camera, { rich = true, time = 0 } = {}) {
      renderer.setRenderTarget(room);
      renderer.render(world, camera);
      eyeInverse.copy(camera.projectionMatrixInverse);
      contact.uniforms.depthMap.value = air.uniforms.depthMap.value = develop.uniforms.depthMap.value = room.depthTexture;
      if (rich) {
        contact.uniforms.texel.value.set(1 / dark[0].width, 1 / dark[0].height);
        contact.uniforms.reach.value = 34 * dark[0].height / camera.userData.tall + 6;
        draw(contact, dark[0]);
        soften.uniforms.source.value = dark[0].texture; soften.uniforms.step_.value.set(1 / dark[0].width, 0); draw(soften, dark[1]);
        soften.uniforms.source.value = dark[1].texture; soften.uniforms.step_.value.set(0, 1 / dark[0].height); draw(soften, dark[0]);
      }
      chain.forEach((to, i) => { const from = i ? chain[i - 1] : room; down.uniforms.source.value = from.texture; down.uniforms.texel.value.set(1 / from.width, 1 / from.height); down.uniforms.first.value = i ? 0 : 1; draw(down, to); });
      for (let i = LEVELS - 2; i >= 0; i -= 1) { const wide = i === LEVELS - 2 ? chain[i + 1] : rise[i + 1]; up.uniforms.source.value = chain[i].texture; up.uniforms.wider.value = wide.texture; up.uniforms.texel.value.set(1 / wide.width, 1 / wide.height); draw(up, rise[i]); }
      air.uniforms.toWorld.value.copy(camera.matrixWorld); air.uniforms.eye.value.copy(camera.position); air.uniforms.time.value = time;
      draw(air, mist);
      develop.uniforms.picture.value = room.texture; develop.uniforms.contact.value = dark[0].texture; develop.uniforms.contactOn.value = rich ? 1 : 0;
      develop.uniforms.bloom.value = rise[0].texture; develop.uniforms.blurred.value = chain[0].texture; develop.uniforms.air.value = mist.texture; develop.uniforms.time.value = time;
      develop.uniforms.halfTexel.value.set(1 / mist.width, 1 / mist.height);
      draw(develop, null);
    },
    dispose() { drop(); for (const material of [contact, soften, down, up, air, develop]) material.dispose(); screen.geometry.dispose(); },
  };
}
