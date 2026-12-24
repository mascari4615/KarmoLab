// Sun shafts (port of VillageShaft.shader) and drifting motes
import * as THREE from 'three';
import { shader, NOISE, rng } from './lib.js';
export function shafts(r0, W, strength = .2, n = 18) {
  const r = rng(77), P = [], A = [], S = [], I = []; for (let i = 0; i < n; i++) { const z = 6 - r() * 46, x = -12.5 - r() * 9 - Math.max(0, -z - 20) * .12, y = W(x, z), L = 9 + r() * 6, w = .5 + r() * .8, o = P.length / 3; for (const [u, v] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { P.push(x, y, z); A.push(u, v); S.push(L, w); } I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(A, 2)); g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 2)); g.setIndex(I);
  const m = shader({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uStrength: { value: strength } },
    vertexShader: `in vec2 aS; uniform vec3 uSunDir, uCam; uniform float uTime; out vec2 vU; out vec2 vN; out float vF; void main(){ vec3 f=position, ax=normalize(uSunDir), tc=uCam-f, sd=normalize(cross(ax,tc)+vec3(1e-4,0.,0.)); float fa=length(cross(ax,normalize(tc))); vec3 w=f+ax*(uv.y*aS.x)+sd*(uv.x*aS.y); vU=uv; vN=vec2(f.x*.71+f.z*.37+uv.x*1.6,uTime*.06); vF=smoothstep(5.,14.,distance(w,uCam))*smoothstep(.15,.6,fa)*clamp(ax.y*3.,0.,1.); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: `${NOISE} uniform vec3 uSunTint; uniform float uStrength; in vec2 vU; in vec2 vN; in float vF; void main(){ float a=1.-abs(vU.x), l=smoothstep(0.,.25,vU.y)*(1.-smoothstep(.45,1.,vU.y)), s=.55+.45*skyNoise(vec2(vN.x*3.,vN.y*4.)); outColor=vec4(vec3(1.,.93,.74)*a*a*l*s*vF*uStrength,0.); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 50; return o;
}
// they start behind the place where characters stand, so none floats across a face
export function motes(r0, W, eye, n = 90) {
  const r = rng(31), P = [], A = [], c = eye || new THREE.Vector3(); for (let i = 0; i < n; i++) { const z = c.z - 8.5 - r() * 22, x = c.x + (r() - .5) * 26; P.push(x, W(x, z) + .25 + r() ** 2.2 * 3.4, z); A.push(r(), r()); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(A, 2));
  const m = shader({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uRes: { value: 720 } },
    vertexShader: `in vec2 aR; uniform float uTime, uRes; out float vA; void main(){ vec3 w=position+vec3(sin(uTime*.31+aR.x*40.)*.5,sin(uTime*.23+aR.y*50.)*.35,cos(uTime*.27+aR.x*30.)*.5); vec4 p=projectionMatrix*viewMatrix*vec4(w,1.); gl_Position=p; gl_PointSize=clamp((.012+.016*aR.y)*uRes*projectionMatrix[1][1]*.5/p.w,uRes*.0016,uRes*.0085); vA=.35+.55*aR.x; }`,
    fragmentShader: `in float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=(1.-smoothstep(.0,1.,d))*vA; outColor=vec4(vec3(1.25,1.2,.95)*a,a*.6); }` });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 55; o.onBeforeRender = (R) => { const t = R.getRenderTarget(); m.uniforms.uRes.value = t ? t.height : 720; }; return o;
}
