// The game's 3D slimes. Port of JellyToon.shader (body pass), drawn solid, with the scene's sun, shadow and contact shade
import * as THREE from 'three';
import { model } from '../pack.js';
import { LIGHT, shader, U } from './lib.js';
import { height } from './ground.js';
const s = (r, g, b) => new THREE.Color(r, g, b).convertSRGBToLinear();
const LOOK = {
  Leaf: { bottom: s(.8196, .3804, .0157), top: s(.9922, .8431, .2941), shadow: s(.9059, .6118, .1549), deep: s(.6557, .3043, .0125), rim: s(.9949, .898, .5412), spot: s(.9961, .9137, .5647) },
  Dew: { bottom: s(.6627, .8863, .7333), top: s(.92, .985, .94), shadow: s(.7569, .9196, .8059), deep: s(.55, .74, .62), rim: s(.9031, .9694, .921), spot: s(.9647, .9882, .9686) },
};
const V = `in vec4 color; out vec3 vW; out vec3 vN; out vec4 vC; out float vH; uniform vec2 uSq; void main(){ vec3 p=position; p.y*=uSq.x; p.xz*=uSq.y; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vC=vec4(color.rgb*2.,color.a); vH=clamp(position.y/.85,0.,1.); gl_Position=projectionMatrix*viewMatrix*w; }`;
// the body is clear jelly drawn over its solid insides (eyes, the leaf). index order is mirrored, so the outside is the back side
const material = (k, solid) => { const l = LOOK[k], u = {}; for (const n in l) u['c_' + n] = { value: l[n] }; return shader({ side: solid ? THREE.DoubleSide : THREE.BackSide, transparent: !solid, depthWrite: solid, uniforms: { ...u, uSq: { value: new THREE.Vector2(1, 1) } }, vertexShader: V, fragmentShader: `${LIGHT} uniform vec3 c_bottom,c_top,c_shadow,c_deep,c_rim,c_spot; in vec3 vW; in vec3 vN; in vec4 vC; in float vH;
void main(){ float face=vC.a; vec3 n=normalize(vN), v=normalize(uCam-vW); vec3 g=mix(c_bottom,c_top,vH); vec3 b=mix(g,vC.rgb,face); float e=pow(1.-clamp(dot(n,v),0.,1.),2.2); float l0=dot(b,vec3(.299,.587,.114)); b=mix(b,max(vec3(0.),mix(vec3(l0),b,1.4))*(1.-.15*(1.-face)),e);
  float f=(dot(n,uSunDir)*.5+.5)*mix(.5,1.,shadowAt(vW,n,1.4)); float lit=smoothstep(.40,.60,f), nd=smoothstep(.14,.34,f); vec3 soft=mix(vec3(1.),c_shadow,.45), deep=mix(vec3(1.),c_deep,.40); vec3 c=mix(mix(b*deep,b*soft,nd),b,lit); float thru=pow(clamp(dot(-v,uSunDir)*.5+.5,0.,1.),2.)*(1.-face); c*=uSunColor*mix(.36,.50,lit)+ambient(n)*.42; c+=c_top*(.10+.10*thru)*(1.-vH*.6)*(1.-face);
  vec3 r=normalize(cross(vec3(0.,1.,0.),v)), up=cross(v,r); vec3 nv=vec3(dot(n,r),dot(n,up),dot(n,v)); float d=1.-clamp(dot(nv,normalize(vec3(-.45,.55,.7))),0.,1.); float aa=fwidth(d); float spot=(1.-smoothstep(.006-aa,.012+aa,d))*smoothstep(.45,.55,vH); c=mix(c,c_spot*1.05,spot*(1.-face)); c+=pow(1.-clamp(dot(n,v),0.,1.),2.5)*.45*lit*(1.-face)*c_rim; float al=face>.5?1.:max(mix(.62,.97,e),spot); outColor=vec4(aerial(c,vW),al); }` }); };
const depth = shader({ colorWrite: false, side: THREE.DoubleSide, uniforms: { uSq: { value: new THREE.Vector2(1, 1) } }, vertexShader: V, fragmentShader: `void main(){ outColor=vec4(1.); }` });
let geos;
// The leaf inside the jelly is made for a camera that looks down on it. At eye height it lies across the face like a scratch, so it is left out, and the eyes stand a hair out of the skin instead of flickering through it
function clean(g) {
  const p = g.attributes.position, c = g.attributes.color, all = g.index.array, body = 964 * 3, keep = []; for (let i = body; i < all.length; i += 3) if (c.getX(all[i]) <= .2) keep.push(all[i], all[i + 1], all[i + 2]);
  for (const i of new Set(keep)) p.setZ(i, p.getZ(i) + .012); const next = new all.constructor(body + keep.length); next.set(all.subarray(0, body)); next.set(keep, body); g.setIndex(new THREE.BufferAttribute(next, 1));
}
export async function slime(stage, world, { kind = 'Leaf', x, z, yaw = 0, s: size = .5, squash = 0 }) {
  geos ??= await model(slime.url).then(g => { const o = {}; g.scene.traverse(m => { if (m.isMesh) o[m.name] = m.geometry; }); return o; });
  const g = geos['Slime_' + kind]; if (!g.groups.length) { clean(g); g.addGroup(0, 964 * 3, 0); g.addGroup(964 * 3, g.index.count - 964 * 3, 1); } const m = new THREE.Mesh(g, [material(kind, false), material(kind, true)]); for (const q of m.material) q.uniforms.uSq.value.set(1 - squash, 1 + squash * .5); m.renderOrder = 3; m.scale.setScalar(size); m.position.set(x, height(x, z) - .015, z); m.rotation.y = yaw; m.name = 'slime'; stage.scene.add(m); stage.cast(m, [depth, depth]); world.contact.blob(x, z, size * .78, .95, .5); return m;
}
