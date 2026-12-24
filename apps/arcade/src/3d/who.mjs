import { T, pix, stamp, mix, mat, mesh, loft, lock } from './kit.mjs';
const INK = '#2b2036';
const EYES = {
  open: ['...KKKKKKK..', '.KKKKKKKKKK.', 'KKKhhhhhhhKK', 'KKhhhhhhhhKK', 'K.hWWWhhhh.K', '..hWWWhhhh..', '..hWWWhhhh..', '..hhhhhhhh..', '..hhiiiihh..', '..hiiiiiih..', '..hiiiwwih..', '..hiiwwwwh..', '...iiiwwi...', '....KKKK....'],
  wide: ['..KKKKKKKK..', '.KK......KK.', 'KKssssssssKK', 'K.ssssssss.K', '..ssshhsss..', '..sshhhhss..', '..shhWhhhs..', '..shhhhhhs..', '..sshiihss..', '..ssshhsss..', '..ssssssss..', '...ssssss...', '....KKKK....', '............'],
  shut: ['............', '............', '............', '............', '............', '............', 'K..........K', 'KK........KK', '.KKKKKKKKKK.', '...KKKKKK...', '..K..K..K...', '............', '............', '............'],
  glad: ['............', '............', '............', '....KKKK....', '..KKKKKKKK..', '.KKK....KKK.', 'KKK......KKK', 'KK........KK', 'K..........K', '............', '............', '............', '............', '............'],
  ouch: ['............', '............', 'KKK.........', '.KKKKK......', '...KKKKKK...', '......KKKKK.', '........KKKK', '......KKKKK.', '...KKKKKK...', '.KKKKK......', 'KKK.........', '............', '............', '............'],
  flat: ['............', '............', '............', '............', 'KKKKKKKKKKKK', 'KKKKKKKKKKKK', '..hhhhhhhh..', '..hWWhhhhh..', '..hhhhhhhh..', '..hiiiiiih..', '..hiiwwwih..', '...iiwwi....', '....KKKK....', '............'],
};
const MOUTH = {
  smile: ['K......K', '.KKKKKK.'], o: ['.KKKK.', 'KrrrrK', 'KrrrrK', 'KrRRrK', '.KKKK.'], grin: ['KKKKKKKKKK', 'KwwwwwwwwK', '.KrrrrrrK.', '..KRRRRK..', '...KKKK...'],
  flat: ['KKKKKK'], cat: ['K...K...K', 'K..K.K..K', '.KK...KK.'], wail: ['..KKKKKK..', '.KrrrrrrK.', 'KrrrrrrrrK', 'KrRRRRRRrK', 'KRRRRRRRRK', '.KKKKKKKK.'], wavy: ['.KK...KK..', 'K..K.K..K.', '....K....K'],
};
const faces = new Map();
export const face = (skin, iris, eye, mouth, extra = '') => {
  const id = [skin, iris, eye, mouth, extra].join();
  if (!faces.has(id)) faces.set(id, pix(64, 64, (g, dot) => {
    g.fillStyle = skin; g.fillRect(0, 0, 64, 64);
    const sh = mix(skin, '#d8707a', 0.28);
    dot(0, 0, sh, 64, 20); dot(0, 58, mix(skin, '#d8707a', 0.18), 64, 6); // 앞머리 그늘과 턱 밑
    for (let x = 0; x < 64; x += 2) dot(x, 20, sh);
    const e = EYES[eye], pal = { K: INK, h: mix(iris, INK, 0.45), i: iris, w: mix(iris, '#ffffff', 0.55), W: '#ffffff', s: '#ffffff' };
    stamp(dot, 12, 27, e, pal, false); stamp(dot, 40, 27, e, pal, true);
    if (eye !== 'glad' && eye !== 'shut' && eye !== 'ouch') { dot(14, 24, mix(skin, '#5a3040', 0.55), 8, 1); dot(42, 24, mix(skin, '#5a3040', 0.55), 8, 1); }
    const bl = mix(skin, '#ff6f7d', 0.5);
    for (let i = 0; i < 7; i += 1) for (let j = 0; j < 3; j += 1) if ((i + j) % 2 || j === 1) { dot(8 + i, 43 + j, bl); dot(49 + i, 43 + j, bl); }
    dot(31, 42, sh, 2, 1);
    const m = MOUTH[mouth], w = m[0].length; stamp(dot, Math.round(32 - w / 2), 47, m, { K: '#7a2c3a', r: '#c2434f', R: '#f08a8a', w: '#ffffff' });
    if (extra.includes('sweat')) stamp(dot, 52, 18, ['..b..', '.bbb.', 'bbwbb', 'bwbbb', '.bbb.'], { b: '#7fd0f2', w: '#ffffff' });
    if (extra.includes('tear')) for (const x of [16, 45]) for (let j = 0; j < 20; j += 1) dot(x + (j >> 3) % 2, 38 + j, j % 5 ? '#8fdcff' : '#ffffff', 3, 1);
  }));
  return faces.get(id);
};
const hairTex = (col) => pix(32, 32, (g, dot) => {
  const d = mix(col, '#4a2260', 0.24), l = mix(col, '#ffffff', 0.42), dd = mix(col, '#3a1a50', 0.42);
  dot(0, 0, col, 32, 32);
  for (const [x, y, h] of [[2, 12, 20], [7, 17, 15], [13, 11, 21], [18, 19, 13], [24, 13, 19], [29, 18, 14]]) { dot(x, y, d, 1, h); dot(x + 1, y + 6, d, 1, h - 6); }
  for (const [x, y, h] of [[2, 20, 12], [13, 19, 13], [24, 21, 11]]) dot(x, y, dd, 1, h);
  for (const [x, y, w, h] of [[0, 8, 4, 2], [5, 7, 6, 3], [6, 10, 1, 2], [9, 10, 1, 2], [12, 8, 4, 2], [17, 7, 6, 3], [19, 10, 1, 3], [25, 8, 5, 2], [27, 10, 1, 2]]) dot(x, y, l, w, h);
  dot(0, 29, d, 32, 3);
});
const cloth = (col, fn) => pix(32, 32, (g, dot) => {
  dot(0, 0, col, 32, 32); const d = mix(col, '#2c2450', 0.22);
  for (const [x, y, h] of [[3, 16, 12], [9, 22, 8], [23, 18, 10], [28, 24, 7], [15, 26, 6]]) { dot(x, y, d, 1, h); dot(x + 1, y + 3, d, 1, h - 5); }
  dot(0, 30, d, 32, 2); fn?.(dot, d);
});
/** 이등신 한 명. o: hair, style, iris, skin, top, bottom, ... */
export const person = (o) => {
  const g = new T.Group(), skin = o.skin || '#ffe0cc';
  const hm = mat(hairTex(o.hair)), sk = mat(pix(8, 8, (c, d) => { d(0, 0, skin, 8, 8); d(0, 6, mix(skin, '#d8707a', 0.25), 8, 2); }));
  const top = mat(cloth(o.top, o.topArt)), slv = mat(cloth(o.sleeve || o.top)), bot = mat(cloth(o.bottom, o.botArt)), shoe = mat(cloth(o.shoe || '#ffffff'));
  const part = (p, geo, m, pos, rot) => { const x = mesh(geo, m, pos); if (rot) x.rotation.set(...rot); p.add(x); return x; };
  const hips = new T.Group(); hips.position.y = 0.62; g.add(hips);
  // 몸통
  part(hips, loft([[0, 0.25, 0.19], [0.12, 0.24, 0.18], [0.3, 0.23, 0.17], [0.44, 0.24, 0.16], [0.52, 0.15, 0.12], [0.56, 0.08, 0.08]].reverse(), 10), top);
  if (o.skirt) part(hips, loft([[0.14, 0.24, 0.19], [0.04, 0.31, 0.26], [-0.14, 0.42, 0.36]], 12, (x, y, z, u, v) => [u * 3, 1 - v]), bot);
  else part(hips, loft([[0.1, 0.25, 0.2], [0, 0.27, 0.21], [-0.1, 0.25, 0.2]], 10), bot);
  const limb = (parent, pos, r0, r1, len, m, seg = 7) => { const j = new T.Group(); j.position.set(...pos); parent.add(j); part(j, loft([[0.04, r0 * 0.7, r0 * 0.7], [0, r0, r0], [-len, r1, r1], [-len - 0.02, r1 * 0.6, r1 * 0.6]], seg), m); return j; };
  const legs = [-1, 1].map((s) => {
    const a = limb(hips, [s * 0.125, -0.04, 0], 0.115, 0.095, 0.26, o.skirt || o.shorts ? sk : bot);
    const b = limb(a, [0, -0.26, 0], 0.095, 0.08, 0.2, o.sock ? mat(cloth(o.sock)) : sk);
    part(b, loft([[0.05, 0.09, 0.1, 0, 0.01], [0, 0.11, 0.17, 0, 0.05], [-0.08, 0.115, 0.18, 0, 0.055], [-0.09, 0.08, 0.13, 0, 0.05]], 8), shoe, [0, -0.2, 0]);
    return { a, b };
  });
  const arms = [-1, 1].map((s) => {
    const a = limb(hips, [s * 0.225, 0.43, 0], 0.09, 0.08, 0.2, slv);
    const b = limb(a, [0, -0.2, 0], 0.075, 0.065, 0.16, o.long ? slv : sk);
    part(b, loft([[0.05, 0.05, 0.05], [0, 0.075, 0.07], [-0.07, 0.07, 0.065], [-0.11, 0.03, 0.03]], 7), sk, [0, -0.17, 0]);
    return { a, b };
  });
  // 머리
  const head = new T.Group(); head.position.y = 0.52; hips.add(head);
  const R = [[0, 0.07, 0.07, 0, 0.2], [0.04, 0.2, 0.2, 0, 0.16], [0.14, 0.38, 0.38, 0, 0.07], [0.28, 0.485, 0.48, 0, 0.01], [0.5, 0.52, 0.52], [0.72, 0.5, 0.51], [0.88, 0.38, 0.4], [0.98, 0.2, 0.22], [1.0, 0, 0]];
  const skull = part(head, loft([...R].reverse(), 16, (x, y) => [x / 1.12 + 0.5, y / 1.02]), mat(face(skin, o.iris, 'open', 'smile')));
  skull.receiveShadow = false; // 앞머리 그림자가 얼굴에 얼룩으로 지지 않게
  const at = (y) => { for (let i = 0; i < R.length - 1; i += 1) if (y >= R[i][0] && y <= R[i + 1][0]) { const k = (y - R[i][0]) / (R[i + 1][0] - R[i][0]); return [1, 2, 4].map((q) => (R[i][q] || 0) + ((R[i + 1][q] || 0) - (R[i][q] || 0)) * k); } return [0.1, 0.1, 0.1]; };
  const on = (deg, y, out = 1.1) => { const a = (deg * Math.PI) / 180, [rx, rz, cz] = at(Math.max(0, Math.min(1, y))); return [Math.sin(a) * (rx * out + 0.01), y, Math.cos(a) * (rz * out + 0.01) + cz * (y < 0.2 ? 0.4 : 1)]; };
  // 머리통을 덮는 머리카락. 얼굴 쪽만 비움
  const n = 20, rows = 6, P = [], U = [], I = [];
  for (let j = 0; j <= rows; j += 1) for (let i = 0; i <= n; i += 1) {
    const deg = (i / n) * 360 - 180, f = Math.abs(deg);
    const low = f < 48 ? 0.74 : f < 70 ? 0.74 - ((f - 48) / 22) * 0.5 : 0.24 - ((f - 70) / 110) * (o.nape ?? 0.16);
    const y = 1.07 - (1.07 - low) * Math.pow(j / rows, 0.8);
    const a = (deg * Math.PI) / 180, [rx, rz, cz] = at(Math.max(0, Math.min(0.995, y / 1.07)));
    const k = 1.1 + (j / rows) * (o.puff ?? 0.05);
    P.push(Math.sin(a) * rx * k, y, Math.cos(a) * rz * k + cz * 0.5 - 0.01); U.push((i / n) * 3, 1 - j / rows);
  }
  for (let j = 0; j < rows; j += 1) for (let i = 0; i < n; i += 1) { const a = j * (n + 1) + i, b = a + n + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  const cap = new T.BufferGeometry(); cap.setAttribute('position', new T.Float32BufferAttribute(P, 3)); cap.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); cap.setIndex(I); cap.computeVertexNormals();
  part(head, cap, hm);
  for (const [deg, len, w, sway = 0] of o.bangs) part(head, lock([[...on(deg * 0.55, 0.97, 1.09), w * 0.7], [...on(deg * 0.9, 0.86, 1.15), w], [...on(deg, 0.86 - len * 0.55, 1.17), w * 0.85], [...on(deg + sway, 0.86 - len, 1.12), 0.012]], 0.06), hm);
  for (const [deg, y0, y1, w, out = 1.2] of o.sides || []) part(head, lock([[...on(deg, y0, 1.12), w * 0.8], [...on(deg, y0 + (y1 - y0) * 0.35, out), w], [...on(deg * 0.96, y0 + (y1 - y0) * 0.7, out * 1.02), w * 0.8], [...on(deg * 0.9, y1, out * 0.95), 0.015]], 0.08), hm);
  const tails = [];
  for (const t of o.tails || []) { const j = new T.Group(); j.position.set(...t.at); j.rotation.set(...(t.rot || [0, 0, 0])); head.add(j); part(j, loft(t.rings, 8, (x, y, z, u, v) => [u * 2, 1 - v]), hm); if (t.tie) part(j, loft([[0.05, 0.05, 0.05], [0.02, 0.1, 0.1], [-0.03, 0.1, 0.1], [-0.06, 0.05, 0.05]], 7), mat(cloth(t.tie))); tails.push(j); }
  o.add?.({ head, hips, part, on, hm, cloth, arms });
  return { g, hips, head, legs, arms, tails, skull, face: (e, m, x) => { skull.material.map = face(skin, o.iris, e, m, x); } };
};
