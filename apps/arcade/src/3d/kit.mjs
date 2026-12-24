/** 저해상도 3D 의 연장. 그림은 전부 점으로 찍고, 덩어리는 고리를 쌓아 만듦 */
import * as T from './three.mjs';
export { T };
/** 점으로 찍는 그림. 크게 늘려도 뭉개지지 않음 */
export const pix = (w, h, fn) => {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  fn(g, (x, y, col, ww = 1, hh = 1) => { g.fillStyle = col; g.fillRect(x, y, ww, hh); });
  const t = new T.CanvasTexture(cv);
  t.magFilter = T.NearestFilter; t.minFilter = T.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
};
export const stamp = (dot, x, y, rows, pal, flip) => rows.forEach((r, j) => [...r].forEach((ch, i) => { if (pal[ch]) dot(x + (flip ? r.length - 1 - i : i), y + j, pal[ch]); }));
export const mix = (a, b, k) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const A = p(a), B = p(b); return `#${A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('')}`; };
const ramp = (() => { const d = new Uint8Array([150, 150, 205, 255, 255]); const t = new T.DataTexture(d, 5, 1, T.RedFormat); t.minFilter = t.magFilter = T.NearestFilter; t.needsUpdate = true; return t; })();
export const mat = (map, o = {}) => new T.MeshToonMaterial({ map, gradientMap: ramp, side: T.DoubleSide, ...o });
export const mesh = (g, m, p) => { const o = new T.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; if (p) o.position.set(...p); return o; };
/** 고리를 쌓은 몸. rings: [높이, 가로, 앞뒤, 옆으로, 앞으로]. 앞이 u 0.5 */
export const loft = (rings, n = 8, uv) => {
  const P = [], U = [], I = [];
  rings.forEach(([y, rx, rz, cx = 0, cz = 0], j) => {
    for (let i = 0; i <= n; i += 1) {
      const a = (i / n) * Math.PI * 2 - Math.PI;
      const x = Math.sin(a) * rx + cx, z = Math.cos(a) * rz + cz;
      P.push(x, y, z);
      U.push(...(uv ? uv(x, y, z, i / n, j / (rings.length - 1)) : [i / n, 1 - j / (rings.length - 1)]));
    }
  });
  for (let j = 0; j < rings.length - 1; j += 1) for (let i = 0; i < n; i += 1) { const a = j * (n + 1) + i, b = a + n + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(U, 2));
  g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal; // 이음매의 결을 맞춤
  for (let j = 0; j < rings.length; j += 1) { const a = j * (n + 1), b = a + n; const v = new T.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
  return g;
};
/** 머리카락 한 가닥. pts: [x,y,z,너비], 끝으로 갈수록 가늘게. up 은 바깥쪽 */
export const lock = (pts, bulge = 0.05) => {
  const P = [], U = [], I = [];
  pts.forEach(([x, y, z, w], j) => {
    const a = Math.atan2(x, z), tx = Math.cos(a), tz = -Math.sin(a), ox = Math.sin(a), oz = Math.cos(a);
    const v = 1 - j / (pts.length - 1);
    P.push(x - tx * w, y, z - tz * w, x + ox * bulge * (w * 8), y, z + oz * bulge * (w * 8), x + tx * w, y, z + tz * w);
    U.push(0, v, 0.5, v, 1, v);
  });
  for (let j = 0; j < pts.length - 1; j += 1) for (let i = 0; i < 2; i += 1) { const a = j * 3 + i, b = a + 3; I.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
  return g;
};
/** 작은 화면으로 그린 뒤 색 수를 줄이고 점을 섞음. 크기가 다른 화면 여럿을 한 장치로 */
export class Screen {
  constructor() {
    this.r = new T.WebGLRenderer({ antialias: false });
    this.r.setPixelRatio(1);
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = T.BasicShadowMap;
    this.r.autoClear = true;
    this.t = null;
    this.q = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      uniforms: { m: { value: null }, k: { value: [1, 1] } },
      depthTest: false,
      vertexShader: 'varying vec2 v;uniform vec2 k;void main(){v=uv*k;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 v;uniform sampler2D m;
        float b(vec2 p){p=mod(p,2.);return p.x<1.?(p.y<1.?0.:.75):(p.y<1.?.5:.25);}
        void main(){vec3 c=texture2D(m,v).rgb;c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));
          vec2 p=floor(gl_FragCoord.xy);float d=b(floor(p/2.))*.25+b(p);c=floor(c*31.+d*.85+.08)/31.;gl_FragColor=vec4(c,1.);}`,
    }));
    this.qs = new T.Scene();
    this.qs.add(this.q);
    this.qc = new T.Camera();
    this.W = this.H = 0;
  }
  /** w x h 로 그려서 [그림, 원본 x, y] 를 돌려줌 */
  draw(scene, cam, w, h) {
    if (w > this.W || h > this.H) {
      this.W = Math.max(w, this.W);
      this.H = Math.max(h, this.H);
      this.r.setSize(this.W, this.H, false);
      this.t?.dispose();
      this.t = new T.WebGLRenderTarget(this.W, this.H, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, type: T.HalfFloatType });
      this.q.material.uniforms.m.value = this.t.texture;
    }
    if (cam.aspect !== w / h) { cam.aspect = w / h; cam.updateProjectionMatrix(); }
    this.t.viewport.set(0, 0, w, h);
    this.t.scissor.set(0, 0, w, h);
    this.t.scissorTest = true;
    this.r.setRenderTarget(this.t);
    this.r.render(scene, cam);
    this.r.setRenderTarget(null);
    this.r.setViewport(0, 0, w, h);
    this.q.material.uniforms.k.value = [w / this.W, h / this.H];
    this.r.render(this.qs, this.qc);
    return [this.r.domElement, 0, this.H - h];
  }
}
