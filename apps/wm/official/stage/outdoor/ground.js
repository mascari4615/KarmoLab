// Land: height function (value-noise fractal of ForestFloor.cs), terrain mesh, port of ForestTerrain.shader with the village material values
import * as THREE from 'three';
import { U, LIGHT, NOISE, shader, busy, rest } from './lib.js';

const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967295; };
const noise = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
export const fractal = (x, y, s, n) => { let r = 0, w = .5, t = 0; for (let i = 0; i < n; i++) { r += noise(x, y, s + i * 13) * w; t += w; x *= 2.03; y *= 2.03; w *= .5; } return r / t; };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)); export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// winding dirt path, x as a function of z. Same maths in the shader below
export const PORTAL = { x: 1.2, z: -15 };
export const pathX = (z) => PORTAL.x - 2.3 * Math.sin((z + 15) * .137) + 1.2 * Math.sin((z + 15) * .037);
const pathSlope = (z) => -2.3 * .137 * Math.cos((z + 15) * .137) + 1.2 * .037 * Math.cos((z + 15) * .037);
export const pathDist = (x, z) => Math.min(Math.abs(x - pathX(z)) / Math.hypot(1, pathSlope(z)) - pathHalf(z), Math.hypot(x - PORTAL.x, z - PORTAL.z) - 2.1);
export const pathHalf = (z) => .85 + .25 * Math.sin(z * .37) + .012 * Math.max(0, z + 6);

function base(x, z) {
  let h = (fractal(x * .02 + 3.1, z * .02 + 7.7, 3, 3) - .5) * 5.2;                                  // rolling
  h += (fractal(x * .075, z * .075, 5, 2) - .5) * .9;                                                // knolls
  h -= smooth(4, -58, z) * 3.4;                                                                      // the land drops away from the viewer
  h += smooth(-12, -60, x) * (9 + 7 * fractal(x * .02, z * .02, 9, 3)) * mix(.55, 1, smooth(20, -30, z)); // forest hill on the left
  h += smooth(34, 120, x) * (6 + 14 * fractal(x * .012 + 9, z * .012, 31, 3));                       // right side hills
  const far = smooth(-78, -210, z); h += far * (5 + 19 * fractal(x * .0095 + 5, z * .0095, 21, 4));   // first ridge
  h += smooth(-230, -380, z) * (15 + 44 * fractal(x * .006 + 2, z * .006, 23, 4));                     // second ridge
  return h;
}
export function height(x, z) {
  const c = base(x, z), d = pathDist(x, z), bg = clamp((Math.hypot(x, z + 10) - 70) / 30);
  const det = c + (fractal(x * .32, z * .32, 67, 2) - .5) * .26 * (1 - bg);
  return mix(c - .07, det, smooth(-.5, .9, d));
}
export const normalAt = (x, z, e = .25) => new THREE.Vector3(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize();

const NZ = { d: null, n: 0 };
export function readNoise(img) { const c = document.createElement('canvas'); c.width = c.height = NZ.n = img.width; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); NZ.d = g.getImageData(0, 0, img.width, img.width).data; }
const nz = (u, v, ch) => { const n = NZ.n, x = (u - Math.floor(u)) * n - .5, y = (1 - (v - Math.floor(v))) * n - .5, i = Math.floor(x), j = Math.floor(y), f = x - i, h = y - j, w = (a) => (a % n + n) % n, q = (a, b) => NZ.d[(w(b) * n + w(a)) * 4 + ch] / 255; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - h) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * h; };
// distance to the drawn edge of the dirt (negative = bare soil), and how much of a grass island this spot is
export function edgeAt(x, z) { const e = pathDist(x, z) + (nz(x * .09, z * .09, 0) - .5) * .9 + (nz(x * .31, z * .31, 1) - .5) * .35 - .01; const isle = smooth(.60, .68, nz(x * .23 + .4, z * .23 + .4, 1) + .10 * nz(x * .9, z * .9, 0)) * smooth(-1.1, -.35, e); return { e, isle }; }
export const RECT = { x: -64, z: -104, s: 132 };
// soft contact shade under trunks, rocks, walls and feet. r = shade
export class Contact {
  constructor(n = 1024) { this.c = document.createElement('canvas'); this.c.width = this.c.height = n; this.n = n; this.g = this.c.getContext('2d', { willReadFrequently: false }); this.g.fillStyle = '#000'; this.g.fillRect(0, 0, n, n); this.g.globalCompositeOperation = 'lighten'; this.tex = new THREE.CanvasTexture(this.c); this.tex.flipY = false; this.tex.colorSpace = THREE.NoColorSpace; this.tex.anisotropy = 4; }
  blob(x, z, r, a = 1, core = .35) { const k = this.n / RECT.s, u = (x - RECT.x) * k, v = (z - RECT.z) * k, R = r * k; const gr = this.g.createRadialGradient(u, v, R * core * .5, u, v, R); const c = Math.round(a * 255); gr.addColorStop(0, `rgb(${c},0,0)`); gr.addColorStop(core, `rgb(${Math.round(c * .72)},0,0)`); gr.addColorStop(1, 'rgb(0,0,0)'); this.g.fillStyle = gr; this.g.beginPath(); this.g.arc(u, v, R, 0, 7); this.g.fill(); this.tex.needsUpdate = true; }
}
export const PATCH = `float patchAt(sampler2D n, vec2 p){ float a=texture(n,p*.021).r, b=texture(n,p*.057+.53).g; return smoothstep(.3,.7,a*.7+b*.3); }`;

export async function terrain(tex, contact, { cells = 230, half = 420, center = [0, -6] } = {}) {
  const n = cells + 1, pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), idx = new Uint32Array(cells * cells * 6), warp = (u) => { const a = Math.abs(u); return Math.sign(u) * (a * .055 + a ** 3.1 * .945) * half; };
  for (let j = 0, k = 0; j < n; j++) { if (busy()) await rest(); for (let i = 0; i < n; i++, k += 3) { const x = warp(i / cells * 2 - 1) + center[0], z = warp(j / cells * 2 - 1) + center[1]; pos[k] = x; pos[k + 1] = height(x, z); pos[k + 2] = z; const e = Math.max(.2, Math.abs(warp((i + 1) / cells * 2 - 1) - warp(i / cells * 2 - 1)) * .5); const q = normalAt(x, z, e); nor[k] = q.x; nor[k + 1] = q.y; nor[k + 2] = q.z; } }
  for (let j = 0, k = 0; j < cells; j++) for (let i = 0; i < cells; i++) { const a = j * n + i; idx.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], k); k += 6; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const m = shader({
    uniforms: { tGrass: { value: tex.grass }, tAccent: { value: tex.accent }, tAccentA: { value: tex.accentA }, tSoil: { value: tex.soil }, tNoise: { value: tex.noise }, tContact: { value: contact.tex }, uRect: { value: new THREE.Vector3(RECT.x, RECT.z, RECT.s) }, uPortal: { value: new THREE.Vector2(PORTAL.x, PORTAL.z) },
      uGrassTint: { value: new THREE.Vector3(1.42, 1.13, .92) }, uPatchDark: { value: new THREE.Vector3(.90, .95, .90) }, uPatchLight: { value: new THREE.Vector3(1.12, 1.10, .85) }, uPatch: { value: .5 }, uPathBase: { value: new THREE.Vector3(.33, .265, .175) }, uPathGrain: { value: .55 }, uEdgeShade: { value: new THREE.Vector3(.78, .76, .68) }, uContactTint: { value: new THREE.Vector3(.50, .60, .56) } },
    vertexShader: `out vec3 vW; out vec3 vN; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${LIGHT}
uniform sampler2D tGrass, tAccent, tAccentA, tSoil, tNoise, tContact; uniform vec3 uRect, uGrassTint, uPatchDark, uPatchLight, uPathBase, uEdgeShade, uContactTint; uniform vec2 uPortal; uniform float uPatch, uPathGrain;
in vec3 vW; in vec3 vN;
${PATCH}
vec2 hash2(vec2 p){ p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
vec4 hex(sampler2D t, vec2 uv){ vec2 dx=dFdx(uv), dy=dFdy(uv); vec2 q=uv*2.3; vec2 s=vec2(q.x-.57735027*q.y,1.15470054*q.y); vec2 b=floor(s), f2=fract(s); float fz=1.-f2.x-f2.y; vec2 v[3]; vec3 w;
  if(fz>0.){ w=vec3(fz,f2.y,f2.x); v[0]=b; v[1]=b+vec2(0,1); v[2]=b+vec2(1,0); } else { w=vec3(-fz,1.-f2.y,1.-f2.x); v[0]=b+1.; v[1]=b+vec2(1,0); v[2]=b+vec2(0,1); }
  vec4 c[3]; for(int k=0;k<3;k++){ vec2 h=hash2(v[k]); float a=h.x*6.2831853, ca=cos(a), sa=sin(a); mat2 r=mat2(ca,sa,-sa,ca); c[k]=textureGrad(t,r*uv+h*17.,r*dx,r*dy); }
  w=pow(w,vec3(7.))*(1.+2.4*vec3(dot(c[0].rgb,vec3(.333)),dot(c[1].rgb,vec3(.333)),dot(c[2].rgb,vec3(.333)))); w/=dot(w,vec3(1.)); return c[0]*w.x+c[1]*w.y+c[2]*w.z; }
float leafEdge(vec2 p){ vec2 g=p/.17, cell=floor(g); float best=2.; for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ vec2 at=cell+vec2(x,y); best=min(best,length(g-at-.1-hash2(at)*.8)); } return (.45-best)*.15; }
float pathX(float z){ return uPortal.x-2.3*sin((z+15.)*.137)+1.2*sin((z+15.)*.037); }
float pathDist(vec2 p){ float s=-2.3*.137*cos((p.y+15.)*.137)+1.2*.037*cos((p.y+15.)*.037); float hw=.85+.25*sin(p.y*.37)+.012*max(0.,p.y+6.); return min(abs(p.x-pathX(p.y))/sqrt(1.+s*s)-hw, length(p-uPortal)-2.1); }
void main(){ vec2 p=vW.xz; float dist=distance(uCam,vW); vec3 n=normalize(vN);
  vec3 a=hex(tGrass,p/2.6).rgb; vec3 a2=hex(tGrass,p/11.+.37).rgb; float far=clamp((dist-14.)/60.,0.,1.); a=mix(a,mix(a,a2,.6),far); a*=uGrassTint;
  float pt=patchAt(tNoise,p); a*=mix(vec3(1.),mix(uPatchDark,uPatchLight,pt),uPatch);
  float n1=texture(tNoise,p*.0063).r, n2=texture(tNoise,p*.031+.31).g; a*=mix(.86,1.13,n1)*mix(.94,1.05,n2);
  // clumps of painted leaves. two layers with different turn and size, chosen by noise, so the 9 m tile never lines up
  vec2 u1=p/9., u2=mat2(.8,.6,-.6,.8)*p/7.3+.37; float pick=smoothstep(.46,.54,texture(tNoise,p*.017+.2).g);
  vec3 ac=mix(texture(tAccent,u1).rgb,texture(tAccent,u2).rgb,pick); float aa=mix(texture(tAccentA,u1).r,texture(tAccentA,u2).r,pick)*(1.-far); a=mix(a,ac*uGrassTint,aa*.85);
  float wob=(texture(tNoise,p*.09).r-.5)*.9+(texture(tNoise,p*.31).g-.5)*.35, e=pathDist(p)+wob+leafEdge(p); float w=max(fwidth(e),.004); float dirt=1.-smoothstep(-w,w,e);
  // islands of grass on the trodden part keep the two grounds related
  float isle=smoothstep(.60,.68,texture(tNoise,p*.23+.4).g+.10*texture(tNoise,p*.9).r)*smoothstep(-1.1,-.35,e); dirt*=1.-isle*.9;
  a*=1.+.09*smoothstep(.08,0.,e)*(1.-dirt)*step(0.,e);
  float tone=texture(tNoise,p*.13+.7).g; vec3 soil=hex(tSoil,p/2.2).rgb*vec3(.66,.655,.60); vec3 path=mix(uPathBase,soil,uPathGrain)*mix(.88,1.10,tone); path*=mix(vec3(1.),uEdgeShade,smoothstep(-.16,-.01,e)); a=mix(a,path,dirt);
  vec2 cu=(p-uRect.xy)/uRect.z; float ct=(cu.x>0.&&cu.y>0.&&cu.x<1.&&cu.y<1.)?texture(tContact,cu).r:0.; a*=mix(vec3(1.),uContactTint,ct);
  float sh=shadowAt(vW,n,1.); float nl=max(dot(n,uSunDir),0.); vec3 c=a*(uSunColor*nl*sh+ambient(n)*(1.-.35*ct)); c*=mix(vec3(1.),uShadowTint,clamp((1.-sh)*1.8,0.,1.));
  c+=(a+.03)*portalLight(vW)*2.2;
  outColor=vec4(aerial(c,vW),1.); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}
