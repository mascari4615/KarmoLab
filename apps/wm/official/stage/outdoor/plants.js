// Grass tufts, meadow flowers, ferns. Blade shape and colours from Stage_Village.prefab / ForestFloor.Scatter.cs, light from ForestGrass.shader
import * as THREE from 'three';
import { U, LIGHT, WIND, shader, rng, busy, rest } from './lib.js';
import { height, pathDist, fractal, PATCH, smooth, RECT, edgeAt } from './ground.js';

function tuft({ blades, segs, radius, h, w, bend, seed }) {
  const r = rng(seed), P = [], T = [], N = [], I = [];
  for (let b = 0; b < blades; b++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * radius, x = Math.cos(a) * d, z = Math.sin(a) * d, H = h[0] + (h[1] - h[0]) * r(), W = (w[0] + (w[1] - w[0]) * r()) * .5, f = r() * 6.283, lean = a + (r() - .5) * 1.6, B = (bend[0] + (bend[1] - bend[0]) * r()) * H, cx = Math.cos(f), cz = Math.sin(f), lx = Math.cos(lean), lz = Math.sin(lean), rnd = r(), o = P.length / 3;
    for (let s = 0; s <= segs; s++) { const t = s / segs, k = t * t, y = H * (t - .22 * k * (B / H)), ww = W * (1 - t ** 1.6) * (s === 0 ? .75 : 1), px = x + lx * B * k, pz = z + lz * B * k; if (s < segs) for (const q of [-1, 1]) { P.push(px + cx * ww * q, y, pz + cz * ww * q); T.push(t, rnd); N.push(-cz, cx); } else { P.push(px, y, pz); T.push(1, rnd); N.push(-cz, cx); } }
    for (let s = 0; s < segs; s++) { const i = o + s * 2; if (s < segs - 1) I.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); else I.push(i, i + 1, i + 2); }
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('aN', new THREE.Float32BufferAttribute(N, 2)); g.setIndex(I); return g;
}
const fill = (g, list) => { const a = new Float32Array(list.length * 4), b = new Float32Array(list.length * 4); list.forEach((q, i) => { a.set([q.x, q.y, q.z, q.s], i * 4); b.set([Math.sin(q.r), Math.cos(q.r), q.a ?? 0, q.b ?? 0], i * 4); }); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iRnd', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = list.length; return g; };

export function grassMaterial(tex, contact) {
  return shader({ side: THREE.DoubleSide, uniforms: { tNoise: { value: tex.noise }, tContact: { value: contact.tex }, uRect: { value: new THREE.Vector3(RECT.x, RECT.z, RECT.s) }, uRootA: { value: new THREE.Color(70 / 255, 104 / 255, 32 / 255).convertSRGBToLinear() }, uRootB: { value: new THREE.Color(80 / 255, 112 / 255, 34 / 255).convertSRGBToLinear() }, uTipA: { value: new THREE.Color(112 / 255, 146 / 255, 42 / 255).convertSRGBToLinear() }, uTipB: { value: new THREE.Color(130 / 255, 156 / 255, 46 / 255).convertSRGBToLinear() }, uDry: { value: new THREE.Color(.62, .60, .28).convertSRGBToLinear() }, uGain: { value: .90 } },
    vertexShader: `${WIND} in vec2 aT; in vec2 aN; in vec4 iPos; in vec4 iRnd; uniform sampler2D tNoise, tContact; uniform vec3 uRect; out vec3 vW; out vec4 vK; out vec3 vN; ${PATCH}
void main(){ vec3 p=position*iPos.w; p.y*=mix(.8,1.25,iRnd.z); p.xz=mat2(iRnd.y,-iRnd.x,iRnd.x,iRnd.y)*p.xz; vec2 n=mat2(iRnd.y,-iRnd.x,iRnd.x,iRnd.y)*aN; vec3 w=iPos.xyz+p; w+=wind(w,aT.x*aT.x*1.1*iPos.w); vW=w; vK=vec4(aT.x,aT.y,iRnd.w,patchAt(tNoise,iPos.xz)); float ct=texture(tContact,(iPos.xz-uRect.xy)/uRect.z).r; vN=vec3(n.x,ct,n.y); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: `${LIGHT} uniform vec3 uRootA,uRootB,uTipA,uTipB,uDry; uniform float uGain; in vec3 vW; in vec4 vK; in vec3 vN;
void main(){ float t=vK.x; vec3 root=mix(uRootA,uRootB,vK.y), tip=mix(uTipA,uTipB,vK.y); vec3 a=mix(root,tip,smoothstep(.05,.95,t)); a=mix(a,uDry,vK.z*.55*t); a*=mix(vec3(1.),mix(vec3(.90,.95,.90),vec3(1.12,1.10,.85),vK.w),.5)*uGain;
  vec3 V=normalize(uCam-vW); vec3 bn=normalize(vec3(vN.x,.35,vN.z)); if(dot(bn,V)<0.) bn=-bn; vec3 n=normalize(mix(vec3(0.,1.,0.),bn,.28));
  float nl=clamp((dot(n,uSunDir)+.45)/1.45,0.,1.); float sh=mix(.12,1.,shadowAt(vW,vec3(0.,1.,0.),1.)); float thru=pow(clamp(dot(-V,uSunDir),0.,1.),3.)*.9*t;
  vec3 c=a*(uSunColor*sh*(nl*mix(.72,1.12,t)+thru)+ambient(vec3(0.,1.,0.))*mix(.62,1.,t)*(1.-.4*vN.y)); c*=mix(vec3(1.),uShadowTint,clamp((1.-sh)*1.4,0.,1.)); c*=mix(1.,.72,vN.y*(1.-t*.5)); c+=a*portalLight(vW)*2.;
  outColor=vec4(aerial(c,vW),1.); }` });
}

// frustum test on the ground plane so only blades a camera can see are kept
export function visible(cams, margin = 1.5) {
  const fr = cams.map(c => { c.updateMatrixWorld(true); const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); return { f, p: c.position.clone() }; }); const s = new THREE.Sphere(new THREE.Vector3(), margin);
  return (x, y, z, q = margin) => { s.center.set(x, y, z); s.radius = q; let best = Infinity; for (const { f, p } of fr) if (f.intersectsSphere(s)) best = Math.min(best, Math.hypot(p.x - x, p.y - y, p.z - z)); return best; };
}

// meadow: how tall and how thick the grass is at a point
export const meadow = (x, z) => { const d = pathDist(x, z), wild = fractal(x * .06 + 11, z * .06 + 3, 77, 3), near = smooth(.05, 2.6, d + (wild - .5) * 2.2); return { d, wild, tall: near * smooth(.30, .70, wild) }; };

// Every square metre has its own random numbers, so a tuft stands in the same place for every camera, window and quality level
const square = (x, z, k) => rng(Math.imul(x + 911, 73856093) ^ Math.imul(z + 677, 19349663) ^ Math.imul(k + 1, 83492791));
export async function grass(stage, tex, contact, cams, { density = 1, seed = 5, avoid = () => false, rings = [[0, 9, 34, 4], [9, 24, 17, 2], [24, 62, 5.5, 1]] } = {}) {
  const see = visible(cams, 1.0), mat = grassMaterial(tex, contact), group = new THREE.Group(); let total = 0;
  for (const [k, [a, b, perM2, segs]] of rings.entries()) {
    const lists = [[], [], []], done = new Set(), R = b + 2;
    for (const { position: e } of cams) for (let X = Math.floor(e.x - R); X < e.x + R; X++) { if (busy()) await rest(); for (let Z = Math.floor(e.z - R); Z < e.z + R; Z++) {
      const id = X * 8192 + Z; if (done.has(id)) continue; done.add(id); const far = see(X + .5, height(X + .5, Z + .5), Z + .5, 1.9); if (far === Infinity || far > b + 3.5 || far < a - 3.5) continue;
      const r = square(X, Z, k + seed), n = Math.floor(perM2 * (density[k] ?? density) + r());
      for (let i = 0; i < n; i++) {
        const x = X + r(), z = Z + r(), r1 = r(), r2 = r(), r3 = r(), r4 = r(), r5 = r(); const m = meadow(x, z); let on = 1; if (m.d < 1.1) { const q = edgeAt(x, z); if (q.e < .03) { on = q.isle > .55 ? .86 : 0; if (!on && !(q.e > -.9 && r1 > .955)) continue; if (!on) on = .8; } else on = .72 + .28 * smooth(.03, .5, q.e); }
        const keep = m.d < 1.1 ? 1 : .5 + .5 * m.tall; if (r2 > keep) continue; const y = height(x, z), dist = see(x, y + .1, z); if (dist === Infinity) continue; const lo = k ? a - 1.5 * r5 : 0, hi = b + 3 * (r5 - .5); if (dist < lo || dist > hi || avoid(x, z)) continue;
        const s = on * (.62 + .55 * r3) * Math.max(.76, .62 + .95 * m.tall) * (k === 2 ? 1.5 : k === 1 ? 1.12 : 1); lists[Math.floor(r4 * 3)].push({ x, y: y - .015, z, s, r: r1 * 40, a: r3, b: m.wild > .62 ? r2 * .8 : r2 * .25 });
      }
    } }
    for (const [i, l] of lists.entries()) { await rest(); const g = fill(tuft({ blades: k === 2 ? 7 : 9, segs, radius: k === 2 ? .2 : .13, h: [.17, .34], w: k === 2 ? [.045, .07] : [.022, .036], bend: [.25, .8], seed: 100 + i * 7 + k }), l); const o = new THREE.Mesh(g, mat); o.frustumCulled = false; group.add(o); total += g.index.count / 3 * l.length; }
  }
  group.userData.tris = total; stage.scene.add(group); return group;
}

// crossed cards with the game's own flower textures (layers 9..13) and ferns (layer 8)
const cards = (n, h, w, lift = 0) => { const P = [], V = [], I = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI, c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2, o = P.length / 3; P.push(-c, lift, -s, c, lift, s, -c, lift + h, -s, c, lift + h, s); V.push(0, 1, 1, 1, 0, 0, 1, 0); I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(V, 2)); g.setIndex(I); return g; };
const frond = () => { const P = [], V = [], I = []; for (let f = 0; f < 5; f++) { const a = f / 5 * 6.283 + (f % 2) * .3, c = Math.cos(a), s = Math.sin(a), L = .62 + (f % 3) * .08, W = .17; const o = P.length / 3; for (let i = 0; i <= 4; i++) { const t = i / 4, out = L * t, y = .06 + .42 * Math.sin(t * 1.9) * (1 - t * .28), w = W; P.push(c * out - s * w, y, s * out + c * w, c * out + s * w, y, s * out - c * w); V.push(0, 1 - t, 1, 1 - t); } for (let i = 0; i < 4; i++) { const k = o + i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(V, 2)); g.setIndex(I); return g; };
export function cardMaterial(tex, face = false) {
  return shader({ side: THREE.DoubleSide, alphaToCoverage: true, uniforms: { tLayers: { value: tex.layers } }, defines: { FACE: face ? 1 : 0 },
    vertexShader: `${WIND} in vec4 iPos; in vec4 iRnd; uniform vec3 uCam; out vec3 vW; out vec2 vU; flat out vec2 vL;
void main(){ vec3 p=position*iPos.w; vec3 w;
#if FACE
  vec3 to=uCam-iPos.xyz; to.y=0.; to=normalize(to+1e-4); float a=iRnd.x*.75; to=vec3(to.x*cos(a)-to.z*sin(a),0.,to.x*sin(a)+to.z*cos(a)); vec3 ri=normalize(cross(vec3(0.,1.,0.),to)); float lean=.16+.22*iRnd.w; vec3 up=normalize(vec3(0.,1.,0.)-to*lean+ri*iRnd.y*.22); w=iPos.xyz+ri*p.x+up*p.y;
#else
  p.xz=mat2(iRnd.y,-iRnd.x,iRnd.x,iRnd.y)*p.xz; w=iPos.xyz+p;
#endif
  w+=wind(w,(1.-uv.y)*1.5*iPos.w); vW=w; vU=uv; vL=iRnd.zw; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: `${LIGHT} uniform highp sampler2DArray tLayers; in vec3 vW; in vec2 vU; flat in vec2 vL;
void main(){ vec4 t=texture(tLayers,vec3(vU,vL.x)); float lod=max(0.,log2(max(length(dFdx(vU)),length(dFdy(vU)))*256.)); float a=t.a*(1.+lod*.10); a=clamp((a-.45)/max(fwidth(a),1e-4)+.5,0.,1.); if(a<.08) discard;
  vec3 V=normalize(uCam-vW); float sh=mix(.15,1.,shadowAt(vW,vec3(0.,1.,0.),1.)); float nl=clamp((uSunDir.y+.45)/1.45,0.,1.); vec3 al=t.rgb*mix(.66,.82,vL.y); float thru=pow(clamp(dot(-V,uSunDir),0.,1.),3.)*.6;
  vec3 c=al*(uSunColor*sh*(nl+thru)*mix(.55,1.,1.-vU.y)+ambient(vec3(0.,1.,0.))*mix(.5,1.,1.-vU.y)); outColor=vec4(aerial(c,vW),a); }` });
}
// Each flower takes the same number of random numbers whether it is seen or not, so the meadow is the same for every camera and quality level
export async function flowers(stage, tex, cams, { count = 60000, seed = 9, radius = 60, center = [.9, -20], avoid = () => false, kinds = [9, 9, 10, 11, 12], size = [.17, .30], patches = null, extra = [] } = {}) {
  const see = visible(cams, .6), r = rng(seed), l = [], [cx, cz] = center, kind = (u) => kinds[Math.floor(u * kinds.length)];
  // drifts of one colour each, like ForestFloor.BuildFlowers
  const drift = (patches || []).concat(Array.from({ length: 120 }, () => ({ x: cx + (r() * 2 - 1) * radius, z: cz + (r() * 2 - 1) * radius, r: .8 + r() * 2.6, k: kind(r()), n: 40 + r() * 120 })));
  const bed = (d, r, no = avoid) => { for (let i = 0; i < d.n; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * d.r * (.6 + .6 * r()), s = r(), t = r(), u = r(), v = r(), w = r(), x = d.x + Math.cos(a) * q, z = d.z + Math.sin(a) * q * .8; if (pathDist(x, z) < .12 || no(x, z)) continue; const y = height(x, z), dist = see(x, y, z); if (dist === Infinity) continue; l.push({ x, y: y + (d.lift ?? .02), z, s: (size[0] + (size[1] - size[0]) * s) * (dist > 25 ? .82 : dist < 6 ? .78 : 1), r: t * 6.283, a: u < .8 ? d.k : kind(v), b: w }); } };
  for (const d of drift) { if (busy()) await rest(); bed(d, r); }
  // beds for one framing only, [x, z, radius, kind, number], with numbers of their own so that nothing else moves
  extra.forEach(([x, z, q, k, n], i) => bed({ x, z, r: q, k, n }, rng(900 + i), () => false));
  // loose single flowers between the drifts
  for (let i = 0; i < count; i++) { if (!(i & 127) && busy()) await rest(); const x = cx + (r() * 2 - 1) * radius, z = cz + (r() * 2 - 1) * radius, q = r(), k = r(), s = r(), t = r(), w = r(); if (q > .106 || q > smooth(.5, .8, fractal(x * .05 + 40, z * .05, 55, 2)) * .10 + .006 || pathDist(x, z) < .15 || avoid(x, z)) continue; const y = height(x, z); if (see(x, y, z) === Infinity) continue; l.push({ x, y: y + .02, z, s: size[0] + (size[1] - size[0]) * s, r: t * 6.283, a: kind(k), b: w }); }
  const mat = cardMaterial(tex, true), flat = cardMaterial(tex, false), mk = (g, list, m = flat) => { const o = new THREE.Mesh(fill(g, list), m); o.frustumCulled = false; stage.scene.add(o); o.userData.tris = g.index.count / 3 * list.length; return o; };
  return { flowers: mk(cards(1, 1, 1), l, mat), n: l.length, mat, fern: (list) => mk(frond(), list), spike: (list) => mk(cards(2, 1, .42), list) };
}
