// Renderer for the outdoor scene. Game formulas ported from VillageSky.hlsl, ForestTerrain.shader, ForestGrass.shader, OccludableLit.shader, VillageScreenGrade.cs
import * as THREE from 'three';

export const lin = (r, g, b) => { const f = (c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; return new THREE.Vector3(f(r), f(g), f(b)); };
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
// long loops hand the thread back every few milliseconds, so the page keeps answering while the meadow is made:  if (busy()) await rest();
let since = 0; export const busy = () => performance.now() - since > 7; export const rest = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { since = performance.now(); r(); }; c.port2.postMessage(0); });

// noon values of VillageLook + SkyPreset_Default
export const U = {
  uSunDir: { value: v3(-.62, .62, .46).normalize() }, uSunColor: { value: v3(2.02, 1.62, 1.08) }, uSunTint: { value: v3(1, .773, .504) },
  uAmbSky: { value: v3(.60, .75, 1.02) }, uAmbEq: { value: v3(.42, .51, .68) }, uAmbGround: { value: v3(.30, .32, .28) },
  uZenith: { value: v3(.075, .340, .880) }, uHorizon: { value: v3(.33, .70, .93) }, uSkyParams: { value: new THREE.Vector4(1, 1, .04, 1) }, uCloudOffset: { value: new THREE.Vector4(0, 0, .595, .95) }, tBank: { value: null }, uBank: { value: new THREE.Vector4(0, .012, 1.68, .35) }, uBankLit: { value: v3(.93, .90, .84) }, uBankShade: { value: v3(.36, .48, .74) }, uBankMix: { value: new THREE.Vector4(1, .10, 1.2, .16) },
  uTime: { value: 12 }, uWind: { value: new THREE.Vector4(.1, .06, 1.3, 1) },
  uShadowMap: { value: null }, uShadowMatrix: { value: new THREE.Matrix4() }, uShadowInfo: { value: new THREE.Vector4(1 / 2048, 2.2, 1, .0006) }, uShadowTint: { value: v3(.70, .79, .88) },
  uHazeColor: { value: v3(.40, .64, .90) }, uHaze: { value: new THREE.Vector4(60, 460, .46, 1.3) }, uCam: { value: v3(0, 0, 0) }, uCloudShade: { value: new THREE.Vector4(.021, .34, 34, 80) }, uSunny: { value: [new THREE.Vector4(13, -56, 30, 1), new THREE.Vector4(-20, -158, 62, 1)] }, uPortalPos: { value: v3(1.2, 0, -15) }, uPortalCol: { value: v3(.30, .44, .66) }, uPortalR: { value: 3.4 },
};

export const NOISE = `
float skyHash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float skyNoise(vec2 p){ vec2 c=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(skyHash(c),skyHash(c+vec2(1,0)),f.x), mix(skyHash(c+vec2(0,1)),skyHash(c+vec2(1,1)),f.x), f.y); }
float skyFractal(vec2 p, int n){ float s=0., w=.5; for(int i=0;i<n;i++){ s+=skyNoise(p)*w; p=vec2(p.x*1.6+p.y*1.2,-p.x*1.2+p.y*1.6); w*=.5; } return s; }`;

export const SKY = `
uniform vec3 uSunDir, uSunTint, uZenith, uHorizon; uniform vec4 uSkyParams, uCloudOffset; uniform float uTime;
${NOISE}
vec3 skyBase(vec3 d){ float up=clamp(d.y,0.,1.); vec3 s=mix(uHorizon,uZenith,pow(up,.55)); float f=clamp(dot(d,uSunDir),0.,1.); return s+uSunTint*(pow(f,10.)*.06+pow(f,80.)*.22); }
vec4 skyCloud(vec3 d, int n){ if(d.y<.015) return vec4(0.);
  vec2 dir=vec2(d.x,-d.z); vec2 sun=vec2(uSunDir.x,-uSunDir.z);
  vec2 uv=dir/(d.y+.16)*uCloudOffset.w+uCloudOffset.xy+uTime*vec2(.004,.0016);
  float shape=skyFractal(uv,n), big=skyNoise(uv*.42+7.3), t=uCloudOffset.z;
  float dens=smoothstep(t-uSkyParams.z*.5,t+uSkyParams.z*.5,shape*.82+big*.28);
  float ahead=smoothstep(t-.135,t+.145,skyFractal(uv+sun*.16,n)*.82+big*.28);
  float lit=clamp(.62+(dens-ahead)*.9+(.66-shape)*.5,0.,1.);
  vec3 bright=mix(uSunTint,vec3(dot(uSunTint,vec3(.3,.6,.1))),.7)*1.02+.06; vec3 shade=mix(uHorizon,uZenith,.35)*.92;
  float f=clamp(dot(d,uSunDir),0.,1.); vec3 c=mix(shade,bright*uSkyParams.y,lit)+uSunTint*pow(f,14.)*.10;
  return vec4(c,dens*smoothstep(.015,.16,d.y)*.95); }
// a bank of summer cumulus near the horizon, added to the game's sky (baked by cloudbake.js): azimuth, elevation -> direct light, sky light, cover
uniform sampler2D tBank; uniform vec4 uBank, uBankMix; uniform vec3 uBankLit, uBankShade;
vec4 skyBank(vec3 d){ float az=atan(d.x,-d.z), el=asin(clamp(d.y,-1.,1.)); vec2 q=vec2((az-uBank.x+uTime*.0004)/uBank.z+.5,(el-uBank.y)/uBank.w); if(q.y<0.||q.y>1.) return vec4(0.); vec3 b=textureLod(tBank,q,0.).rgb; float t=clamp(b.r*uBankMix.z-uBankMix.w,0.,1.); vec3 c=mix(mix(uBankShade*.82,uBankShade*1.22,b.g),uBankLit,t); c=mix(c,uHorizon*1.12,(1.-smoothstep(0.,.55,q.y))*uBankMix.y*4.); return vec4(c,b.b*uBankMix.x); }
vec3 villageSky(vec3 d,int n){ vec3 s=skyBase(d); s=mix(s,uSunTint*1.6,smoothstep(.9975,.9988,dot(d,uSunDir))); vec4 c=skyCloud(d,n); s=mix(s,c.rgb,c.a); vec4 b=skyBank(d); return mix(s,b.rgb,b.a); }`;

export const LIGHT = `
uniform vec3 uSunDir, uSunColor, uAmbSky, uAmbEq, uAmbGround, uHazeColor, uShadowTint, uCam; uniform vec4 uHaze;
${NOISE}
uniform vec4 uCloudShade; uniform vec4 uSunny[2]; uniform vec3 uPortalPos, uPortalCol; uniform float uPortalR; uniform float uTime;
vec3 portalLight(vec3 w){ vec3 d=w-uPortalPos-vec3(0.,.8,0.); return uPortalCol*exp(-dot(d,d)/(uPortalR*uPortalR)); }
float cloudShade(vec3 w){ float d=distance(w,uCam); vec2 q=w.xz*uCloudShade.x+vec2(uTime*.01,3.7+uTime*.004); float n=skyNoise(q)*.65+skyNoise(q*2.3+4.1)*.35; float s=smoothstep(.40,.58,n); for(int i=0;i<2;i++){ vec2 e=w.xz-uSunny[i].xy; s=max(s,uSunny[i].w*smoothstep(1.,.45,length(e)/uSunny[i].z)); } return mix(1.,mix(uCloudShade.y,1.,s),smoothstep(uCloudShade.z,uCloudShade.w,d)); }
uniform highp sampler2DShadow uShadowMap; uniform mat4 uShadowMatrix; uniform vec4 uShadowInfo;
vec3 ambient(vec3 n){ return n.y>0. ? mix(uAmbEq,uAmbSky,n.y) : mix(uAmbEq,uAmbGround,-n.y); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float shadowAt(vec3 w, vec3 n, float blur){
  vec4 s=uShadowMatrix*vec4(w+n*.03,1.); vec3 c=s.xyz; vec2 e=abs(c.xy-.5); float edge=smoothstep(.5,.46,max(e.x,e.y)); float cs=cloudShade(w); if(edge<=0.||c.z>1.) return cs;
  float r=uShadowInfo.x*uShadowInfo.y*blur, a=ign(gl_FragCoord.xy)*6.2831853, sum=0.;
  for(int i=0;i<TAPS;i++){ float t=(float(i)+.5)/float(TAPS), q=a+float(i)*2.3999632; sum+=texture(uShadowMap,vec3(c.xy+vec2(cos(q),sin(q))*sqrt(t)*r,c.z-uShadowInfo.w)); }
  return cs*mix(1.,sum/float(TAPS),edge*uShadowInfo.z); }
vec3 aerial(vec3 c, vec3 w){ float d=distance(w,uCam); float h=clamp((d-uHaze.x)/(uHaze.y-uHaze.x),0.,1.); h=1.-pow(1.-h,uHaze.w); return mix(c,uHazeColor,h*uHaze.z); }`;

export const WIND = `
uniform vec4 uWind; uniform float uTime;
vec3 wind(vec3 p, float lift){ vec2 dir=normalize(uWind.xy+1e-5); float along=dot(p.xz,dir), t=uTime*uWind.z; float gust=sin(along*.35-t)*.5+.5, fl=sin(dot(p,vec3(3.1,2.3,2.7))+t*3.); return vec3(uWind.x,0.,uWind.y)*((gust*1.3-.3)+fl*.28)*lift*uWind.w; }`;

export const shader = (o) => {
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, ...o, defines: { TAPS: Stage.taps, ...(o.defines || {}) }, uniforms: { ...U, ...(o.uniforms || {}) }, fragmentShader: `layout(location=0) out highp vec4 outColor;\n${o.fragmentShader}` });
  return m;
};

const FS = `out vec2 vUv; void main(){ vUv=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(vUv*2.-1.,0.,1.); }`;
const pass = (frag, uniforms) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms, vertexShader: `precision highp float;\n${FS}`, fragmentShader: `precision highp float; precision highp int; in vec2 vUv; layout(location=0) out vec4 outColor;\n${frag}` });

export class Stage {
  static taps = 12; static fine = true;
  constructor(renderer, { samples = 4, shadowSize = 4096, bloom = .30, half = true } = {}) {
    this.r = renderer;
    this.scene = new THREE.Scene(); this.samples = samples; this.half = half;
    const dt = new THREE.DepthTexture(shadowSize, shadowSize, THREE.UnsignedIntType); dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter;
    this.shadow = new THREE.WebGLRenderTarget(shadowSize, shadowSize, { depthTexture: dt, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.sc = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400); this.shadowSize = shadowSize;
    this.fs = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3))); this.fs.frustumCulled = false; this.fsc = new THREE.Scene(); this.fsc.add(this.fs); this.cam0 = new THREE.Camera();
    const T = () => ({ value: null });
    this.down = pass(`uniform sampler2D t; uniform vec2 px; uniform float knee; void main(){ vec3 c=vec3(0.); float w=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 s=min(texture(t,vUv+vec2(x,y)*px*1.1).rgb,vec3(6.)); float k=(x==0?2.:1.)*(y==0?2.:1.); if(knee>0.){ float l=max(s.r,max(s.g,s.b)); s*=smoothstep(knee,knee+.6,l); } c+=s*k; w+=k; } outColor=vec4(c/w,1.); }`, { t: T(), px: { value: new THREE.Vector2() }, knee: { value: 0 } });
    this.up = pass(`uniform sampler2D t, b; uniform vec2 px; void main(){ vec3 c=vec3(0.); float w=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float k=(x==0?2.:1.)*(y==0?2.:1.); c+=texture(t,vUv+vec2(x,y)*px).rgb*k; w+=k; } outColor=vec4(c/w*.72+texture(b,vUv).rgb*.6,1.); }`, { t: T(), b: T(), px: { value: new THREE.Vector2() } });
    this.grade = { exposure: { value: 1.08 }, contrast: { value: 1.07 }, saturation: { value: .985 }, lawnHue: { value: .02 }, lawnSat: { value: .2 }, shadowTint: { value: v3(.91, .99, 1.13) }, highTint: { value: v3(1.07, 1.03, .93) }, bloom: { value: bloom }, vignette: { value: .06 }, shoulder: { value: .82 }, lawnCut: { value: 0 } };
    this.final = pass(`uniform sampler2D t, b; uniform float exposure, contrast, saturation, lawnHue, lawnSat, bloom, vignette, shoulder, lawnCut; uniform vec3 shadowTint, highTint; uniform vec2 res;
vec3 toLog(vec3 x){ return .244161*log2(5.555556*x+.047996)*.30103+.386036; } // LogC of URP, log10
vec3 toLin(vec3 x){ return (exp2((x-.386036)/.244161*3.321928)-.047996)/5.555556; }
float luma(vec3 c){ return dot(c,vec3(.2126729,.7151522,.0721750)); }
vec3 hsv(vec3 c){ vec4 K=vec4(0.,-1./3.,2./3.,-1.); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)); vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r)); float d=q.x-min(q.w,q.y); return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x); }
vec3 rgb(vec3 c){ vec3 p=abs(fract(c.xxx+vec3(1.,2./3.,1./3.))*6.-3.); return c.z*mix(vec3(1.),clamp(p-1.,0.,1.),c.y); }
float bump(float h){ return h<.14?0.: h<.21? smoothstep(.14,.21,h) : h<.32? mix(1.,.3,smoothstep(.21,.32,h)) : h<.45? .3*(1.-smoothstep(.32,.45,h)) : 0.; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void main(){ vec3 c=max(texture(t,vUv).rgb,0.); c+=texture(b,vUv).rgb*bloom; c*=exposure;
  vec2 q=(vUv-.5)*vec2(1.,1.); c*=1.-vignette*dot(q,q)*3.;
  c=max(toLin((toLog(c)-.4135884)*contrast+.4135884),0.);
  float l=luma(c); float s=1.-smoothstep(0.,.3,l), h=smoothstep(.55,1.,l), m=1.-s-h; c=c*shadowTint*s+c*m+c*highTint*h;
  vec3 k=hsv(c); float g=bump(k.x); k.x+=lawnHue*g; k.y*=1.-lawnSat*g; k.y*=1.-lawnCut*smoothstep(.18,.26,k.x)*(1.-smoothstep(.38,.46,k.x)); c=rgb(k);
  l=luma(c); c=max(mix(vec3(l),c,saturation),0.);
  vec3 x=max(c-shoulder,0.); c=min(c,vec3(shoulder))+(1.-shoulder)*(1.-exp(-x/(1.-shoulder)));
  c=mix(c*12.92,1.055*pow(max(c,1e-6),vec3(1./2.4))-.055,step(.0031308,c)); c+=(ign(gl_FragCoord.xy)-.5)/255.; outColor=vec4(c,1.); }`, { t: T(), b: T(), res: { value: new THREE.Vector2() }, ...this.grade });
    this.casters = []; this.ghosts = []; this.size = [0, 0];
  }
  resize(w, h) {
    if (this.size[0] === w && this.size[1] === h) return; this.size = [w, h]; 
    this.hdr?.dispose(); this.chain?.forEach(t => t.dispose());
    this.hdr = new THREE.WebGLRenderTarget(w, h, { samples: this.samples, type: THREE.HalfFloatType, stencilBuffer: true, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.chain = []; let a = w, b = h; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.chain.push(new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false })); }
    this.ups = this.chain.slice(0, -1).map(t => new THREE.WebGLRenderTarget(t.width, t.height, { type: THREE.HalfFloatType, depthBuffer: false }));
  }
  // cast: object draws into the shadow map with its own depth material
  cast(o, depth) { o.userData.depth = depth || null; if (!this.casters.includes(o)) this.casters.push(o); return o; }
  uncast(o) { const i = this.casters.indexOf(o); if (i >= 0) this.casters.splice(i, 1); }
  shadowPass(center, radius) {
    const d = U.uSunDir.value, up = Math.abs(d.y) > .95 ? v3(1, 0, 0) : v3(0, 1, 0); this.sc.position.copy(center).addScaledVector(d, 160); this.sc.up.copy(up); this.sc.lookAt(center);
    Object.assign(this.sc, { left: -radius, right: radius, top: radius, bottom: -radius, near: 1, far: 340 }); this.sc.updateProjectionMatrix(); this.sc.updateMatrixWorld(true);
    // snap to texels so a moving centre does not shimmer
    U.uShadowMatrix.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(this.sc.projectionMatrix).multiply(this.sc.matrixWorldInverse);
    U.uShadowInfo.value.x = 1 / this.shadowSize; U.uShadowMap.value = null;
    const hide = []; this.scene.traverse(o => { if ((o.isMesh || o.isPoints) && o.visible && !this.casters.includes(o)) { hide.push(o); o.visible = false; } });
    // a hidden parent would hide its children, so meshes are hidden through layers of visibility only when they own no caster
    for (const o of this.casters) { o.userData.keep = o.material; if (o.userData.depth) o.material = o.userData.depth; }
    this.r.setRenderTarget(this.shadow); this.r.setClearColor(0xffffff, 1); this.r.clear(true, true, false); this.r.render(this.scene, this.sc);
    for (const o of this.casters) o.material = o.userData.keep; for (const o of hide) o.visible = true;
    U.uShadowMap.value = this.shadow.depthTexture;
  }
  quad(mat, target) { this.fs.material = mat; this.r.setRenderTarget(target); this.r.render(this.fsc, this.cam0); }
  render(camera, { center, radius = 45, target = null, shadow = true } = {}) {
    const keep = [this.r.autoClear, this.r.toneMapping, this.r.info.autoReset]; this.r.autoClear = true; this.r.toneMapping = THREE.NoToneMapping; this.r.info.autoReset = false;
    this.r.info.reset(); camera.updateMatrixWorld(true); U.uCam.value.copy(camera.position); if (center && shadow) this.shadowPass(center, radius); this.stats = { shadowCalls: this.r.info.render.calls, shadowTris: this.r.info.render.triangles };
    for (const o of this.ghosts) o.visible = false; // ghosts leave their shadow in the picture but not themselves
    this.r.setRenderTarget(this.hdr); this.r.setClearColor(0x000000, 1); this.r.clear(true, true, true); this.r.render(this.scene, camera); for (const o of this.ghosts) o.visible = true; this.stats.calls = this.r.info.render.calls - this.stats.shadowCalls; this.stats.tris = this.r.info.render.triangles - this.stats.shadowTris;
    let src = this.hdr.texture, k = 0; for (const t of this.chain) { this.down.uniforms.t.value = src; this.down.uniforms.px.value.set(1 / (t.width * 2), 1 / (t.height * 2)); this.down.uniforms.knee.value = k === 0 ? .9 : 0; this.quad(this.down, t); src = t.texture; k++; }
    for (let i = this.ups.length - 1; i >= 0; i--) { this.up.uniforms.t.value = src; this.up.uniforms.b.value = this.chain[i].texture; const w = i === this.ups.length - 1 ? this.chain[i + 1] : this.ups[i + 1]; this.up.uniforms.px.value.set(1 / w.width, 1 / w.height); this.quad(this.up, this.ups[i]); src = this.ups[i].texture; }
    this.final.uniforms.t.value = this.hdr.texture; this.final.uniforms.b.value = src; this.final.uniforms.res.value.set(...this.size); this.quad(this.final, target); this.r.setRenderTarget(null); [this.r.autoClear, this.r.toneMapping, this.r.info.autoReset] = keep;
  }
}

export function sky(octaves = 8) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), shader({ side: THREE.BackSide, depthWrite: false, depthTest: true, vertexShader: `out vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`, fragmentShader: `${SKY} in vec3 vD; void main(){ outColor=vec4(villageSky(normalize(vD),${octaves}),1.); }` }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
}
export const rng = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
