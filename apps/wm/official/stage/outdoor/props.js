// Trees, houses, ruins, rocks: real meshes in one GLB, one texture array, one draw call per template
import * as THREE from 'three';
import { model } from '../pack.js';
import { LIGHT, WIND, shader, U, Stage, busy, rest } from './lib.js';
import { readNoise } from './ground.js';

const image = async (u) => createImageBitmap(await (await fetch(u)).blob(), { colorSpaceConversion: 'none' });
const plain = async (u, srgb, aniso = 8) => { const t = await new THREE.TextureLoader().loadAsync(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; return t; };
export async function textures(root, { clouds = 'clouds.webp' } = {}) {
  const [c, a] = await Promise.all([image(root + 'layers.webp'), image(root + 'layers_a.webp')]); const S = c.width, n = c.height / S; const cv = document.createElement('canvas'); cv.width = S; cv.height = c.height; const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(c, 0, 0); const C = g.getImageData(0, 0, S, c.height).data; g.drawImage(a, 0, 0); const A = g.getImageData(0, 0, S, c.height).data; for (let i = 0; i < C.length; i += 4) C[i + 3] = A[i];
  const t = new THREE.DataArrayTexture(new Uint8Array(C.buffer), S, S, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  const [grass, accent, accentA, soil, noise, bank] = await Promise.all([plain(root + 'grass.webp', true), plain(root + 'accent.webp', true), plain(root + 'accent_a.webp', false), plain(root + 'soil.webp', true), plain(root + 'noise.webp', false), image(root + clouds)]);
  await rest();
  // three grey strips (direct light, sky light, cover) stacked in one picture, folded into rgb here
  const bw = bank.width, bh = bank.height / 3, bc = document.createElement('canvas'); bc.width = bw; bc.height = bank.height; const bg = bc.getContext('2d', { willReadFrequently: true }); bg.drawImage(bank, 0, 0); const B = bg.getImageData(0, 0, bw, bank.height).data, o = new Uint8Array(bw * bh * 4), n1 = bw * bh; for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = y * bw + x, j = ((bh - 1 - y) * bw + x) * 4; o[j] = B[i * 4]; o[j + 1] = B[(i + n1) * 4]; o[j + 2] = B[(i + n1 * 2) * 4]; o[j + 3] = 255; }
  const bt = new THREE.DataTexture(o, bw, bh); bt.wrapS = THREE.RepeatWrapping; bt.minFilter = bt.magFilter = THREE.LinearFilter; bt.needsUpdate = true; U.tBank.value = bt; await rest();
  readNoise(noise.image); return { layers: t, grass, accent, accentA, soil, noise };
}
export const LEAF = [3, 4, 7, 8, 9, 10, 11, 12, 13, 19];
// _layer: picture of the array, glow, open sky (ambient) and lost sunlight, both baked. The last is for the tree with the house, which stands far outside the shadow map
export function propMaterial(tex, { depth = false, leaf = 1, defines = {} } = {}) {
  return shader({ side: depth ? THREE.DoubleSide : THREE.DoubleSide, alphaToCoverage: !depth, colorWrite: !depth, defines: { ...(Stage.fine ? { FINE: 1 } : {}), ...defines, ...(depth ? { DEPTH_ONLY: 1 } : {}) }, uniforms: { tLayers: { value: tex.layers }, uLeafLight: { value: leaf }, uAoFloor: { value: .55 } },
    vertexShader: `${WIND} in vec4 color; in vec4 _layer; in vec4 iTint; out vec3 vW; out vec3 vN; out vec2 vU; out vec4 vC; flat out vec3 vL; out vec2 vA;
void main(){ mat4 m=modelMatrix*instanceMatrix; vec4 w=m*vec4(position,1.); vec3 o=m[3].xyz; float sc=length(m[1].xyz); vA=vec2(_layer.z,255.-_layer.w)/255.; w.xyz+=wind(w.xyz,color.a*min((w.y-o.y)*.16,1.6)); vW=w.xyz; vN=normalize(mat3(m)*normal); vU=uv; vC=vec4(color.rgb*2.*iTint.rgb,color.a); vL=vec3(floor(_layer.x+.5),_layer.y/255.,iTint.a); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${LIGHT} uniform highp sampler2DArray tLayers; uniform float uLeafLight, uAoFloor; in vec3 vW; in vec3 vN; in vec2 vU; in vec4 vC; flat in vec3 vL; in vec2 vA;
// b-spline sample of the leaf mask: leaves close to the camera keep a smooth outline instead of texel steps
float mask(vec2 uv, float l){ vec2 s=vec2(textureSize(tLayers,0).xy), p=uv*s-.5, i=floor(p), f=p-i, f2=f*f, f3=f2*f; vec2 w0=(1.-3.*f+3.*f2-f3)/6., w1=(4.-6.*f2+3.*f3)/6., w3=f3/6., w2=1.-w0-w1-w3, g0=w0+w1, g1=w2+w3, a=(i-.5+w1/g0)/s, b=(i+1.5+w3/g1)/s;
  return g0.y*(g0.x*textureLod(tLayers,vec3(a,l),0.).a+g1.x*textureLod(tLayers,vec3(b.x,a.y,l),0.).a)+g1.y*(g0.x*textureLod(tLayers,vec3(a.x,b.y,l),0.).a+g1.x*textureLod(tLayers,vec3(b,l),0.).a); }
bool isLeaf(float l){ return l==3.||l==4.||l==7.||l==8.||(l>=9.&&l<=13.)||l==19.; }
void main(){ vec4 t=texture(tLayers,vec3(vU,vL.x)); float al=1.; bool leaf=isLeaf(vL.x); if(leaf){ float px=max(length(dFdx(vU)),length(dFdy(vU)))*256., lod=max(0.,log2(px)); al=t.a*(1.+lod*.18);
#if !defined(DEPTH_ONLY) && defined(FINE)
 if(px<.8) al=mix(mask(vU,vL.x),al,smoothstep(.45,.8,px));
#endif
  al=clamp((al-.5)/max(fwidth(al),1e-4)+.5,0.,1.);
#ifndef DEPTH_ONLY
 vec3 fn=normalize(cross(dFdx(vW),dFdy(vW))); al*=step(.13,abs(dot(fn,normalize(uCam-vW))));
#endif
 if(al<.08) discard; }
${depth ? ' if(leaf&&t.a<.5) discard; outColor=vec4(1.);' : `
  vec3 a=t.rgb*clamp(vC.rgb,0.,4.); vec2 A=clamp(vA,0.,1.); /* at the edge of a thin triangle the values run far out of their range and leave a black dot */ vec3 V=normalize(uCam-vW), n=normalize(vN); bool soft=vC.a>.25; if(!soft&&dot(n,V)<-.2) n=-n; /* a round trunk may turn a little away at its outline, only a real back side is turned over */
  float sh=shadowAt(vW,n,1.)*A.y; float d=dot(n,uSunDir), nl=soft?clamp((d+.30)/1.30,0.,1.):max(d,0.); vec3 am=ambient(n); if(!soft){ float l=dot(am,vec3(.2126,.7152,.0722)); am=mix(am,l*vec3(1.16,1.10,1.02),.4); }
  float ao=A.x; vec3 c;
  if(soft){ float thru=leaf?pow(clamp(dot(-V,uSunDir)*.5+.5,0.,1.),4.)*.55:0.; float s=mix(.10,1.,sh); c=a*(uSunColor*s*(nl*uLeafLight*mix(.35,1.,ao)+thru*vec3(1.05,1.1,.55)*ao)+am*ao); float e=clamp(nl*s*1.15,0.,1.)*ao; c*=mix(vec3(.80,.93,1.02),vec3(1.10,1.04,.84),smoothstep(.05,.75,e)); }
  else { c=a*(uSunColor*nl*sh+am*ao); c*=mix(vec3(1.),uShadowTint,clamp((1.-sh*step(0.,d))*1.1,0.,1.)*.7); c+=vL.y*vec3(1.6,1.15,.55); }
  c+=a*portalLight(vW)*1.6; outColor=vec4(aerial(c,vW),al);`} }` });
}
export async function loadProps(url) {
  const g = await model(url), out = {}, extra = []; g.scene.updateMatrixWorld(true);
  const all = []; g.scene.traverse(o => { if (o.geometry) all.push(o); });
  for (const o of all) { if (busy()) await rest(); const n = o.name || o.parent.name; if (n.endsWith('__cards')) extra.push([n.slice(0, -7), o]); else out[n] = unpack(o); }
  for (const [n, o] of extra) { if (busy()) await rest(); out[n] = withCards(out[n], o); } return out;
}
// integers back to floats, uv scale 1/256 when the file is packed (pack.mjs)
function unpack(o) {
  const e = o.geometry, p = e.attributes.position; if (p.array instanceof Float32Array) { e.applyMatrix4(o.matrixWorld); return e; }
  const m = o.matrixWorld.elements, P = new Float32Array(p.count * 3), t = e.attributes.uv, T = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { P[i * 3] = p.getX(i) * m[0]; P[i * 3 + 1] = p.getY(i) * m[5]; P[i * 3 + 2] = p.getZ(i) * m[10]; T[i * 2] = t.getX(i) / 256; T[i * 2 + 1] = t.getY(i) / 256; }
  e.setAttribute('position', new THREE.BufferAttribute(P, 3)); e.setAttribute('uv', new THREE.BufferAttribute(T, 2)); return e;
}
function withCards(base, o) {
  const a = o.geometry.attributes, n = a.position.count, S = o.matrixWorld.elements[0], H = o.userData.half / 127, b = base.attributes, v0 = b.position.count, V = v0 + n * 4, g = new THREE.BufferGeometry(), P = new Float32Array(V * 3), N = new Float32Array(V * 3), T = new Float32Array(V * 2), C = new Uint8Array(V * 4), L = new Uint8Array(V * 4), src = base.index, I = new Uint32Array(src.count + n * 6);
  for (let i = 0; i < v0; i++) { for (let k = 0; k < 3; k++) { P[i * 3 + k] = b.position.getComponent(i, k); N[i * 3 + k] = b.normal.getComponent(i, k); } T[i * 2] = b.uv.getX(i); T[i * 2 + 1] = b.uv.getY(i); for (let k = 0; k < 4; k++) { C[i * 4 + k] = Math.round(b.color.getComponent(i, k) * 255); L[i * 4 + k] = b._layer.getComponent(i, k); } }
  I.set(src.array); for (let i = 0, q = v0, w = src.count; i < n; i++, w += 6) { for (let c = 0; c < 4; c++, q++) { const u = c & 1 ? 1 : -1, v = c & 2 ? 1 : -1; for (let k = 0; k < 3; k++) { P[q * 3 + k] = a.position.getComponent(i, k) * S + (a._a.getComponent(i, k) * u + a._b.getComponent(i, k) * v) * H; N[q * 3 + k] = a.normal.getComponent(i, k); } T[q * 2] = c & 1; T[q * 2 + 1] = c >> 1; for (let k = 0; k < 4; k++) C[q * 4 + k] = Math.round(a.color.getComponent(i, k) * 255); L[q * 4] = a._a.getW(i); L[q * 4 + 2] = a._b.getW(i) * 2.056; } const s = q - 4; I.set([s, s + 1, s + 3, s, s + 3, s + 2], w); }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(T, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('_layer', new THREE.BufferAttribute(L, 4)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
}
export class Props {
  constructor(stage, tex, geos) { this.stage = stage; this.geos = geos; this.mat = propMaterial(tex); this.dep = propMaterial(tex, { depth: true }); this.items = []; this.lists = {}; }
  // queue one copy. s may be a number or [x,y,z]
  put(name, x, y, z, { r = 0, s = 1, tint = [1, 1, 1], tilt = 0, cast = true, m = null } = {}) { if (!this.geos[name]) throw new Error('no prop ' + name); (this.lists[name + (cast ? '' : '|n')] ||= []).push({ x, y, z, r, s, tint, tilt, m }); }
  async build() {
    const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), M = new THREE.Matrix4(); let tris = 0;
    for (const [key, list] of Object.entries(this.lists)) {
      if (busy()) await rest();
      const [name, no] = key.split('|'), src = this.geos[name], g = new THREE.BufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index);
      const o = new THREE.InstancedMesh(g, this.mat, list.length), t = new Float32Array(list.length * 4); list.forEach((i, k) => { if (i.m) M.copy(i.m); else { q.setFromEuler(e.set(i.tilt, i.r, 0, 'YXZ')); Array.isArray(i.s) ? sc.set(...i.s) : sc.setScalar(i.s); M.compose(p.set(i.x, i.y, i.z), q, sc); } o.setMatrixAt(k, M); t.set([...i.tint, 1], k * 4); });
      g.setAttribute('iTint', new THREE.InstancedBufferAttribute(t, 4)); o.frustumCulled = false; o.name = name; this.stage.scene.add(o); if (!no) this.stage.cast(o, this.dep); this.items.push(o); tris += (src.index.count / 3) * list.length;
    }
    this.tris = tris; return this;
  }
}
