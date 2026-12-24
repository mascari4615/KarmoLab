// WM avatars for the web: Yon, Ring, Alisa. Depends on three only.
//
//   import { loadAvatar } from './avatar.js';
//   const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true });   // stencil is required, the eyes are layered with it
//   const yon = await loadAvatar('yon.glb');
//   scene.add(yon.group);                       // metres, feet on y = 0, facing +z, heights relative to each other as in the game
//   yon.play('Victory', { once: true });        // back to Idle by itself
//   yon.express('joy', { hold: 1.6 });          // back to the resting face by itself
//   yon.lookAt(0.4, 0.1);                       // -1..1, eyes first, then the head
//   yon.update(dt);                             // every frame, seconds
//
// Shading is a port of the game's own shaders: Core/Shaders/WMToonLight.hlsl, Art/ToonSurface/ToonSurface.shader and
// Domain/Doll/_Common/Face/AvatarFacePart.shader. Every shading number travels inside the GLB, read from the game's materials.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const MathUtils = THREE.MathUtils, Vector2 = THREE.Vector2, Vector3 = THREE.Vector3, Vector4 = THREE.Vector4, Quaternion = THREE.Quaternion, Matrix4 = THREE.Matrix4; // not destructured: that would keep all of three in the bundle

// ---- light -------------------------------------------------------------------------------------------------------------------------
// 1 means "the painted colour as it is". grade is the game's colour grading of the village (0 = off, 1 = as in the game).
// village and villageWarm are fitted to two captures of the running game (plaza at 14:54, houses at 14:02): mean error 3 to 4 of 255 levels.
export const LIGHTS = {
  village: { direction: [-0.45, 0.62, 0.72], color: [0.82, 0.775, 0.82], sky: [0.84, 0.81, 0.92], ground: [0.84, 0.75, 0.78], grade: 1 },
  villageWarm: { direction: [-0.45, 0.62, 0.72], color: [0.81, 0.63, 0.61], sky: [0.8, 0.66, 0.74], ground: [0.8, 0.6, 0.58], grade: 1 },
  paper: { direction: [-0.45, 0.62, 0.72], color: [0.97, 0.94, 0.95], sky: [0.98, 0.98, 1.06], ground: [0.95, 0.89, 0.88], grade: 0.6 },
  evening: { direction: [-0.8, 0.3, 0.5], color: [0.98, 0.7, 0.55], sky: [0.55, 0.5, 0.85], ground: [0.7, 0.45, 0.5], grade: 0.8 },
  lamp: { direction: [0.55, 0.35, 0.75], color: [0.98, 0.76, 0.56], sky: [0.5, 0.42, 0.6], ground: [0.75, 0.5, 0.4], grade: 0.6 },
  night: { direction: [-0.4, 0.7, 0.55], color: [0.36, 0.42, 0.68], sky: [0.34, 0.38, 0.66], ground: [0.3, 0.28, 0.46], grade: 0.6 },
};

/** One light may be shared by several avatars. set() takes a preset name or values; mix() blends two of them, for a time of day. */
export class AvatarLight {
  constructor(from = 'village') { this.uniforms = { uLightDir: { value: new Vector3() }, uLightColor: { value: new Vector3() }, uSky: { value: new Vector3() }, uGround: { value: new Vector3() }, uGrade: { value: 1 } }; this.set(LIGHTS.village).set(from); }
  set(from) { return this.mix(from, from, 0); }
  mix(a, b, t) {
    const u = this.uniforms, get = (x) => (typeof x === 'string' ? LIGHTS[x] : x); a = get(a); b = get(b); if (!a || !b) throw new Error('avatar.js: unknown light');
    for (const [k, n] of [['direction', 'uLightDir'], ['color', 'uLightColor'], ['sky', 'uSky'], ['ground', 'uGround']]) if (a[k] && b[k]) u[n].value.set(...a[k].map((v, i) => v + (b[k][i] - v) * t));
    u.uLightDir.value.normalize(); if (a.grade !== undefined && b.grade !== undefined) u.uGrade.value = a.grade + (b.grade - a.grade) * t; return this;
  }
}
export const createLight = (from) => new AvatarLight(from);

// ---- shaders -----------------------------------------------------------------------------------------------------------------------
const COMMON = /* glsl */ `
#define FAMILIES 3
uniform vec3 uLightDir, uLightColor, uSky, uGround;
uniform float uGrade;
uniform vec4 uTone; // extent, softness, key share, ambient share
uniform vec3 uShade[FAMILIES];
uniform float uRich[FAMILIES];
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
// The village's post processing (Domain/Homestead/Stage/VillageScreenGrade.cs) with URP's own maths:
// contrast 7 in LogC, shadow tint (0.91, 0.99, 1.13) and highlight tint (1.07, 1.03, 0.93) after gamma to linear, saturation 4.
vec3 grade(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  vec3 g = 0.0735 * log2(5.555556 * c + 0.047996) + 0.386036;
  g = max(vec3(0.0), (exp2(((g - 0.4135884) * 1.07 + 0.4135884 - 0.386036) / 0.0735) - 0.047996) / 5.555556);
  const vec3 Y = vec3(0.2126729, 0.7151522, 0.072175);
  float y = dot(g, Y), s = 1.0 - smoothstep(0.0, 0.3, y), h = smoothstep(0.55, 1.0, y);
  g *= (1.0 - s - h) + s * vec3(0.8073, 0.9774, 1.3085) + h * vec3(1.1605, 1.0672, 0.8481);
  y = dot(g, Y);
  return mix(c, clamp(y + 1.04 * (g - y), 0.0, 1.0), uGrade);
}
vec3 toon(vec3 base, vec3 n, int f, out float lit) {
  float facing = dot(n, uLightDir) * 0.5 + 0.5;
  float edge = mix(0.3, 0.7, uTone.x);
  lit = smoothstep(edge - uTone.y, edge + uTone.y, facing);
  vec3 shade = base * uShade[f];
  float luma = dot(shade, vec3(0.299, 0.587, 0.114));
  shade = max(vec3(0.0), mix(vec3(luma), shade, 1.0 + uRich[f]));
  return mix(shade, base, lit) * (uLightColor * uTone.z + mix(uGround, uSky, n.y * 0.5 + 0.5) * uTone.w);
}
`;

const BODY_VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
varying vec3 vN, vV; varying float vViewY;
#include <fog_pars_vertex>
#ifdef TEXTURED
varying vec2 vUv2;
#else
varying vec4 vTint;
#endif
void main() {
  #include <beginnormal_vertex>
  #include <begin_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 w = modelMatrix * vec4(transformed, 1.0);
  vN = normalize(mat3(modelMatrix) * objectNormal);
  vV = cameraPosition - w.xyz;
  vViewY = (mat3(viewMatrix) * vN).y;
  #ifdef TEXTURED
  vUv2 = uv;
  #else
  vTint = color;
  #endif
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const BASE = /* glsl */ `
#ifdef TEXTURED
varying vec2 vUv2; uniform sampler2D map;
vec3 baseColor() { return texture2D(map, vUv2).rgb; }
int family() { return 0; }
#else
varying vec4 vTint;
vec3 baseColor() { return toLinear(vTint.rgb); }
int family() { return int(vTint.a * 255.0 + 0.5); }
#endif
`;

const BODY_FRAG = COMMON + BASE + /* glsl */ `
uniform vec2 uRim[FAMILIES]; // strength, power
uniform vec3 uBand[FAMILIES]; // strength, height, width
#include <fog_pars_fragment>
varying vec3 vN, vV; varying float vViewY;
void main() {
  int f = family(); float lit; vec3 n = normalize(vN), base = baseColor(), c = toon(base, n, f, lit);
  float rim = pow(1.0 - clamp(dot(n, normalize(vV)), 0.0, 1.0), uRim[f].y) * uRim[f].x;
  c += rim * lit * uLightColor * uTone.z;
  float band = 1.0 - smoothstep(0.0, uBand[f].z, abs(vViewY - uBand[f].y));
  c += band * uBand[f].x * lit * mix(base, vec3(1.0), 0.6) * uLightColor * uTone.z;
  gl_FragColor = vec4(grade(c), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// Inverted hull pushed out in screen space. The width is at least one device pixel, so the line never breaks up.
const LINE_VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
attribute vec4 _outline; // smooth normal, thickness (0 in creases)
uniform vec2 uTarget; uniform vec4 uLine; // pixels at 1080, minimum width, far, push back
uniform float uLineScale; varying vec3 vP;
#include <fog_pars_vertex>
#ifdef TEXTURED
varying vec2 vUv2;
#else
varying vec4 vTint;
#endif
void main() {
  vec3 objectNormal = _outline.xyz;
  #include <begin_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 w = modelMatrix * vec4(transformed, 1.0);
  vec3 n = normalize(mat3(modelMatrix) * objectNormal);
  w.xyz -= normalize(cameraPosition - w.xyz) * uLine.w;
  vec4 mvPosition = viewMatrix * w, p = projectionMatrix * mvPosition;
  vP = mvPosition.xyz;
  vec2 d = normalize((mat3(projectionMatrix) * mat3(viewMatrix) * n).xy + 1e-5);
  float px = uLine.x * uLineScale * (uTarget.y / 1080.0) * min(1.0, uLine.z / max(p.w, 1e-3));
  float width = max(uLine.y * uLineScale, max(px, 1.0) * 2.0 / uTarget.y) * clamp(_outline.w, 0.0, 1.0);
  p.xy += d * vec2(uTarget.y / uTarget.x, 1.0) * width * p.w;
  #ifdef TEXTURED
  vUv2 = uv;
  #else
  vTint = color;
  #endif
  gl_Position = p;
  #include <fog_vertex>
}`;

const LINE_FRAG = COMMON + BASE + /* glsl */ `
uniform vec3 uLineTint[FAMILIES]; varying vec3 vP;
#include <fog_pars_fragment>
void main() {
  // Small triangles that face the viewer can be turned over when their corners are pushed apart; they would show up as dots on the surface.
  if (dot(cross(dFdx(vP), dFdy(vP)), vP) > 0.0) discard;
  vec3 l = min((uLightColor * uTone.z + uSky * uTone.w) * 1.3, 1.0); // the game leaves the line unlit; by day this is 1, at night it keeps the line from glowing
  gl_FragColor = vec4(grade(baseColor() * uLineTint[family()] * l), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// Face parts lie on the skin. They are pulled a little towards the camera in depth only, so they neither sink nor float.
const FACE_VERT = /* glsl */ `
#include <common>
#include <morphtarget_pars_vertex>
varying vec4 vTint; varying vec3 vN; uniform float uPull;
#include <fog_pars_vertex>
void main() {
  #include <begin_vertex>
  #include <morphtarget_vertex>
  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  vN = dot(normal, normal) > 0.25 ? normalize(mat3(modelMatrix) * normal) : vec3(0.0);
  vTint = color;
  gl_Position = projectionMatrix * mvPosition;
  vec4 near = projectionMatrix * vec4(mvPosition.xyz * (1.0 - uPull / max(length(mvPosition.xyz), 1e-4)), 1.0);
  gl_Position.z = near.z / near.w * gl_Position.w;
  #include <fog_vertex>
}`;

const FACE_FRAG = COMMON + /* glsl */ `
varying vec4 vTint; varying vec3 vN; uniform vec3 uCut; // line width, softness, alpha (0 = not the line layer)
uniform float uLit; uniform int uFamily;
#include <fog_pars_fragment>
void main() {
  vec4 c = vec4(toLinear(vTint.rgb), vTint.a);
  if (uCut.z > 0.0) { float d = vTint.a * 4.7 - 0.5; c.a = uCut.z * (1.0 - smoothstep(uCut.x - uCut.y, uCut.x + uCut.y, d)); }
  if (c.a < 0.004) discard;
  float lit; if (uLit > 0.5) c.rgb = toon(c.rgb, dot(vN, vN) > 0.1 ? normalize(vN) : uLightDir, uFamily, lit); // symbols have no normal and stay bright
  gl_FragColor = vec4(grade(c.rgb), c.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// Same numbers as the game's face materials (queue order, reference, masks). The two bits are moved per avatar, so that
// characters standing in front of each other cannot open each other's eyes.
const LAYER_STATE = {
  mask: { ref: 1, write: 1, op: true, hidden: true }, sclera: { ref: 1, read: 1 }, iris: { ref: 3, read: 1, write: 2, op: true },
  pupil: { ref: 1, read: 1 }, line: { ref: 3, read: 3 }, over: {},
};
const EYEBALL = ['sclera', 'iris', 'pupil', 'line'];
let nextSlot = 0;

// ---- motion numbers ------------------------------------------------------------------------------------------------------------------
// fades from the game's animator (Editor/Avatar/AvatarSetupCommon.cs), blink and expression speed from AvatarFace.cs and AvatarFaceShapeDriver.cs
const FADE_IN = { Idle: 0.15, Walk: 0.12, Run: 0.12, Cast: 0.1, Slash: 0.05, Hit: 0.03, Victory: 0.15, Defeat: 0.08 };
const FADE_OUT = { Cast: 0.15, Slash: 0.15, Hit: 0.12, Victory: 0.2, Defeat: 0.2 };
const BLINK = { every: [2.5, 5], seconds: 0.14, shut: 0.85 }, EXPRESSION_SPEED = 8;
// own numbers: gaze
const GAZE = { yaw: 46, pitch: 24, headYaw: 32, headPitch: 15, eye: 13, iris: [0.6, 0.32], share: [['Chest', 0.12], ['Neck', 0.28], ['Head', 0.6]] };

// ---- loading -----------------------------------------------------------------------------------------------------------------------
let shared;
/**
 * @param {string|ArrayBuffer} source url of yon.glb, ring.glb or alisa.glb, or the bytes. The gzipped twin (yon.glb.gz) works on every host, also where .glb is not compressed on the way.
 * @param {object} [options]
 * @param {AvatarLight|string|object} [options.light='village'] preset name, values, or one AvatarLight shared by several avatars
 * @param {number} [options.lineScale=1] outline weight, 1 = the game's
 * @param {boolean} [options.still=false] start without motion (prefers-reduced-motion)
 * @param {number} [options.renderOrder=0] body and outline; the face uses renderOrder + 1
 * @param {number} [options.anisotropy=4]
 * @param {() => number} [options.random=Math.random] pass a seeded one for repeatable captures
 * @param {number} [options.shadow=0] strength of a soft patch under the feet, about 0.35 on paper
 * @param {string} [options.shadowColor='#3a2430']
 * @param {AbortSignal} [options.signal]
 */
export async function loadAvatar(source, options = {}) {
  shared ||= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); let bytes = source;
  if (typeof source === 'string') {
    const url = source.endsWith('.gz') && typeof DecompressionStream === 'undefined' ? source.slice(0, -3) : source, answer = await fetch(url, { signal: options.signal });
    if (!answer.ok) throw new Error(`avatar.js: ${url} answered ${answer.status}`); bytes = await answer.arrayBuffer();
  }
  const head = new Uint8Array(bytes, 0, 2); if (head[0] === 0x1f && head[1] === 0x8b) bytes = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return new Avatar(await shared.parseAsync(bytes, ''), options);
}

/** lineScale that suits a figure drawn figure pixels tall on a canvas that is canvas pixels tall (both CSS pixels): as heavy as in the game at play distance, never thinner than about 1.15 px. */
export const lineWeight = (figure, canvas) => Math.max(0.0032 * figure, 1.15) * 600 / canvas;

const clamp = MathUtils.clamp, towards = (a, b, step) => (a < b ? Math.min(b, a + step) : Math.max(b, a - step));
const qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), va = new Vector3(), vb = new Vector3(), vc = new Vector3(), vd = new Vector3(), ve = new Vector3(), vf = new Vector3(), ea = new THREE.Euler();

export class Avatar {
  constructor(gltf, { light = 'village', lineScale = 1, still = false, renderOrder = 0, anisotropy = 4, random = Math.random, shadow = 0, shadowColor = '#3a2430' } = {}) {
    let root; gltf.scene.traverse(o => { if (o.userData.wm) root = o; }); if (!root) throw new Error('avatar.js: this file is not a WM avatar');
    const info = root.userData.wm; this.info = info; this.name = info.id; this.light = light instanceof AvatarLight ? light : new AvatarLight(light); this.lineScale = lineScale; this.random = random;
    this.expressions = ['neutral', ...info.expressions]; this.clips = gltf.animations.map(a => a.name);
    this.group = new THREE.Group(); this.group.name = info.id; this.group.scale.setScalar(info.scale); this.height = info.height * info.scale; this.root = root; this.group.add(root);
    this._trash = []; this._slot = nextSlot++ % 4; this._uniforms = this._makeUniforms(); this._buildBody(anisotropy, renderOrder); this._buildFace(renderOrder + 1);

    this.bones = {}; root.traverse(o => { if (o.isBone) this.bones[o.name] = o; });
    this._posed = Object.values(this.bones).map(bone => ({ bone, q: bone.quaternion.clone() }));
    // every clip exists twice, so that it can also fade into itself (a second click during Victory)
    this.mixer = new THREE.AnimationMixer(root); this._actions = {}; for (const c of gltf.animations) this._actions[c.name] = [c, new THREE.AnimationClip(c.name, c.duration, c.tracks)].map(x => this.mixer.clipAction(x).setEffectiveWeight(0));
    this._all = Object.values(this._actions).flat(); this._base = 'Idle'; this._now = null; this._action = null; this._fade = { time: 0, t: 0, from: new Map() }; this._onceLeft = Infinity;

    this._weights = info.expressions.map(() => 0); this._expression = 'neutral'; this.restExpression = 'neutral'; this._holdLeft = Infinity;
    this._blink = 0; this._blinkIn = this._nextBlink(); this._blinkT = -1; this._again = false; this._pinned = null; this.blinking = true;
    this._aim = new Vector2(); this._gaze = new Vector2(); this._headV = new Vector2(); this._eye = new Vector2(); this._dart = new Vector2(); this._dartIn = 1; this._watching = false;
    this._springs = (info.springs || []).map(s => new SpringChain(this, s)); this.shadow = null; if (shadow) this._buildShadow(shadow, shadowColor);
    this.play('Idle', { fade: 0 }); this.setStill(still); this._pose(0);
  }

  // ---- building
  _makeUniforms() {
    const { info, light } = this, k = 1 / (info.light + info.ambient), f = [0, 1, 2].map(i => info.families[Math.min(i, info.families.length - 1)]);
    return { ...light.uniforms,
      uTone: { value: new Vector4(info.extent, info.softness, info.light * k, info.ambient * k) }, uShade: { value: f.map(x => new Vector3(...x.shade)) }, uRich: { value: f.map(x => x.richness) },
      uRim: { value: f.map(x => new Vector2(x.rim, x.rimPower)) }, uBand: { value: f.map(x => new Vector3(x.band, x.bandHeight, x.bandWidth)) }, uLineTint: { value: f.map(x => new Vector3(...x.outline)) } };
  }

  _material(name, extra, options) {
    const m = new THREE.ShaderMaterial({ name: `wm ${name}`, toneMapped: false, fog: true, ...options, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this._uniforms, ...extra } }); this._trash.push(m); return m;
  }

  _buildBody(anisotropy, renderOrder) {
    const { info } = this, lift = info.face.pull; this._pull = { value: lift }; const body = this.root.getObjectByName('Body'), geo = body.geometry, map = body.material.map, vertexColors = !map, defines = map ? { TEXTURED: 1 } : {}; body.material.dispose();
    if (map) { map.anisotropy = anisotropy; map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping; this._uniforms.map = { value: map }; this._trash.push(map); }
    body.material = this._material('body', {}, { defines, vertexColors, vertexShader: BODY_VERT, fragmentShader: BODY_FRAG });
    // the outline shares every buffer and stops before the triangles whose material has no line
    const o = info.outline, target = new Vector2(1, 1), scale = { value: 1 }, hull = new THREE.BufferGeometry(); for (const k in geo.attributes) hull.setAttribute(k, geo.attributes[k]); hull.setIndex(geo.index); hull.setDrawRange(0, info.outlined);
    const line = new THREE.SkinnedMesh(hull, this._material('outline', { uTarget: { value: target }, uLine: { value: new Vector4(o.pixel, o.width, 1e6, o.offset) }, uLineScale: scale }, { defines, vertexColors, side: THREE.BackSide, vertexShader: LINE_VERT, fragmentShader: LINE_FRAG }));
    line.name = 'Outline'; line.bind(body.skeleton, body.bindMatrix); line.position.copy(body.position); line.quaternion.copy(body.quaternion); line.scale.copy(body.scale); body.parent.add(line);
    line.onBeforeRender = (renderer) => { const t = renderer.getRenderTarget(); if (t) target.set(t.width, t.height); else renderer.getDrawingBufferSize(target); scale.value = this.lineScale; const k = line.matrixWorld.getMaxScaleOnAxis(); line.material.uniforms.uLine.value.w = o.offset * k / info.scale; this._pull.value = lift * k; };
    const ball = new THREE.Sphere(new Vector3(0, info.height * 0.5, 0), info.height * 0.95); for (const m of [body, line]) { m.boundingSphere = ball; m.renderOrder = renderOrder; }
    this.body = body; this.outline = line; this._trash.push(geo, hull, body.skeleton);
  }

  _buildFace(renderOrder) {
    const { info } = this, face = this.root.getObjectByName('Face'), geo = face.geometry, shift = this._slot * 2; face.material.dispose(); geo.clearGroups();
    // One mesh, one draw group per layer. three draws equal render orders by material id, so creation order is the painter's order.
    // Opaque queue with custom blending: glows and particles of the scene come after the whole face.
    face.material = info.layers.map(([kind, start, count], i) => {
      geo.addGroup(start, count, i); const s = LAYER_STATE[kind], f = info.face;
      const m = this._material(`face ${kind}`, { uCut: { value: kind === 'line' ? new Vector3(f.lineWidth, f.lineSoft, f.lineAlpha) : new Vector3() }, uLit: { value: s.hidden ? 0 : f.lit }, uPull: this._pull, uFamily: { value: f.family } }, { vertexColors: true, vertexShader: FACE_VERT, fragmentShader: FACE_FRAG, side: s.hidden ? THREE.FrontSide : THREE.DoubleSide, colorWrite: !s.hidden, depthTest: !s.hidden, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
      if (s.ref) Object.assign(m, { stencilWrite: true, stencilRef: s.ref << shift, stencilFunc: s.read ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc, stencilFuncMask: (s.read || 3) << shift, stencilWriteMask: (s.write || 0) << shift, stencilZPass: s.op ? THREE.ReplaceStencilOp : THREE.KeepStencilOp });
      return m;
    });
    face.renderOrder = renderOrder; face.frustumCulled = false; this.face = face; this._eyeball = face.material.filter((_, i) => EYEBALL.includes(info.layers[i][0])); this._morph = face.morphTargetDictionary; this._trash.push(geo);
    let warned = false; face.onBeforeRender = (renderer) => { if (warned) return; warned = true; const t = renderer.getRenderTarget(); if (!(t ? t.stencilBuffer : renderer.getContext().getContextAttributes().stencil)) console.error('avatar.js: no stencil buffer, the eyes will be drawn wrong. Create the renderer with { stencil: true } (render targets: stencilBuffer: true).'); };
  }

  // A soft patch under the feet instead of a shadow map: it follows both feet and pales when they leave the ground.
  _buildShadow(strength, color) {
    const m = new THREE.ShaderMaterial({ name: 'wm shadow', transparent: true, depthWrite: false, toneMapped: false, uniforms: { uColor: { value: new THREE.Color(color).convertLinearToSRGB() }, uStrength: { value: strength }, uFeet: { value: [new Vector3(), new Vector3(), new Vector3()] } },
      vertexShader: 'varying vec2 vP; void main() { vP = vec2(position.x, -position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uColor, uFeet[3]; uniform float uStrength; varying vec2 vP; float spot(vec3 f, vec2 r) { vec2 d = (vP - f.xy) / r; return exp(-dot(d, d) * 2.0) * f.z; } void main() { float a = 1.0 - (1.0 - 0.75 * spot(uFeet[0], vec2(0.1, 0.13))) * (1.0 - 0.75 * spot(uFeet[1], vec2(0.1, 0.13))) * (1.0 - 0.6 * spot(uFeet[2], vec2(0.3, 0.21))); gl_FragColor = vec4(uColor, a * uStrength * (1.0 - smoothstep(0.36, 0.5, length(vP)))); }' });
    const g = new THREE.PlaneGeometry(1, 1), s = new THREE.Mesh(g, m); s.name = 'Shadow'; s.rotation.x = -Math.PI / 2; s.position.y = 0.003; this.group.add(s); this.shadow = s; this._trash.push(m, g);
    this._ground = ['Foot_L', 'Foot_R'].map(n => this.bones[n].getWorldPosition(va).y / this.group.getWorldScale(vb).y);
  }

  _placeShadow() {
    const f = this.shadow.material.uniforms.uFeet.value, k = [0, 1].map(i => { this.group.worldToLocal(this.bones[i ? 'Foot_R' : 'Foot_L'].getWorldPosition(va)); f[i].set(va.x, va.z + 0.03, 1 - MathUtils.smoothstep(va.y - this._ground[i], 0.01, 0.16)); return va.y - this._ground[i]; });
    f[2].set((f[0].x + f[1].x) / 2, (f[0].y + f[1].y) / 2, 1 - 0.65 * MathUtils.smoothstep(Math.min(...k), 0, 0.2));
  }

  // ---- clips
  /** Play a clip. Looping clips (Idle, Walk, Run, Cast) stay until the next call; once: true returns to the last looping clip, hold keeps the last pose for that many seconds first. Ignored in still mode. */
  play(name, { fade, once = !this.info.looping.includes(name), hold = 0, speed = 1 } = {}) {
    const pair = this._actions[name], last = this._now, weight = (a) => (a.isRunning() || a.paused ? a.getEffectiveWeight() : 0); if (!pair) throw new Error(`avatar.js: ${this.name} has no clip ${name}`); if (this.still) return this;
    if (!once) this._base = name; if (last === name && !once) { this._action.timeScale = speed; return this; }
    if (last === name && this._action.time < 0.25 * speed && this._onceLeft < Infinity) return this; // hasty second click
    this._fade = { time: fade ?? (last && !once ? FADE_OUT[last] : undefined) ?? FADE_IN[name] ?? 0.15, t: 0, from: new Map(this._all.map(a => [a, weight(a)])) };
    const next = this._action = weight(pair[0]) <= weight(pair[1]) ? pair[0] : pair[1]; next.reset(); next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); next.clampWhenFinished = once; next.timeScale = speed; next.play(); this._now = name;
    this._onceLeft = once ? next.getClip().duration / speed + hold : Infinity; this._mix(0); return this;
  }

  _mix(dt) { // weights always add up to 1, also when a fade is interrupted
    const f = this._fade, now = this._action; f.t += dt; const k = f.time > 0 ? Math.min(1, f.t / f.time) : 1; let rest = 0; for (const [a, x] of f.from) if (a !== now) rest += x;
    const w = rest > 1e-4 ? k + (1 - k) * Math.max(0, 1 - rest) : 1; for (const a of this._all) { const x = a === now ? w : rest > 1e-4 ? f.from.get(a) * (1 - w) / rest : 0; a.setEffectiveWeight(x); if (x < 1e-4 && a !== now) a.stop(); }
  }

  // ---- face
  /** Show an expression. Without hold it stays; with hold (seconds) the face returns to restExpression. */
  express(name, { hold = Infinity } = {}) {
    if (!this.expressions.includes(name)) { console.warn(`avatar.js: ${this.name} has no expression ${name}, using neutral`); name = 'neutral'; }
    this._expression = name; this._holdLeft = hold; if (this.still) { this._weights = this.info.expressions.map(e => (e === name ? 1 : 0)); this._writeFace(); } return this;
  }

  /** Blink now, or hold the lids at an amount from 0 to 1 (null gives the lids back to the timer). sleepy is a face with half open lids; whoever rests in it without anybody holding her lids is asleep. */
  blink(amount) { if (amount === undefined) this._blinkT = 0; else { this._pinned = amount; if (amount !== null) this._held = true; } return this; }

  _nextBlink() { return MathUtils.lerp(...BLINK.every, this.random()); }

  _updateFace(dt) {
    if ((this._holdLeft -= dt) <= 0) { this._expression = this.restExpression; this._holdLeft = Infinity; }
    this._weights = this._weights.map((w, i) => towards(w, this.info.expressions[i] === this._expression ? 1 : 0, EXPRESSION_SPEED * dt));
    if (this._blinkT < 0 && this.blinking && (this._blinkIn -= dt) <= 0) this._blinkT = 0;
    if (this._blinkT >= 0) { this._blinkT += dt; const t = this._blinkT / BLINK.seconds; this._blink = Math.max(0, 1 - Math.abs(t * 2 - 1)); if (t >= 1) { this._blink = 0; this._blinkT = -1; this._again = !this._again && this.random() < 0.14; this._blinkIn = this._again ? 0.09 : this._nextBlink(); } }
  }

  _writeFace() {
    const f = this.face.morphTargetInfluences, m = this._morph, asleep = this.restExpression === 'sleepy' && !this._held ? this._weights[this.info.expressions.indexOf('sleepy')] || 0 : 0, b = this._pinned ?? Math.max(this._blink, asleep); f[m.blink] = b; this.info.expressions.forEach((e, i) => { const w = this._weights[i]; f[m[e]] = w; if (m[`blink@${e}`] !== undefined) f[m[`blink@${e}`]] = w * b; });
    f[m.look_x] = this._eye.x * GAZE.iris[0]; f[m.look_y] = this._eye.y * GAZE.iris[1]; for (const l of this._eyeball) l.visible = b < BLINK.shut;
  }

  // ---- gaze
  /** x and y from -1 to 1 (right and up on screen for a character that faces the viewer). null lets the eyes wander again. */
  lookAt(x, y = 0) { if (x === null || x === undefined) { this._watching = false; this._aim.set(0, 0); } else { this._watching = true; this._aim.set(clamp(x, -1, 1), clamp(y, -1, 1)); } if (this.still) this._freeze(); return this; }

  /** Look at a point of the scene. */
  lookAtPoint(point) {
    this.headCenter(va); this.group.updateWorldMatrix(true, false); vb.copy(point).sub(va).transformDirection(new Matrix4().copy(this.group.matrixWorld).invert());
    return this.lookAt(MathUtils.radToDeg(Math.atan2(vb.x, Math.max(vb.z, 0.05))) / GAZE.yaw, MathUtils.radToDeg(Math.atan2(vb.y, Math.hypot(vb.x, vb.z))) / GAZE.pitch);
  }

  /** Look at the pointer. x and y are -1 to 1 across the canvas (as for a Raycaster). The pointer is taken to float reach metres in front of the face, towards the camera. */
  lookAtPointer(x, y, camera, reach = 1.1) {
    this.headCenter(vd); camera.getWorldDirection(vb); const depth = vc.copy(vd).sub(camera.getWorldPosition(va)).dot(vb) - reach; if (depth < 0.05) return this;
    vc.set(x, y, 0.5).unproject(camera); if (camera.isPerspectiveCamera) { vc.sub(va); vc.multiplyScalar(depth / vc.dot(vb)).add(va); } else vc.addScaledVector(vb, depth - ve.copy(vc).sub(va).dot(vb)); return this.lookAtPoint(vc);
  }

  /** World position of the middle of the head, for speech bubbles and picking. */
  headCenter(out = new Vector3()) { const h = this.info.head; return this.bones.Head.localToWorld(out.set(h[0], h[1], h[2])); }

  /** 'head', 'body' or null. Two spheres and a capsule instead of 20,000 skinned triangles. */
  hit(raycaster) {
    const s = this.group.getWorldScale(vc).x, r = raycaster.ray; this.headCenter(va); if (r.distanceSqToPoint(va) < (this.info.head[3] * s) ** 2) return 'head';
    this.bones.Hips.getWorldPosition(va); this.group.getWorldPosition(vb); va.y += 0.12 * s; return r.distanceSqToSegment(va, vb) < (0.17 * s) ** 2 ? 'body' : null;
  }

  _eyes(d) { const to = (g, h, o) => clamp((g - h) / GAZE.eye + o, -1, 1); return ve.set(to(this._aim.x * GAZE.yaw, this._gaze.x, d.x), to(this._aim.y * GAZE.pitch, this._gaze.y, d.y), 0); }

  _updateGaze(dt) {
    // the head follows with a critically damped spring, the eyes cover the difference at once and settle a little off centre
    const goal = va.set(this._aim.x * GAZE.yaw, this._aim.y * GAZE.pitch, 0), w = 7.5;
    if ((this._dartIn -= dt) <= 0) { const r = this._watching ? 0.12 : 0.42; this._dart.set((this.random() * 2 - 1) * r, (this.random() * 2 - 1) * r * 0.5); if (this.random() < 0.35) this._dart.set(0, 0); this._dartIn = 0.7 + this.random() * (this._watching ? 1.6 : 2.6); }
    for (const [k, axis, limit] of [[0, 'x', GAZE.headYaw], [1, 'y', GAZE.headPitch]]) { const g = clamp(goal.getComponent(k) * 0.72, -limit, limit), x = this._gaze[axis] - g, v = this._headV[axis], e = Math.exp(-w * dt), c = v + w * x; this._gaze[axis] = g + (x + c * dt) * e; this._headV[axis] = (v - w * c * dt) * e; }
    const f = 1 - Math.exp(-28 * dt), to = this._eyes(this._dart); this._eye.x += (to.x - this._eye.x) * f; this._eye.y += (to.y - this._eye.y) * f;
  }

  _turnHead() {
    if (Math.abs(this._gaze.x) + Math.abs(this._gaze.y) < 1e-3) return;
    for (const [name, share] of GAZE.share) { const b = this.bones[name]; qa.identity(); for (let p = b.parent; p && p !== this.root; p = p.parent) qa.premultiply(p.quaternion);
      const yaw = MathUtils.degToRad(this._gaze.x) * share, pitch = MathUtils.degToRad(this._gaze.y) * share; qb.setFromEuler(ea.set(-pitch, yaw, -yaw * 0.16, 'YXZ')); b.quaternion.premultiply(qa).premultiply(qb).premultiply(qc.copy(qa).invert()); }
  }

  // ---- frame
  /** Advance by dt seconds. Returns false when nothing moves any more (still mode), so the page may stop drawing. */
  update(dt) {
    dt = clamp(dt, 0, 0.1); if (this.still) { if (this._holdLeft === Infinity) return false; if ((this._holdLeft -= dt) <= 0) this.express(this.restExpression); return true; } if (dt === 0) return true;
    if ((this._onceLeft -= dt) <= 0) this.play(this._base); this._mix(dt); this._updateFace(dt); this._updateGaze(dt); this._pose(dt); return true;
  }

  _pose(dt) {
    // the mixer only writes values that changed, so last frame's head turn and springs are taken back first
    for (const p of this._posed) p.bone.quaternion.copy(p.q); this.mixer.update(dt); for (const p of this._posed) p.q.copy(p.bone.quaternion);
    this._turnHead(); this.group.updateWorldMatrix(true, true); for (const s of this._springs) s.step(dt); this._writeFace(); if (this.shadow) this._placeShadow();
  }

  /** Reduced motion: one quiet pose, no blinking, no swaying. express(), lookAt() and pose() still work, without transitions. */
  setStill(on) { if (on) return this.pose('Idle', 0); if (this.still) { this.still = false; this.play('Idle'); } return this; }

  /** Stand still at one moment of a clip (reduced motion, posters). setStill(false) brings the motion back. */
  pose(name, time = 0) {
    this.still = false; this.play(name, { fade: 0, once: false }); this._base = 'Idle'; this._action.time = time; this.still = true; this._blink = 0; this._blinkT = -1; this._headV.set(0, 0); this._freeze(); return this;
  }

  _freeze() {
    this._gaze.set(clamp(this._aim.x * GAZE.yaw * 0.72, -GAZE.headYaw, GAZE.headYaw), clamp(this._aim.y * GAZE.pitch * 0.72, -GAZE.headPitch, GAZE.headPitch)); const e = this._eyes(va.set(0, 0, 0)); this._eye.set(e.x, e.y);
    this._pose(0); for (const s of this._springs) s.settle();
  }

  /** Swinging parts jump to rest. Call after moving the group a long way at once. */
  snap() { this.group.updateWorldMatrix(true, true); for (const s of this._springs) s.snap(); return this; }

  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.root); this.group.removeFromParent(); for (const t of this._trash) t.dispose(); this._trash.length = 0; }
}

// ---- soft parts ------------------------------------------------------------------------------------------------------------------------
// Port of BoneSpringChain.cs and SpringTipMath.cs: every bone tip is pulled back to its rest place and kept at bone length.
// Alisa's ponytail and skirt are the game's own chains. Yon's hat and curls and Ring's tassels and paper charm hang on small bones added for the web.
// Three numbers are ours: hang (pull towards the ground once the head tilts), limit (largest angle per bone) and behind (how far a bone may lean
// forward of its rest direction, seen from the head: a head that follows the pointer would otherwise throw the ponytail through the neck).
class SpringChain {
  constructor(avatar, { bones, tip, stiffness, damping, gravity, hang = 0, limit = 0, behind }) {
    this.avatar = avatar; this.bones = bones.map(n => avatar.bones[n]); this.k = stiffness; this.d = damping; this.g = new Vector3(...gravity); this.hang = hang; this.limit = limit; this.behind = behind;
    this.links = this.bones.map((b, i) => ({ bone: b, child: this.bones[i + 1] ? this.bones[i + 1].position.clone() : tip ? new Vector3(...tip) : null, at: new Vector3(), v: new Vector3() })).filter(l => l.child); this.fresh = true;
    avatar.group.updateWorldMatrix(false, true); const home = this.bones[0].parent.getWorldQuaternion(qa).invert(), own = (v) => v.applyQuaternion(avatar.group.getWorldQuaternion(qb)).applyQuaternion(home); this.down = own(new Vector3(0, -1, 0)); this.ahead = own(new Vector3(0, 0, 1));
    for (const l of this.links) l.lean = vb.copy(l.child).transformDirection(l.bone.matrixWorld).applyQuaternion(home).dot(this.ahead);
  }
  snap() { for (const l of this.links) { l.at.copy(l.child); l.bone.localToWorld(l.at); l.v.set(0, 0, 0); } this.fresh = false; }
  step(dt) {
    if (dt <= 0) return; if (this.fresh) this.snap(); dt = Math.min(dt, 0.05); const s = this.avatar.group.getWorldScale(vc).x / this.avatar.info.scale, g = vd.copy(this.g), above = this.bones[0].parent.getWorldQuaternion(qc);
    if (this.hang) { vc.copy(this.down).applyQuaternion(above); g.x -= vc.x * this.hang; g.y -= (1 + vc.y) * this.hang; g.z -= vc.z * this.hang; }
    const ahead = vf.copy(this.ahead).applyQuaternion(above);
    for (const l of this.links) { const pivot = va.setFromMatrixPosition(l.bone.matrixWorld), rest = l.bone.localToWorld(vb.copy(l.child)), len = rest.distanceTo(pivot);
      l.v.addScaledVector(vc.copy(rest).sub(l.at), this.k * dt).addScaledVector(g, dt * s).multiplyScalar(Math.exp(-this.d * dt)); const old = ve.copy(l.at), way = l.at.addScaledVector(l.v, dt).sub(pivot).normalize(); rest.sub(pivot).normalize();
      if (this.limit) { const a = rest.angleTo(way); if (a > this.limit) { qa.setFromUnitVectors(rest, way).slerp(qb.identity(), 1 - this.limit / a); way.copy(rest).applyQuaternion(qa); } }
      if (this.behind !== undefined) { const over = way.dot(ahead) - l.lean - this.behind; if (over > 0) way.addScaledVector(ahead, -over).normalize(); }
      qa.setFromUnitVectors(rest, way); way.multiplyScalar(len).add(pivot); l.v.copy(way).sub(old).divideScalar(dt); l.bone.parent.getWorldQuaternion(qb); l.bone.quaternion.premultiply(qb).premultiply(qa).premultiply(qb.invert()); l.bone.updateWorldMatrix(false, true); }
  }
  settle() { // where the chain comes to rest; every step starts from the clip's pose again
    const pose = this.bones.map(b => b.quaternion.clone()), again = () => { this.bones.forEach((b, i) => b.quaternion.copy(pose[i])); this.bones[0].updateWorldMatrix(true, true); }; again(); this.snap(); for (let i = 0; i < 90; i++) { again(); this.step(1 / 60); }
  }
}
