// Yon's home for the browser. All light is baked: nothing is computed per frame except drawing. Depends on three only.
//
//   import { loadRoom, installTone } from './room.js';
//   installTone(renderer, 1.15);                         // tone curve of the still pictures, for everything that is tone mapped
//   const room = await loadRoom('/home/');               // folder with room.glb light.webp probes.json front.webp back.webp
//   scene.add(room.group);
//   room.light(avatar, camera);                          // gives a doll of kit/avatar.js the light of the place where it stands. call after moving it
//   scene.add(room.shadow(avatar));                      // soft contact shadow that follows the doll
//   room.update(seconds);                                // optional: curtains, dust and light in the air. leave it out for reduced motion
//
// Metres. three.js space = game space with x mirrored: (-x, y, z). The big window looks to +z. at(x, y, z) converts from game space.
import * as THREE from 'three';
import { model } from './pack.js';
const Vector3 = THREE.Vector3, Color = THREE.Color; // not destructured: that would keep all of three in the bundle
export const at = (x, y, z) => new Vector3(-x, y, z);

// ---- places. Game axes. Doll spots: feet of the doll at, yaw and roll in degrees, floor = height of what it rests on (for the shadow), clip = made with pose.js addPose
export const SPOTS = {
  sleep: { at: [-1.125, .90, 12.055], yaw: -169.9, roll: 82, floor: .56, clip: 'Sleep', face: 'sleepy', lids: 1, size: 1.25 },     // Yon on the window seat
  seat: { at: [-2.211, .29, 11.944], yaw: -193.9, floor: .53, clip: 'Sit', face: 'sleepy', lids: 1, size: 1.5 },                             // sitting on the window seat
  bench: { at: [-6.41, .26, 3.72], yaw: 39.6, floor: .53, clip: 'Sit', lids: .3, size: 1.5 },                                                      // on the ring bench around the trunk
  peek: { at: [-2.72, .035, 9.0], yaw: 151.3, floor: .037, clip: 'Peek' }, rug: { at: [-3.35, .035, 10.55], yaw: 121.2, floor: .037, clip: 'Polite' },
  hall: { at: [3.1, 0, 1.15], yaw: 171.7, floor: 0, clip: 'Idle' }, benchSide: { at: [-4.05, 0, 4.42], yaw: 35.2, floor: 0, clip: 'Polite' }, floor: { at: [-2.12, 0, 5.54], yaw: 23, floor: 0, clip: 'Idle' },
};
/** Cameras of the still pictures. fov is vertical. *Tall ones are for upright phones */
export const VIEWS = {
  wake: { eye: [-1.35, 1.16, 6.5], at: [-2.62, 1.40, 12.4], fov: 44 }, wakeTall: { eye: [-.55, 1.38, 4.7], at: [-2.35, 1.20, 12.4], fov: 55 },
  house: { eye: [4.5, 2.4, -6.3], at: [-5.2, 1.15, 8.0], fov: 46 }, houseTall: { eye: [.6, 1.75, 1.4], at: [-2.3, 1.10, 12], fov: 52 },
  seat: { eye: [.35, 1.22, 7.55], at: [-2.72, 1.44, 12.4], fov: 38 }, seatTall: { eye: [-1.2, 1.3, 7.2], at: [-2.1, 1.10, 12.4], fov: 48 },
  trunk: { eye: [-.4, 1.5, 9.6], at: [-6.3, 1.85, .6], fov: 46 }, trunkTall: { eye: [-1.2, 1.5, 10.4], at: [-5.4, 1.20, 3], fov: 56 },
};

// ---- tone curve: soft shoulder, the game's cool shadows and warm lights, a little contrast (scripts/grade.py without bloom)
const TONE = /* glsl */ `
float wmShoulder( float x ) { return x < .62 ? x : .62 + .38 * ( 1. - exp( ( .62 - x ) / .38 ) ); }
vec3 CustomToneMapping( vec3 c ) {
  c = max( c, vec3( 0. ) ) * toneMappingExposure;
  float l = max( dot( c, vec3( .2126, .7152, .0722 ) ), 1e-6 ), sl = wmShoulder( l );
  vec3 keep = c * ( sl / l ); float m = max( keep.r, max( keep.g, keep.b ) );
  keep = clamp( keep + ( sl - keep ) * clamp( max( m - 1., 0. ) / ( m - sl + 1e-4 ), 0., 1. ), 0., 1. );
  c = .5 * keep + .5 * vec3( wmShoulder( c.r ), wmShoulder( c.g ), wmShoulder( c.b ) );
  c = mix( c * 12.92, 1.055 * pow( max( c, vec3( 1e-6 ) ), vec3( 1. / 2.4 ) ) - .055, step( .0031308, c ) );
  float y = dot( c, vec3( .299, .587, .114 ) );
  c *= mix( vec3( 1. ), vec3( .955, .995, 1.06 ), pow( clamp( 1. - y * 2.2, 0., 1. ), 1.2 ) ) * mix( vec3( 1. ), vec3( 1.03, 1.012, .965 ), clamp( y * 1.8 - .8, 0., 1. ) );
  c = clamp( ( c - .46 ) * 1.05 + .46, 0., 1. );
  return mix( c / 12.92, pow( ( c + .055 ) / 1.055, vec3( 2.4 ) ), step( .04045, c ) );
}`;
export function installTone(renderer, exposure = 1.15) {
  const k = 'tonemapping_pars_fragment', from = 'vec3 CustomToneMapping( vec3 color ) { return color; }'; if (THREE.ShaderChunk[k].includes(from)) THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace(from, TONE);
  renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = exposure;
}

// ---- the garden: a picture taken from the window seat, put on a round wall behind the first flowers, so it shifts a little when the camera moves
const EYE = [-2.6, 1.55, 8.4], LOW = -10, HIGH = 48;
function backdrop(map, a0, a1, far) {
  const nu = Math.round((a1 - a0) / 4), nv = 12, pos = [], uv = [], idx = [], D = Math.PI / 180;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = (a0 + (a1 - a0) * i / nu) * D, e = (LOW + (HIGH - LOW) * j / nv) * D; pos.push(-(EYE[0] + Math.sin(a) * far), EYE[1] + Math.tan(e) * far, EYE[2] + Math.cos(a) * far); uv.push(i / nu, j / nv); if (i < nu && j < nv) { const k = j * (nu + 1) + i; idx.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = true;
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, toneMapped: false })); m.name = 'garden'; m.renderOrder = -1; return m;
}

/** upright strip that closes the step between the near and the far picture */
function seam(map, a, u, r0, r1) {
  const D = Math.PI / 180, pos = [], uv = [], idx = [], n = 24, k = 16;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= k; i++) { const e = Math.tan((LOW + (HIGH - LOW) * j / n) * D), r = r0 * (r1 / r0) ** (i / k); pos.push(-(EYE[0] + Math.sin(a * D) * r), EYE[1] + e * r, EYE[2] + Math.cos(a * D) * r); uv.push(u ? .999 - .05 * i / k : .001 + .05 * i / k, j / n); if (j < n && i < k) { const q = j * (k + 1) + i; idx.push(q, q + 1, q + k + 2, q, q + k + 2, q + k + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, toneMapped: false })); m.name = 'garden'; m.renderOrder = -1; return m;
}

// ---- air: the sun through the panes of the big window, as thin veils, and dust in it
const SUN = new Vector3(-.62, .52, .66).normalize(), BAY = [[-10.08, 8.4], [-9.12, 10.8], [-6.48, 12.56], [-2.88, 13.2], [.72, 12.56], [3.36, 10.8], [4.32, 8.4]];
function shafts() {
  const pos = [], uv = [], idx = [], y0 = 1.62, y1 = 5.4;
  for (let i = 1; i < 6; i++) for (const [a, b] of [[.06, .47], [.53, .94]]) for (let k = 0; k < 3; k++) { // three upright veils per pane, from the pane down along the sun
    const [xa, za] = BAY[i], [xb, zb] = BAY[i + 1], f = a + (b - a) * (k + .5) / 3, x = xa + (xb - xa) * f, z = za + (zb - za) * f, n = pos.length / 3; for (const y of [y0, y1]) { const L = y / SUN.y; for (const t of [0, L]) { pos.push(-x - SUN.x * t, y - SUN.y * t, z - SUN.z * t); uv.push(t ? 1 : 0, y === y1 ? 1 : 0); } } idx.push(n, n + 1, n + 3, n, n + 3, n + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uAmount: { value: .02 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 vUv; varying vec3 vP; uniform float uT, uAmount; void main() { float a = smoothstep(0., .12, vUv.x) * (1. - smoothstep(.35, 1., vUv.x)) * smoothstep(0., .25, vUv.y) * smoothstep(1., .75, vUv.y); a *= .75 + .25 * sin(vP.x * 2.1 + vP.y * .7 + uT * .25); a *= smoothstep(.6, 2.2, distance(vP, cameraPosition)); gl_FragColor = vec4(vec3(1., .93, .78) * a * uAmount, 1.); }' })); m.name = 'shafts'; m.renderOrder = 5; m.frustumCulled = false; return m;
}
function dust(n = 90) {
  const p = new Float32Array(n * 3), s = new Float32Array(n), r = ((q) => () => (q = q * 16807 % 2147483647) / 2147483647)(7); for (let i = 0; i < n; i++) { p.set([9.6 - r() * 12.6, .3 + r() * 3.4, 4.6 + r() * 7.6], i * 3); s[i] = r(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uSize: { value: 1 } },
    vertexShader: 'attribute float seed; uniform float uT, uSize; varying float vA; void main() { vec3 p = position; float t = uT * (.05 + seed * .05); p += .35 * vec3(sin(t * 2. + seed * 40.), sin(t * 1.3 + seed * 90.) * .6, cos(t * 1.7 + seed * 70.)); vec4 q = modelViewMatrix * vec4(p, 1.); vA = (.35 + .65 * pow(.5 + .5 * sin(uT * (.4 + seed * .6) + seed * 100.), 2.)) * smoothstep(1.2, 3., -q.z); gl_PointSize = uSize * (3. + seed * 4.5) / max(-q.z, 1.); gl_Position = projectionMatrix * q; }',
    fragmentShader: 'varying float vA; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1., .94, .80) * vA * smoothstep(1., .1, d) * .5, 1.); }' })); m.name = 'dust'; m.renderOrder = 6; m.frustumCulled = false; m.onBeforeRender = (r) => { m.material.uniforms.uSize.value = r.getDrawingBufferSize(new THREE.Vector2()).y / 1080 * 4; }; return m;
}
/** waxed boards: the bright window mirrored in the floor, soft, stronger the flatter one looks. it wanders with the camera, which baked light cannot */
function polish(m, garden) { m.onBeforeCompile = (s) => { s.uniforms.uGarden = { value: garden }; s.vertexShader = 'varying vec3 vWorld;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.)).xyz;');
  s.fragmentShader = `varying vec3 vWorld; uniform sampler2D uGarden;
vec3 shine(vec3 p, float wax) {
  vec3 v = normalize(p - cameraPosition), r = vec3(v.x, abs(v.y), v.z); vec2 o = (p.xz - vec2(2.88, 8.4)) / vec2(7.2, 4.8), d = r.xz / vec2(7.2, 4.8); float a = dot(d, d), b = dot(o, d), q = b * b - a * (dot(o, o) - 1.); if (q <= 0.) return vec3(0.);
  float t = (-b + sqrt(q)) / a, y = p.y + r.y * t, z = p.z + r.z * t, w = .22 + t * .07; if (t <= 0.) return vec3(0.); float seen = smoothstep(1.55 - w, 1.55 + w, y) * smoothstep(5.45 + w, 5.45 - w, y) * smoothstep(8.4, 9.4 + w, z);
  vec2 uv = vec2((degrees(atan(-r.x, r.z)) + 80.) / 160., (degrees(asin(clamp(r.y, 0., 1.))) + 10.) / 58.); vec3 c = textureLod(uGarden, clamp(uv, .02, .98), 5.).rgb;
  return c * seen * 1.7 * wax * (.03 + .97 * pow(1. - abs(v.y), 5.)); }
` + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += shine(vWorld, .28 + .5 * dot(diffuseColor.rgb, vec3(.33)));\n#include <opaque_fragment>'); }; return m; }
/** curtains move a little, less at the top and at the tie */
function sway(m) { m.userData.uT = { value: 0 }; m.onBeforeCompile = (s) => { s.uniforms.uT = m.userData.uT; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 q = position; float low = smoothstep(5.3, 3.4, q.y) * .45 + smoothstep(2.5, .7, q.y); transformed.x += .028 * low * sin(uT * .9 + q.x * .7 + q.y * .8); transformed.z += .034 * low * sin(uT * .7 + q.x * .9 - q.y * .6); }'); }; return m; }

// ---- light for the dolls: light on six directions, measured on a grid through the house
class Probes {
  constructor(d) { this.d = d; const b = atob(d.data); this.v = new Float32Array(b.length); for (let i = 0; i < b.length; i++) { const x = b.charCodeAt(i) / 255; this.v[i] = x * x * d.top; } }
  /** six colours at a place, three.js space, order +x -x +y -y +z -z of the game's axes */
  sample(p, out = Array.from({ length: 6 }, () => new Color())) {
    const { x0, z0, step, nx, nz } = this.d, fx = Math.min(Math.max((-p.x - x0) / step, 0), nx - 1.001), fz = Math.min(Math.max((p.z - z0) / step, 0), nz - 1.001), i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j;
    for (let k = 0; k < 6; k++) { let r = 0, g = 0, l = 0; for (const [q, w] of [[j * nx + i, (1 - a) * (1 - b)], [j * nx + i + 1, a * (1 - b)], [(j + 1) * nx + i, (1 - a) * b], [(j + 1) * nx + i + 1, a * b]]) { const o = (q * 6 + k) * 3; r += this.v[o] * w; g += this.v[o + 1] * w; l += this.v[o + 2] * w; } out[k].setRGB(r, g, l, THREE.LinearSRGBColorSpace); } return out;
  }
}
const lum = (c) => c.r * .2126 + c.g * .7152 + c.b * .0722, v3 = (c) => [c.r, c.g, c.b];

export async function loadRoom(base, { anisotropy = 8 } = {}) {
  const tl = new THREE.TextureLoader(), get = (n) => tl.loadAsync(base + n).then(t => t.image.decode().catch(() => {}).then(() => t)), [gltf, light, front, back, probes] = await Promise.all([model(base + 'room.glb.gz'), get('light.webp'), get('front.webp'), get('back.webp'), fetch(base + 'probes.json').then(r => r.json())]);
  light.flipY = false; light.channel = 1; light.colorSpace = THREE.SRGBColorSpace; light.generateMipmaps = false; light.minFilter = THREE.LinearFilter;
  const group = new THREE.Group(), top = gltf.scene.userData.lightTop ?? 6; let cloth;
  gltf.scene.traverse(o => { if (!o.isMesh) return; const m = o.material; if (m.map) m.map.anisotropy = anisotropy; const lit = m.name === 'glow' || m.name === 'cloth' || m.name === 'moon' || m.name === 'cushion' || m.alphaTest > 0; // these carry their light in the vertex colour
    o.material = new THREE.MeshBasicMaterial({ name: m.name, map: m.map, color: m.color, vertexColors: true, lightMap: lit ? null : light, lightMapIntensity: Math.PI * top, alphaTest: m.alphaTest, alphaToCoverage: m.alphaTest > 0, side: m.side }); if (m.name === 'cloth') cloth = o; if (m.name === 'floor') polish(o.material, front); });
  // positions are quantised, so moving vertices in the shader happens in the mesh's own scale: bake the scale out of the curtains
  if (cloth) { cloth.updateMatrixWorld(true); const g = cloth.geometry, a = g.attributes.position, n = new Float32Array(a.count * 3), v = new Vector3(); for (let i = 0; i < a.count; i++) v.fromBufferAttribute(a, i).applyMatrix4(cloth.matrixWorld).toArray(n, i * 3); g.setAttribute('position', new THREE.BufferAttribute(n, 3)); g.boundingSphere = g.boundingBox = null; cloth.removeFromParent(); cloth.position.set(0, 0, 0); cloth.quaternion.identity(); cloth.scale.set(1, 1, 1); sway(cloth.material); group.add(cloth); }
  const air = shafts(), motes = dust(); group.add(gltf.scene, backdrop(front, -80, 80, 13.5), backdrop(back, 80, 280, 24), seam(front, -80, 0, 13.5, 24), seam(front, 80, 1, 13.5, 24), air, motes);
  return new Room(group, new Probes(probes), { cloth, air, motes });
}

class Room {
  constructor(group, probes, parts) { this.group = group; this.probes = probes; this.parts = parts; this._c = undefined; }
  update(t) { const { cloth, air, motes } = this.parts; if (cloth) cloth.material.userData.uT.value = t; air.material.uniforms.uT.value = t; motes.material.uniforms.uT.value = t; return this; }
  /** Light of the place on a doll made by kit/avatar.js. front: how far the light is turned towards the camera at least, so a face in front of the window stays friendly. gain: brightness. flat: how much dark and bright places are pulled together */
  light(avatar, camera, { front = .4, gain = 1.04, flat = .5 } = {}) {
    const p = avatar.headCenter(new Vector3()), e = this._c = this.probes.sample(p, this._c), d = new Vector3(lum(e[1]) - lum(e[0]), lum(e[2]) - lum(e[3]), lum(e[4]) - lum(e[5])); if (d.lengthSq() < 1e-8) d.set(0, 1, 0); d.normalize();
    const key = new Color(0, 0, 0), all = new Color(0, 0, 0), t = new Color(); for (const [q, k] of [[-d.x, 0], [d.y, 2], [d.z, 4]]) key.add(t.copy(e[q > 0 ? k : k + 1]).multiplyScalar(q * q)); for (const c of e) all.add(t.copy(c).multiplyScalar(1 / 6));
    // direct sun would bleach the paint: bright places are pulled together, dark corners lifted a little
    const L = lum(key) * .5 + lum(all) * .5, want = Math.pow(L, 1 - flat) * Math.pow(.72, flat), g = gain * Math.min(want, .72 + .16 * (1 - Math.exp(-(want - .72) / .16))) / Math.max(L, 1e-4); key.lerp(all, .35);
    const sky = all.clone().lerp(e[2], .5), low = all.clone().lerp(e[3], .5); if (camera) { const c = camera.position.clone().sub(p).normalize(); c.y += .35; c.normalize(); d.lerp(c, THREE.MathUtils.lerp(front, .82, THREE.MathUtils.smoothstep(-d.dot(c), -.2, .6))).normalize(); }
    avatar.light.set({ direction: d.toArray(), color: v3(key.multiplyScalar(g)), sky: v3(sky.multiplyScalar(g)), ground: v3(low.multiplyScalar(g)), grade: 0 }); avatar.group.traverse(o => { for (const m of [o.material].flat()) if (m && m.isShaderMaterial && !m.toneMapped) { m.toneMapped = true; m.needsUpdate = true; } }); return this;
  }
  /** puts a doll of kit/avatar.js on one of the SPOTS */
  place(avatar, spot, shade, camera) {
    const D = Math.PI / 180; avatar.group.position.copy(at(...spot.at)); avatar.group.rotation.set(0, -spot.yaw * D, (spot.roll || 0) * D, 'YXZ'); if (avatar.clips.includes(spot.clip)) { if (avatar.still) avatar.pose(spot.clip); else avatar.play(spot.clip, { fade: 0 }); }
    const face = avatar.expressions.includes(spot.face) ? spot.face : 'neutral'; avatar.restExpression = face; avatar.express(face); avatar.blink(spot.lids ?? null); avatar.lookAt(null); avatar.update(1 / 60); avatar.snap(); if (shade) { shade.userData.floor = spot.floor; shade.userData.size = spot.size ?? 1; shade.follow(); } if (camera) this.light(avatar, camera); return this;
  }
  /** Shadow of a doll: tight at the feet, a soft pool around, and a long one away from the window while she stands in the sun. Call follow() after she moved.
   *  y: height of the floor, rug or seat under her. size: 1 standing, 1.5 sitting, 1.25 lying. sun: 0..1, null = read from the light of the place */
  shadow(avatar, { y = 0, size = 1, strength = 1, sun = null } = {}) {
    const m = new THREE.Mesh(this._pool ||= new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { uSun: { value: 0 }, uSize: { value: size }, uStrength: { value: strength }, uTo: { value: new THREE.Vector2(-SUN.x, -SUN.z).normalize() } },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vP; uniform float uSun, uSize, uStrength; uniform vec2 uTo;
void main() { vec2 p = vP; float r = dot(p, p) / (uSize * uSize), a = 1. - (1. - .55 * exp(-r / .035)) * (1. - .34 * exp(-r / .17)); float s = dot(p, uTo), w = abs(p.x * uTo.y - p.y * uTo.x), e = .03 + max(s, 0.) * .05;
  float body = smoothstep(mix(.17, .40, smoothstep(.5, 1.5, s)) * (1. - .55 * smoothstep(1.7, 2.4, s)) + e, mix(.17, .40, smoothstep(.5, 1.5, s)) * (1. - .55 * smoothstep(1.7, 2.4, s)) - e, w) * smoothstep(-.12, .08, s) * smoothstep(2.45, 2.1, s);
  a = 1. - (1. - a) * (1. - .5 * uSun * body); gl_FragColor = vec4(.13, .06, .07, a * uStrength); }` })); m.name = 'shadow'; Object.assign(m.userData, { floor: y, sun }); const h = new Vector3();
    m.follow = () => { const d = m.userData, u = m.material.uniforms; avatar.bones.Hips.getWorldPosition(h); m.position.set(h.x, d.floor + .012, h.z); if (d.size) u.uSize.value = d.size; const e = this._s = this.probes.sample(h, this._s); u.uSun.value = d.sun ?? (d.floor < .2 ? THREE.MathUtils.smoothstep(lum(e[0]), 1.1, 1.9) : 0); return m; }; return m.follow();
  }
  dispose() { this.group.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.lightMap?.dispose(); m.dispose(); } }); this.group.removeFromParent(); }
}
