/** 캔버스에 쓰는 글자. 화면 (app.mjs) 과 게임 그림 (draw.mjs, 3d/play) 이 같이 씀 */
let c;
export const use = (ctx) => { c = ctx; };
export const ctx = () => c;
export const FONT = "'Gothic A1', sans-serif";
export const BTN = ['#e2474f', '#3f86d8', '#35a06a']; // 버튼 셋의 색. 빨강, 파랑, 초록
export const INK = '#2b2036';
export const GOLD = '#ffd84a';
/** 점으로 찍은 글자. 작게 그린 뒤 흐린 가장자리를 버리고 u 배로 키움 */
const words = new Map();
export const forget = () => words.clear(); // 글꼴이 늦게 왔을 때
function dotted(s, px, u, col, weight, rimCol) {
  const key = `${s}|${px}|${u}|${col}|${weight}|${rimCol}`;
  let w = words.get(key);
  if (w) return w;
  if (words.size > 500) words.clear();
  const f = Math.round(px / u);
  const o = Math.max(1, Math.round(f * (rimCol ? 0.07 : 0.085))); // 테두리 두께
  const layer = (paint) => {
    const cv = document.createElement('canvas');
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.font = `${weight} ${f}px ${FONT}`;
    cv.width = Math.ceil(g.measureText(s).width) + o * 4 + 2;
    cv.height = Math.ceil(f * 1.3) + o * 4;
    g.font = `${weight} ${f}px ${FONT}`;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    paint(g, o * 2 + 1, cv.height / 2);
    const d = g.getImageData(0, 0, cv.width, cv.height);
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 105 ? 255 : 0;
    g.putImageData(d, 0, 0);
    return cv;
  };
  const line = (g, x, y, c0, lw) => { g.lineWidth = lw; g.strokeStyle = c0; g.strokeText(s, x, y); };
  const back = layer((g, x, y) => { line(g, x, y + o * 0.7, INK, o * (rimCol ? 4.4 : 2.2)); line(g, x, y, INK, o * (rimCol ? 4.4 : 2.2)); });
  const g = back.getContext('2d');
  if (rimCol) g.drawImage(layer((q, x, y) => line(q, x, y, rimCol, o * 2.4)), 0, 0);
  g.drawImage(layer((q, x, y) => {
    q.fillStyle = col;
    q.fillText(s, x, y);
    // 아래쪽 반은 한 톤 어둡게. 옛 오락기 글자
    q.globalCompositeOperation = 'source-atop';
    q.fillStyle = 'rgba(70,60,190,.16)';
    q.fillRect(0, Math.round(y + f * 0.06), 999, f);
  }), 0, 0);
  w = { cv: back, w: back.width * u, h: back.height * u, pad: (o * 2 + 1) * u };
  words.set(key, w);
  return w;
}
const big = (px) => (px < 24 ? 1 : px < 44 ? 2 : 3);
/** max 를 주면 그 폭 안에. 조금 줄여 보고 그래도 길면 끝을 자름. 긴 이름이 점수를 덮지 않게 */
export function text(s, x, y, px, col = '#fff', align = 'center', weight = 900, max = 0) {
  c.font = `${weight} ${px}px ${FONT}`;
  const w = max && c.measureText(s).width;
  if (w > max) {
    px = Math.max(Math.min(px, 11), px * 0.75, (px * max) / w);
    c.font = `${weight} ${px}px ${FONT}`;
    const cut = [...s];
    while (cut.length > 1 && c.measureText(s).width > max) s = `${(cut.pop(), cut.join('').trim())}..`;
  }
  const u = big(px);
  if (u > 1) {
    const d = dotted(s, Math.round(px), u, col, weight);
    const left = align === 'left' ? x - d.pad : align === 'right' ? x - d.w + d.pad : x - d.w / 2;
    c.save();
    c.imageSmoothingEnabled = false;
    c.drawImage(d.cv, Math.round(left), Math.round(y - d.h / 2 + px * 0.05), d.w, d.h);
    c.restore();
    return;
  }
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = Math.max(2.6, px * 0.21);
  c.strokeStyle = INK;
  c.strokeText(s, x, y + px * 0.05);
  c.fillStyle = col;
  c.fillText(s, x, y + px * 0.05);
}
/** 튀어나오는 큰 글자. 흰 테두리에 어두운 테두리를 한 번 더 */
export function card(s, x, y, px, { col = '#ffd84a', z = 1, rot = 0 } = {}) {
  const d = dotted(s, Math.round(px), Math.max(1, big(px) - (px < 34 ? 1 : 0)), col, 900, /^#f/.test(col) && col.length === 4 ? '#3f8fe0' : '#fff');
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale(z, z);
  c.imageSmoothingEnabled = false;
  c.drawImage(d.cv, -d.w / 2, -d.h / 2, d.w, d.h);
  c.restore();
}
export const RED = '#ff5a5f';
export const pop = (x) => 1 + Math.max(0, 0.12 - x) * 5;
/** 망한 것과 깎인 점수. 어느 게임이든 그림 아래 가운데에 빨간 글자로 */
export const oops = (s, lost, x) => card(lost > 0 ? `${s} -${lost}` : s, 200, 262, 34, { col: RED, z: pop(x), rot: -0.04 });
