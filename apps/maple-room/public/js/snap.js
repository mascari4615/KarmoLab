// 기간 화면을 그림 한 장으로 저장 (디스코드에 붙이기 좋은 가로 PNG). 화면에 이미 그린 글과 그림을 그대로 읽어 canvas 에 옮김 (서버 0)
// - 친구 칸 (.u-line, 해는 .yr-fr) 과 큰 숫자 넷 (.u-best 또는 .w-tops) 만. 「나」 표시는 빼고 저장
import { $, state } from './core.js';

const W = 1600, PAD = 48, TOP = 150, PANEL = 560, FOOT = 190, GAP = 4;
const font = (px, weight) => `${weight} ${px}px ${getComputedStyle(document.body).fontFamily}`;
const color = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** 보이는 글. 「나」 표시와 화면 읽기용 글은 뺌 */
const textOf = (el) => { if (!el) return ''; const c = el.cloneNode(true); for (const x of c.querySelectorAll?.('.me-tag,.a-sr') ?? []) x.remove(); return c.textContent.trim().replace(/\s+/g, ' '); };
const drawn = (img) => img?.naturalWidth > 0;

/** 폭에 맞게 글자를 줄이고, 그래도 넘치면 끝을 자름 */
function write(c, text, x, y, width, px, weight, ink) {
  let size = px;
  c.fillStyle = ink;
  for (c.font = font(size, weight); size > px * 0.62 && c.measureText(text).width > width; c.font = font(size, weight)) size -= 1;
  let line = text;
  while (line.length > 1 && c.measureText(line).width > width) line = `${line.slice(0, -2).trimEnd()}…`;
  c.fillText(line, x, y);
}
/** 칸을 채우게. px, py = 넘친 만큼에서 보여 줄 자리 (0 ~ 1) */
function cover(c, img, x, y, w, h, px = 0.5, py = 0) {
  const k = Math.max(w / img.naturalWidth, h / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k;
  c.drawImage(img, x + (w - iw) * px, y + (h - ih) * py, iw, ih);
}
const picture = (src) => new Promise((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = src; });

function person(c, li, x, y, w, h, first, field) {
  c.save();
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  if (!field) {
    const back = c.createLinearGradient(0, y, 0, y + h);
    back.addColorStop(0, '#2a2f3c'); back.addColorStop(1, '#171a21');
    c.fillStyle = back; c.fillRect(x, y, w, h);
  }
  const bg = li.querySelector('img.bg'), ch = li.querySelector('img.ch'), av = li.querySelector('.fc .av'), maple = li.classList.contains('g-maple');
  if (drawn(bg)) cover(c, bg, x, y, w, h, maple ? 0.63 : 0.5, maple ? 1 : 0);
  if (drawn(ch)) { const s = Math.min(520, h * 1.05); c.imageSmoothingEnabled = false; c.drawImage(ch, x + (w - s) / 2, y + h - s + 14, s, s); c.imageSmoothingEnabled = true; }
  if (av) {
    const r = Math.min(64, w / 4), cx = x + w / 2, cy = y + h * 0.33, img = av.querySelector('img');
    c.save(); c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fillStyle = color('--surface-3'); c.fill(); c.clip();
    if (drawn(img)) cover(c, img, cx - r, cy - r, r * 2, r * 2);
    else { c.textAlign = 'center'; c.textBaseline = 'middle'; write(c, textOf(av), cx, cy, r * 1.6, r, 700, color('--fg')); }
    c.restore();
  }
  const shade = c.createLinearGradient(0, y + h * 0.4, 0, y + h);
  shade.addColorStop(0, '#0b0d1200'); shade.addColorStop(0.62, '#0b0d12a8'); shade.addColorStop(1, '#0b0d12f2');
  c.fillStyle = shade; c.fillRect(x, y + h * 0.4, w, h * 0.6);
  const small = [...li.querySelectorAll('div small')].map(textOf).filter(Boolean), wide = w - 36, big = first ? 58 : h < 400 ? 34 : 42;
  let at = y + h - 22;
  for (const s of small.reverse()) { write(c, s, x + 20, at, wide, 19, 500, '#ffffffd9'); at -= 27; }
  write(c, textOf(li.querySelector('strong')), x + 20, at, wide, big, 800, first ? color('--acc') : '#fff');
  write(c, textOf(li.querySelector('div>b')), x + 20, at - big - 2, wide, first ? 32 : 25, 750, '#fff');
  c.restore();
}

/** 그림을 그려 canvas 로. 친구 칸이 없으면 null */
export async function snapshot(root) {
  const line = root.querySelector('.u-line,.yr-fr'), list = [...(line?.children ?? [])];
  if (!list.length) return null;
  await document.fonts?.ready;
  const stats = [...root.querySelectorAll('.u-best>div,.w-tops>li')].slice(0, 4), rows = list.length > 7 ? 2 : 1, cols = Math.ceil(list.length / rows), lead = line.classList.contains('lead');
  const ph = rows > 1 ? 380 : PANEL, H = TOP + rows * ph + (rows - 1) * GAP + (stats.length ? FOOT : 0) + 56, el = document.createElement('canvas'), c = el.getContext('2d');
  el.width = W; el.height = H;
  c.fillStyle = color('--bg'); c.fillRect(0, 0, W, H);
  const game = textOf(document.querySelector('#gameSwitch [aria-pressed=true]')), room = [state.room?.name, game].filter(Boolean).join(', ');
  write(c, textOf(root.querySelector('.u-hd h1')), PAD, 104, 900, 78, 850, color('--fg'));
  c.textAlign = 'right';
  write(c, room, W - PAD, 72, 560, 28, 700, color('--fg'));
  write(c, [textOf(root.querySelector('.u-hd p b')), textOf(root.querySelector('.u-hd p small')?.firstChild)].filter(Boolean).join(', '), W - PAD, 108, 560, 21, 500, color('--fg-2'));
  c.textAlign = 'left';
  const field = line.classList.contains('w-field') ? await picture('img/scene/town-hene') : null;
  if (field) { c.save(); c.beginPath(); c.rect(0, TOP, W, ph); c.clip(); cover(c, field, 0, TOP, W, ph, 0.5, 1); c.restore(); }
  let i = 0;
  for (let r = 0; r < rows; r++) {
    const part = list.slice(r * cols, (r + 1) * cols), grow = part.map((_, k) => (lead && rows === 1 && k === 0 ? 1.5 : 1)), sum = grow.reduce((a, b) => a + b, 0), gap = field ? 0 : GAP, room1 = W - gap * (part.length - 1);
    let x = 0;
    for (const [k, li] of part.entries()) { const w = room1 * grow[k] / sum, l = Math.round(x); person(c, li, l, TOP + r * (ph + GAP), Math.round(x + w) - l, ph, lead && i === 0, Boolean(field)); x += w + gap; i++; }
  }
  const y = TOP + rows * ph + (rows - 1) * GAP, each = (W - PAD * 2) / Math.max(1, stats.length);
  stats.forEach((s, k) => {
    const x = PAD + each * k, [label] = [s.querySelector('dt,small')], who = s.querySelector('dd b,a b');
    write(c, textOf(label), x, y + 52, each - 28, 21, 500, color('--fg-2'));
    write(c, textOf(s.querySelector('strong')), x, y + 112, each - 28, 56, 780, color(k ? '--fg' : '--acc'));
    write(c, textOf(who), x, y + 150, each - 28, 21, 600, color('--fg'));
  });
  write(c, 'KarmoGG', PAD, H - 24, 400, 20, 700, color('--fg-3'));
  return el;
}

/** 저장. 되면 true */
export async function saveShot() {
  const el = await snapshot($('home'));
  const blob = el && await new Promise((done) => { el.toBlob(done, 'image/png'); });
  if (!blob) return false;
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = `${[state.room?.name, textOf($('home').querySelector('.u-hd h1'))].filter(Boolean).join(' ').replace(/[\\/:*?"<>|]/g, '')}.png`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10e3);
  return true;
}
