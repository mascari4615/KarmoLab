/**
 * 그림일지 썸네일. canvas 한 장에 배경, 사진, 캐릭터, 굵은 글씨.
 *
 * 글과 고른 재료는 memo `data/journal/` 의 몫, 여기는 그리기만.
 * 난수는 id 에서 나오므로 같은 날은 어디서 그려도 같은 그림. 좌표는 640x360 기준, 실제 크기는 배율로만
 */

export type ThumbKind = 'big' | 'low' | 'cap' | 'bar' | 'cute' | 'many' | 'news' | 'num' | 'still' | 'vol';

export interface ThumbSpec {
  id: string;
  /** 레이아웃 */
  k: ThumbKind;
  /** 글. 한 줄에 한 칸, 많아야 세 줄 */
  t: string[];
  /** 색을 바꿀 부분 (t 안의 낱말) */
  hl?: string;
  /** 캐릭터 */
  c?: string;
  /** 사진 */
  p?: string;
  /** 그림 글자 */
  e?: string;
  /** 큰 숫자 (num, vol) */
  n?: string;
  /** 작은 글 (띠, 부제) */
  g?: string;
  /** 난수 더하기. 다시 그리기 */
  s?: number;
  /** 기간 표지를 조용한 모양으로 (vol) */
  q?: boolean;
}

export interface ThumbCast {
  img: CanvasImageSource;
  /** img 안의 자리 */
  x: number; y: number; w: number; h: number;
  /** 얼굴 가운데와 너비. 칸 크기에 대한 비율 */
  face: [number, number, number];
}

export type ThumbImage = CanvasImageSource & { width: number; height: number };

export interface ThumbAssets {
  cast(id: string): ThumbCast | null;
  picture(ref: string): ThumbImage | null;
  sky(n: number): ThumbImage | null;
}

export const THUMB_W = 640;
export const THUMB_H = 360;
export const THUMB_FONT = 'Galmuri11';
const SANS = 'Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const PIXEL = `${THUMB_FONT}, ${SANS}`;
/** 픽셀 글꼴에서 다른 글자로 읽히는 ㄹ 받침. 길이 긴, 혈이 현, 롤이 몰로 보임 (2026-12-25 글자 126개를 그려서 봄) */
const blurred = (text: string): boolean => [...text].some((ch) => {
  const n = ch.charCodeAt(0) - 0xac00; if (n < 0 || n > 11171 || n % 28 !== 8) return false;
  const first = Math.floor(n / 588); const vowel = Math.floor((n % 588) / 28);
  return vowel === 8 || vowel === 13 || (vowel !== 18 && [0, 1, 15, 18].includes(first));
});
/** 큰 글씨의 글꼴. 한 줄이라도 잘못 읽히면 그 묶음을 두꺼운 고딕으로 */
const loud = (lines: string[]): { font: string; weight: number } => (lines.some(blurred) ? { font: SANS, weight: 900 } : { font: PIXEL, weight: 700 });

type Ctx = CanvasRenderingContext2D;
type Rng = () => number;

function rng(seed: string): Rng {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
const pick = <T>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length) % list.length]!;
const between = (r: Rng, a: number, b: number): number => a + r() * (b - a);

/* 글자색과 뒤 무늬 두 색. 참고 채널의 노랑, 하늘, 연두에 분홍과 주황 */
const INKS = ['#ffd900', '#00f0ff', '#00ff7f', '#ff7ad9', '#ff9d2e'] as const;
const RAYS: readonly [string, string][] = [
  ['#ff4d4d', '#ffb03a'], ['#3b6bff', '#37d0ff'], ['#7a3cff', '#ff5fc8'], ['#0fae7a', '#b9f24a'], ['#ff7a1a', '#ffe14d'], ['#2a2f6b', '#5a4be0'],
];

// ---------------------------------------------------------------- 배경

function cover(ctx: Ctx, img: ThumbImage, x: number, y: number, w: number, h: number, zoom = 1, fy = 0.4): void {
  const s = Math.max(w / img.width, h / img.height) * zoom;
  const sw = w / s; const sh = h / s;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) * fy, sw, sh, x, y, w, h);
}

function rays(ctx: Ctx, cx: number, cy: number, a: string, b: string, n = 14, turn = 0): void {
  ctx.fillStyle = a; ctx.fillRect(0, 0, THUMB_W, THUMB_H);
  ctx.fillStyle = b;
  for (let i = 0; i < n; i++) {
    const p = turn + (i / n) * Math.PI * 2; const q = p + Math.PI / n;
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(p) * 900, cy + Math.sin(p) * 900); ctx.lineTo(cx + Math.cos(q) * 900, cy + Math.sin(q) * 900);
    ctx.fill();
  }
}

/** 만화 집중선. 가장자리에서 가운데로 */
function focusLines(ctx: Ctx, r: Rng, cx: number, cy: number, color: string, hole = 150, n = 90): void {
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const a = (i + r() * 0.8) / n * Math.PI * 2; const w = between(r, 0.006, 0.022); const inner = hole * between(r, 0.85, 1.45);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner * 1.35, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a - w) * 900, cy + Math.sin(a - w) * 900); ctx.lineTo(cx + Math.cos(a + w) * 900, cy + Math.sin(a + w) * 900);
    ctx.fill();
  }
}

function halftone(ctx: Ctx, color: string, from: 'left' | 'right' | 'bottom'): void {
  ctx.fillStyle = color;
  const step = 15;
  for (let y = 0; y <= THUMB_H + step; y += step) for (let x = (y / step) % 2 ? step / 2 : 0; x <= THUMB_W + step; x += step) {
    const t = from === 'bottom' ? y / THUMB_H : from === 'left' ? 1 - x / THUMB_W : x / THUMB_W;
    const rad = Math.max(0, t - 0.35) * 11;
    if (rad > 0.6) { ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill(); }
  }
}

function backdrop(ctx: Ctx, spec: ThumbSpec, a: ThumbAssets, r: Rng, cx: number, cy: number, opts: { blur?: number; dim?: number } = {}): void {
  const pic = spec.p ? a.picture(spec.p) : null;
  const sky = pic ? null : a.sky(Math.floor(r() * 97));
  const roll = r();
  if (pic || (sky && roll < 0.45)) {
    ctx.save();
    ctx.filter = `saturate(1.45) contrast(1.12)${opts.blur ? ` blur(${opts.blur}px)` : ''}`;
    cover(ctx, (pic || sky)!, -14, -14, THUMB_W + 28, THUMB_H + 28, 1.02, pic ? 0.4 : between(r, 0.2, 0.7));
    ctx.restore();
    if (opts.dim) { ctx.fillStyle = `rgba(8,10,24,${opts.dim})`; ctx.fillRect(0, 0, THUMB_W, THUMB_H); }
    return;
  }
  const [x, y] = pick(r, RAYS);
  rays(ctx, cx, cy, x, y, 12 + Math.floor(r() * 7), r() * 3);
  if (roll > 0.72) halftone(ctx, 'rgba(255,255,255,.28)', r() < 0.5 ? 'left' : 'bottom');
}

// ---------------------------------------------------------------- 캐릭터

interface CastOpts { faceW: number; fx: number; fy: number; flip?: boolean; turn?: number; outline?: string; outlineW?: number; glow?: string; filter?: string; alpha?: number }

/** 얼굴이 (fx, fy) 에 faceW 크기로 오게 놓음 */
function castAt(ctx: Ctx, m: ThumbCast, o: CastOpts): void {
  const [cx, cy, fw] = m.face;
  const s = o.faceW / (fw * m.w);
  const w = m.w * s; const h = m.h * s;
  ctx.save();
  ctx.translate(o.fx, o.fy);
  if (o.turn) ctx.rotate(o.turn);
  if (o.flip) ctx.scale(-1, 1);
  if (o.alpha != null) ctx.globalAlpha = o.alpha;
  const put = (): void => ctx.drawImage(m.img, m.x, m.y, m.w, m.h, -cx * w, -cy * h, w, h);
  if (o.outline) {
    // 그림자로 두른 굵은 테두리. 흐림 0 인 그림자를 여덟 방향으로
    ctx.save();
    const k = (o.outlineW ?? 5) * (ctx.getTransform().d || 1);
    ctx.shadowColor = o.outline; ctx.shadowBlur = 0;
    for (let i = 0; i < 12; i++) { ctx.shadowOffsetX = Math.cos(i / 12 * Math.PI * 2) * k; ctx.shadowOffsetY = Math.sin(i / 12 * Math.PI * 2) * k; put(); }
    ctx.restore();
  }
  if (o.glow) { ctx.save(); ctx.shadowColor = o.glow; ctx.shadowBlur = 34 * (ctx.getTransform().d || 1); put(); put(); ctx.restore(); }
  if (o.filter) ctx.filter = o.filter;
  put();
  ctx.restore();
  // 띠 아래처럼 밀어 놓고 그린 것은 민 만큼 더해서
  const at = ctx.getTransform();
  marks.push({ x: o.fx - o.faceW / 2 + at.e / at.a, y: o.fy - o.faceW * 0.6 + at.f / at.d, w: o.faceW, h: o.faceW * 1.15, k: 0.4 });
}
/** 글 위로 턱까지 보이게 얼굴을 올리고, 그래도 모자라면 줄임. top 은 글 윗선 */
function above(o: CastOpts, top: number): CastOpts {
  const chin = top - 6; const faceW = Math.min(o.faceW, chin / 1.1);
  return { ...o, faceW, fy: Math.min(o.fy, chin - faceW * 0.56) };
}

// ---------------------------------------------------------------- 글

interface TextOpts { font: string; weight?: number; size: number; max: number; ink: string; hl?: string | undefined; hlInk?: string; edge?: string; edgeW?: number; rim?: string; rimW?: number; align?: CanvasTextAlign; gap?: number; squash?: number }

const fontOf = (o: { font: string; weight?: number }, size: number): string => `${o.weight ?? 700} ${size}px ${o.font}`;

/** 가장 긴 줄이 max 안에 들어오는 크기 */
function fit(ctx: Ctx, lines: string[], o: TextOpts): number {
  ctx.font = fontOf(o, 100);
  const widest = Math.max(1, ...lines.map((l) => ctx.measureText(l).width));
  return Math.min(o.size, (o.max / widest) * 100);
}

/** 한 줄. 두꺼운 테두리를 먼저 다 긋고 글자를 얹음 */
function lineOf(ctx: Ctx, text: string, x: number, y: number, size: number, o: TextOpts): void {
  ctx.font = fontOf(o, size);
  ctx.textBaseline = 'alphabetic'; ctx.lineJoin = o.font === PIXEL ? 'miter' : 'round'; ctx.miterLimit = 2;
  const w = ctx.measureText(text).width;
  const left = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
  ctx.textAlign = 'left';
  const edge = o.edgeW ?? size * 0.24;
  if (o.rim) { ctx.strokeStyle = o.rim; ctx.lineWidth = edge + (o.rimW ?? size * 0.14); ctx.strokeText(text, left, y); }
  ctx.strokeStyle = o.edge ?? '#000'; ctx.lineWidth = edge; ctx.strokeText(text, left, y);
  const at = o.hl ? text.indexOf(o.hl) : -1;
  if (at < 0) { ctx.fillStyle = o.ink; ctx.fillText(text, left, y); return; }
  const parts: [string, string][] = [[text.slice(0, at), o.ink], [o.hl!, o.hlInk ?? o.ink], [text.slice(at + o.hl!.length), o.ink]];
  let cx = left;
  for (const [part, ink] of parts) { if (!part) continue; ctx.fillStyle = ink; ctx.fillText(part, cx, y); cx += ctx.measureText(part).width; }
}

/** k 는 가리면 아까운 정도. 글과 얼굴이 1 */
export interface Box { x: number; y: number; w: number; h: number; k?: number }
/** 이번 그림에서 글, 얼굴, 사진이 차지한 자리. 날짜 딱지가 피하는 데 씀 */
let marks: Box[] = [];
/** 기운 글의 바깥 네모. (x, y) 를 축으로 돌림 */
function turned(b: Box, x: number, y: number, a: number): Box {
  const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([px, py]) => { const dx = px! - x; const dy = py! - y; return [x + dx * Math.cos(a) - dy * Math.sin(a), y + dx * Math.sin(a) + dy * Math.cos(a)] as const; });
  const left = Math.min(...pts.map((v) => v[0])); const top = Math.min(...pts.map((v) => v[1]));
  return { x: left, y: top, w: Math.max(...pts.map((v) => v[0])) - left, h: Math.max(...pts.map((v) => v[1])) - top };
}
/** 딱지를 놓을 구석. 0 오른쪽 아래, 1 오른쪽 위, 2 왼쪽 아래, 3 왼쪽 위, 4 오른쪽 가운데, 5 왼쪽 가운데. 글과 얼굴을 가장 덜 가리는 쪽, 같으면 앞 번호. w 와 h 는 640x360 기준 */
export function freeCorner(list: Box[], width: number, height: number): number {
  // 글 끝에 바로 붙지 않게 조금 크게 잼
  const w = width + 26; const h = height + 10;
  const spots: Array<[number, number]> = [[THUMB_W - w, THUMB_H - h], [THUMB_W - w, 0], [0, THUMB_H - h], [0, 0], [THUMB_W - w, (THUMB_H - h) / 2], [0, (THUMB_H - h) / 2]];
  const cost = spots.map(([x, y]) => list.reduce((sum, b) => sum + (b.k ?? 1) * Math.max(0, Math.min(x + w, b.x + b.w) - Math.max(x, b.x)) * Math.max(0, Math.min(y + h, b.y + b.h) - Math.max(y, b.y)), 0));
  return cost.findIndex((c) => c <= Math.min(...cost) + 40);
}

type BlockOpts = TextOpts & { turn?: number; each?: boolean };
/** 여러 줄. (x, y) 는 묶음의 세로 가운데. 돌려주는 값은 묶음이 차지한 자리. dry 면 재기만 */
function block(ctx: Ctx, lines: string[], x: number, y: number, o: BlockOpts, dry = false): Box {
  const sizes = o.each ? lines.map((l) => fit(ctx, [l], o)) : lines.map(() => fit(ctx, lines, o));
  const gap = o.gap ?? 0.16;
  const heights = sizes.map((s) => s * (1 + gap));
  const total = heights.reduce((s, h) => s + h, 0);
  const wide = Math.max(0, ...lines.map((l, i) => { ctx.font = fontOf(o, sizes[i]!); return ctx.measureText(l).width; }));
  // 기울어도 화면 밖으로 안 나가게
  const lean = Math.abs(o.turn || 0) * wide * 0.5 + (o.edgeW ?? 0) * 0.3;
  y = Math.max(total / 2 + lean, Math.min(THUMB_H - 4 - total / 2 - lean, y));
  if (dry) return { x, y: y - total / 2 - lean - (o.edgeW ?? 0) / 2, w: wide, h: total };
  ctx.save();
  ctx.translate(x, y);
  if (o.turn) ctx.rotate(o.turn);
  let top = -total / 2;
  const at: number[] = [];
  lines.forEach((_, i) => { at.push(top + sizes[i]! * 0.92); top += heights[i]!; });
  // 뒤 줄의 테두리가 앞 줄 글자를 덮지 않게 테두리만 먼저
  lines.forEach((l, i) => lineOf(ctx, l, 0, at[i]!, sizes[i]!, { ...o, hl: undefined }));
  lines.forEach((l, i) => lineOf(ctx, l, 0, at[i]!, sizes[i]!, { ...o, rim: undefined }));
  ctx.restore();
  const left = o.align === 'center' ? x - wide / 2 : o.align === 'right' ? x - wide : x;
  const box = { x: left, y: y - total / 2, w: wide, h: total };
  // 줄마다 폭이 다르면 (each) 줄마다 따로
  lines.forEach((l, i) => { ctx.font = fontOf(o, sizes[i]!); const w = ctx.measureText(l).width; const lx = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x; marks.push(turned({ x: lx, y: y + at[i]! - sizes[i]! * 0.92, w, h: heights[i]! }, x, y, o.turn || 0)); });
  return box;
}

/** 글과 얼굴을 가장 덜 가리는 구석 */
function corner(r: Rng, size: number, text: Box, face?: { x: number; y: number; w: number }): [number, number] {
  const spots: [number, number][] = [[72, 66], [568, 66], [72, 292], [568, 292], [320, 60], [320, 300]];
  const over = (cx: number, cy: number, b: Box): number => {
    const w = Math.min(cx + size / 2, b.x + b.w) - Math.max(cx - size / 2, b.x); const h = Math.min(cy + size / 2, b.y + b.h) - Math.max(cy - size / 2, b.y);
    return w > 0 && h > 0 ? w * h : 0;
  };
  const cost = spots.map(([x, y]) => 3 * over(x, y, text) + (face ? 2 * over(x, y, { x: face.x - face.w / 2, y: face.y - face.w / 2, w: face.w, h: face.w * 1.1 }) : 0) + r() * 60);
  const [x, y] = spots[cost.indexOf(Math.min(...cost))]!;
  return [x + between(r, -8, 8), y + between(r, -6, 6)];
}

/** 빨간 동그라미와 화살표. 손으로 그은 듯 처음과 끝이 어긋남 */
function circleMark(ctx: Ctx, r: Rng, x: number, y: number, rx: number, ry: number): void {
  const from = between(r, -0.9, -0.5); const drift = between(r, 0.05, 0.09);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(between(r, -0.2, 0.2));
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const a = from + (i / 60) * (Math.PI * 2 + 0.55); const k = 1 - drift + (i / 60) * drift * 2;
    const px = Math.cos(a) * rx * k; const py = Math.sin(a) * ry * k;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [ink, w] of [['#fff', 15], ['#ff1f2d', 9]] as const) { ctx.strokeStyle = ink; ctx.lineWidth = w; ctx.stroke(); }
  ctx.restore();
}
function arrowMark(ctx: Ctx, x0: number, y0: number, x1: number, y1: number): void {
  const a = Math.atan2(y1 - y0, x1 - x0); const len = Math.hypot(x1 - x0, y1 - y0);
  ctx.save(); ctx.translate(x0, y0); ctx.rotate(a);
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(len - 42, -13); ctx.lineTo(len - 46, -34); ctx.lineTo(len, 0); ctx.lineTo(len - 46, 34); ctx.lineTo(len - 42, 13); ctx.lineTo(0, 9); ctx.closePath();
  ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 9; ctx.stroke(); ctx.fillStyle = '#ff1f2d'; ctx.fill();
  ctx.restore();
}

function emoji(ctx: Ctx, text: string, x: number, y: number, size: number, turn = 0): void {
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn);
  ctx.font = `${size}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 5 * ctx.getTransform().a; ctx.shadowOffsetY = 5 * Math.abs(ctx.getTransform().d);
  ctx.fillStyle = '#000'; ctx.fillText(text, 0, 0);
  ctx.restore();
}

function sticker(ctx: Ctx, img: ThumbImage, x: number, y: number, w: number, h: number, turn: number): void {
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn);
  ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 14 * ctx.getTransform().a; ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#fff'; ctx.fillRect(-w / 2 - 7, -h / 2 - 7, w + 14, h + 14);
  ctx.shadowColor = 'transparent';
  cover(ctx, img, -w / 2, -h / 2, w, h);
  ctx.restore();
  marks.push({ x: x - w / 2, y: y - h / 2, w, h, k: 0.4 });
}

const vignette = (ctx: Ctx, strength: number): void => {
  const g = ctx.createRadialGradient(THUMB_W / 2, THUMB_H / 2, 120, THUMB_W / 2, THUMB_H / 2, 420);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, THUMB_W, THUMB_H);
};

// ---------------------------------------------------------------- 레이아웃

type Draw = (ctx: Ctx, s: ThumbSpec, a: ThumbAssets, r: Rng) => void;

/** 큰 얼굴 한쪽, 큰 글씨 반대쪽 */
const big: Draw = (ctx, s, a, r) => {
  const left = r() < 0.5;
  const fx = left ? between(r, 140, 168) : between(r, 472, 500);
  const fy = between(r, 142, 165);
  const m = s.c ? a.cast(s.c) : null;
  const pic = s.p ? a.picture(s.p) : null;
  // 사진이 있으면 배경은 흐리게 깔고 사진은 따로 붙임
  backdrop(ctx, s, a, r, m ? fx : THUMB_W / 2, 170, pic ? { blur: 7, dim: 0.2 } : {});
  if (!pic && r() < 0.55) focusLines(ctx, r, m ? fx : THUMB_W / 2, 170, r() < 0.7 ? 'rgba(255,255,255,.8)' : 'rgba(0,0,0,.75)');
  const px = left ? 452 : 188;
  if (pic) sticker(ctx, pic, px, 112, 304, 171, between(r, -0.06, 0.06));
  const faceW = pic ? 128 : between(r, 150, 180);
  if (m) castAt(ctx, m, { faceW, fx, fy, flip: r() < 0.35, turn: between(r, -0.09, 0.09), outline: '#fff', outlineW: 4 });
  const mark = r();
  if (m && !pic && mark < 0.16) circleMark(ctx, r, fx, fy, faceW * 0.66, faceW * 0.72);
  if (pic && mark < 0.5) arrowMark(ctx, left ? 215 : 425, 215, left ? 300 : 340, 150);
  const ink = pick(r, INKS);
  const n = s.t.length;
  const box = block(ctx, s.t, left ? 628 : 12, pic ? 272 : n > 2 ? 180 : 215, {
    size: pic ? 74 : n > 2 ? 90 : 96, max: m ? 408 : 600, ink: s.hl ? '#fff' : ink, hl: s.hl, hlInk: ink, align: left ? 'right' : 'left', turn: between(r, -0.075, 0.045), edgeW: 22, each: !!pic, ...loud(s.t),
  });
  if (s.e) { const [ex, ey] = corner(r, 80, box, m ? { x: fx, y: fy, w: faceW } : undefined); emoji(ctx, s.e, ex, ey, 78, between(r, -0.35, 0.35)); }
};

/** 가운데 큰 얼굴, 아래를 가로지르는 글씨 */
const low: Draw = (ctx, s, a, r) => {
  const n = s.t.length;
  backdrop(ctx, s, a, r, 320, 130);
  const m = s.c ? a.cast(s.c) : null;
  if (r() < 0.6) focusLines(ctx, r, 320, 130, 'rgba(0,0,0,.7)', 165);
  const faceW = n > 1 ? between(r, 142, 160) : between(r, 180, 210);
  const fx = between(r, 290, 350); const fy = n > 1 ? between(r, 96, 106) : between(r, 126, 142);
  const face: CastOpts | null = m && { faceW, fx, fy, flip: r() < 0.5, turn: between(r, -0.1, 0.1), glow: pick(r, ['#ff3b3b', '#fff', '#ffe14d']) };
  const ink = pick(r, INKS); const y = n > 1 ? 280 : 298;
  const say: BlockOpts = { ...loud(s.t), size: n > 1 ? 74 : 112, max: 606, ink: n > 1 ? '#fff' : ink, hl: s.hl ?? (n > 1 ? s.t[n - 1] : undefined), hlInk: ink, align: 'center', turn: between(r, -0.035, 0.035), edgeW: 22, each: n > 1 };
  if (m && face) castAt(ctx, m, above(face, block(ctx, s.t, 320, y, say, true).y));
  block(ctx, s.t, 320, y, say);
  if (s.e) { emoji(ctx, s.e, between(r, 62, 104), between(r, 70, 120), 82, -0.25); emoji(ctx, s.e, between(r, 536, 578), between(r, 70, 120), 82, 0.25); }
};

/** 짤방 자막. 사진이나 배경 위 아래쪽 흰 글씨 */
const cap: Draw = (ctx, s, a, r) => {
  backdrop(ctx, s, a, r, 320, 150);
  const pic = s.p ? a.picture(s.p) : null;
  const m = s.c ? a.cast(s.c) : null;
  const n = s.t.length; const y = n > 1 ? 286 : 312;
  const say: BlockOpts = { font: SANS, weight: 900, size: n > 1 ? 52 : 62, max: 600, ink: '#fff', hl: s.hl, hlInk: '#ffe14d', align: 'center', edgeW: 14, gap: 0.1 };
  if (m) castAt(ctx, m, pic
    ? { faceW: 105, fx: r() < 0.5 ? 92 : 548, fy: 150, flip: r() < 0.5, outline: '#fff', outlineW: 4 }
    : above({ faceW: between(r, 190, 230), fx: between(r, 280, 360), fy: 150, flip: r() < 0.5, turn: between(r, -0.05, 0.05) }, block(ctx, s.t, 320, y, say, true).y));
  if (s.g) block(ctx, [s.g], 320, 36, { font: SANS, weight: 800, size: 38, max: 606, ink: '#ffe14d', align: 'center', edgeW: 11 });
  block(ctx, s.t, 320, y, say);
};

/** 위 검은 띠에 두 줄, 아래 그림. 짧은 영상 화면 꼴 */
const bar: Draw = (ctx, s, a, r) => {
  const top = s.t.length > 1 ? 138 : 92;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, THUMB_W, THUMB_H);
  ctx.save(); ctx.beginPath(); ctx.rect(0, top, THUMB_W, THUMB_H - top); ctx.clip(); ctx.translate(0, top * 0.55);
  backdrop(ctx, s, a, r, 320, 180);
  const pic = s.p ? a.picture(s.p) : null;
  const m = s.c ? a.cast(s.c) : null;
  if (m) castAt(ctx, m, pic
    ? { faceW: 96, fx: r() < 0.5 ? 96 : 544, fy: 150, flip: r() < 0.5, outline: '#fff', outlineW: 4 }
    : { faceW: 160, fx: between(r, 260, 380), fy: 150, flip: r() < 0.5 });
  ctx.restore();
  const [one = '', ...rest] = s.t;
  if (rest.length) {
    block(ctx, [one], 320, 36, { font: SANS, weight: 800, size: 44, max: 600, ink: '#fff', align: 'center', edgeW: 0.01 });
    block(ctx, [rest.join(' ')], 320, 95, { font: SANS, weight: 900, size: 62, max: 612, ink: '#ffea00', align: 'center', edgeW: 0.01 });
  } else block(ctx, [one], 320, 46, { font: SANS, weight: 900, size: 62, max: 612, ink: '#ffea00', align: 'center', edgeW: 0.01 });
  if (s.g) block(ctx, [s.g], 320, 332, { font: SANS, weight: 800, size: 30, max: 600, ink: '#fff', align: 'center', edgeW: 9 });
};

/** 분홍 꾸밈 */
const cute: Draw = (ctx, s, a, r) => {
  const g = ctx.createLinearGradient(0, 0, THUMB_W, THUMB_H);
  g.addColorStop(0, '#ffe3f3'); g.addColorStop(0.5, '#ffc4e6'); g.addColorStop(1, '#d9c8ff');
  ctx.fillStyle = g; ctx.fillRect(0, 0, THUMB_W, THUMB_H);
  halftone(ctx, 'rgba(255,255,255,.65)', 'left');
  const pic = s.p ? a.picture(s.p) : null;
  if (pic) sticker(ctx, pic, 480, 180, 290, 200, 0.07);
  const m = s.c ? a.cast(s.c) : null;
  if (m) castAt(ctx, m, { faceW: pic ? 110 : 165, fx: pic ? 575 : 480, fy: pic ? 230 : 160, flip: true, outline: '#fff', outlineW: 6 });
  const bits = [s.e || '💖', '✨', '🎀', '⭐', '💕'];
  for (let i = 0; i < 7; i++) emoji(ctx, bits[i % bits.length]!, between(r, 20, 620), i % 2 ? between(r, 14, 60) : between(r, 300, 346), between(r, 26, 54), between(r, -0.5, 0.5));
  block(ctx, s.t, 24, 184, { font: SANS, weight: 900, size: 74, max: pic ? 330 : 350, ink: '#fff', hl: s.hl, hlInk: '#fff06b', align: 'left', edge: '#ff5fb7', edgeW: 16, rim: '#fff', rimW: 9, gap: 0.24, each: true });
};

/** 같은 캐릭터 여럿을 색만 바꿔 한 줄로 */
const many: Draw = (ctx, s, a, r) => {
  backdrop(ctx, s, a, r, 320, 120);
  const m = s.c ? a.cast(s.c) : null;
  const n = 5;
  const lift = Array.from({ length: n }, () => between(r, -6, 6));
  const ink = pick(r, INKS); const y = s.t.length > 1 ? 280 : 300;
  const say: BlockOpts = { ...loud(s.t), size: s.t.length > 1 ? 74 : 104, max: 608, ink: '#fff', hl: s.hl ?? s.t[s.t.length - 1], hlInk: ink, align: 'center', turn: between(r, -0.04, 0.04), edgeW: 22, each: true };
  const top = block(ctx, s.t, 320, y, say, true).y;
  if (m) lift.forEach((up, i) => castAt(ctx, m, above({ faceW: 104, fx: 70 + i * 125, fy: 150 + (i % 2 ? 26 : 0) + up, flip: i % 2 === 1, turn: (i % 2 ? 1 : -1) * 0.13, outline: '#fff', outlineW: 3, filter: `hue-rotate(${Math.round(i * 72)}deg) saturate(1.9)` }, top - (i % 2 ? 0 : 22))));
  block(ctx, s.t, 320, y, say);
};

/** 속보 띠 */
const news: Draw = (ctx, s, a, r) => {
  // 같은 사진을 앞에 한 번 더 붙이므로 뒤는 흐리게
  backdrop(ctx, s, a, r, 420, 150, s.p ? { blur: 8, dim: 0.2 } : { dim: 0.15 });
  const m = s.c ? a.cast(s.c) : null;
  if (m) castAt(ctx, m, { faceW: 150, fx: between(r, 430, 500), fy: 135, flip: r() < 0.5 });
  const pic = s.p ? a.picture(s.p) : null;
  if (pic) sticker(ctx, pic, 168, 122, 270, 168, -0.03);
  const [head = '', ...rest] = s.t;
  const under = rest.length ? 44 : 14; const y = THUMB_H - under - 88;
  ctx.fillStyle = '#d3101c'; ctx.fillRect(0, y - 42, 122, 44);
  block(ctx, [s.g || '속보'], 61, y - 20, { font: SANS, weight: 900, size: 32, max: 104, ink: '#fff', align: 'center', edgeW: 0.01 });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, y, THUMB_W, 88);
  ctx.fillStyle = '#10357f'; ctx.fillRect(0, y + 88, THUMB_W, under);
  block(ctx, [head], 20, y + 45, { font: SANS, weight: 900, size: 58, max: 600, ink: '#0b0f1e', hl: s.hl, hlInk: '#d3101c', align: 'left', edgeW: 0.01 });
  if (rest.length) block(ctx, [rest.join(' ')], 20, y + 110, { font: SANS, weight: 700, size: 30, max: 600, ink: '#fff', align: 'left', edgeW: 0.01 });
};

/** 큰 숫자 */
const num: Draw = (ctx, s, a, r) => {
  const right = r() < 0.5;
  backdrop(ctx, s, a, r, right ? 170 : 470, 150);
  const m = s.c ? a.cast(s.c) : null;
  if (m) castAt(ctx, m, { faceW: between(r, 150, 180), fx: right ? 160 : 480, fy: 150, flip: r() < 0.4, turn: between(r, -0.08, 0.08), outline: '#fff', outlineW: 4 });
  const ink = pick(r, INKS);
  const x = right ? 624 : 16; const align = right ? 'right' : 'left';
  const two = s.t.length > 1;
  block(ctx, [s.n || ''], x, two ? 128 : 150, { font: PIXEL, size: two ? 186 : 210, max: 400, ink, align, turn: -0.05, edgeW: 34 });
  block(ctx, s.t, x, two ? 282 : 300, { ...loud(s.t), size: two ? 58 : 66, max: 540, ink: two ? '#fff' : ink, align, turn: -0.02, edgeW: 20, each: true });
};

/** 가라앉은 날. 영화 자막처럼 */
const still: Draw = (ctx, s, a, r) => {
  const img = (s.p ? a.picture(s.p) : null) || a.sky(Math.floor(r() * 97));
  if (img) { ctx.save(); ctx.filter = 'saturate(.78) brightness(.8)'; cover(ctx, img, 0, 0, THUMB_W, THUMB_H, 1.02, between(r, 0.2, 0.6)); ctx.restore(); }
  else { ctx.fillStyle = '#2a3346'; ctx.fillRect(0, 0, THUMB_W, THUMB_H); }
  const m = s.c ? a.cast(s.c) : null;
  if (m) castAt(ctx, m, { faceW: 74, fx: between(r, 420, 520), fy: 170, flip: r() < 0.5, filter: 'brightness(.82) saturate(.8)' });
  vignette(ctx, 0.45);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, THUMB_W, 36); ctx.fillRect(0, THUMB_H - 36, THUMB_W, 36);
  block(ctx, s.t, 320, s.t.length > 1 ? 256 : 286, { font: SANS, weight: 700, size: 46, max: 600, ink: '#fff', align: 'center', edge: 'rgba(0,0,0,.85)', edgeW: 8, gap: 0.2 });
};

/** 조용한 기간 표지. 떠나보낸 날이 있는 달. 바래고 어두운 사진에 흰 숫자 */
function hush(ctx: Ctx, s: ThumbSpec, a: ThumbAssets, r: Rng, pic: ThumbImage | null, m: ThumbCast | null): void {
  const img = pic || a.sky(Math.floor(r() * 97));
  if (img) { ctx.save(); ctx.filter = `saturate(.7) brightness(.72)${pic ? ' blur(5px)' : ''}`; cover(ctx, img, -8, -8, THUMB_W + 16, THUMB_H + 16, 1.02, between(r, 0.2, 0.6)); ctx.restore(); }
  else { ctx.fillStyle = '#2a3346'; ctx.fillRect(0, 0, THUMB_W, THUMB_H); }
  if (m) castAt(ctx, m, { faceW: 104, fx: 150, fy: 150, filter: 'brightness(.85) saturate(.8)' });
  vignette(ctx, 0.45);
  block(ctx, [s.n || ''], 616, s.g ? 158 : 146, { font: SANS, weight: 900, size: 170, max: 340, ink: '#fff', align: 'right', edgeW: 0.01 });
  if (s.g) block(ctx, [s.g], 612, 44, { font: SANS, weight: 800, size: 32, max: 300, ink: '#fff', align: 'right', edgeW: 0.01 });
  if (s.t.length) block(ctx, s.t, 320, 306, { font: SANS, weight: 700, size: 46, max: 600, ink: '#fff', align: 'center', edge: 'rgba(0,0,0,.85)', edgeW: 8 });
}

/** 기간 표지. 큰 숫자, 그 기간의 한마디, 뒤에 사진과 캐릭터. p 와 c 는 | 로 여럿 */
const vol: Draw = (ctx, s, a, r) => {
  const pics = (s.p || '').split('|').map((p) => (p ? a.picture(p) : null)).filter((p): p is ThumbImage => !!p);
  const cast = (s.c || '').split('|').map((c) => a.cast(c)).filter((c): c is ThumbCast => !!c);
  if (s.q) { hush(ctx, s, a, r, pics[0] || null, cast[0] || null); return; }
  const [x, y] = pick(r, RAYS);
  rays(ctx, 250, 140, x, y, 16, r());
  if (pics.length < 3) halftone(ctx, 'rgba(255,255,255,.25)', 'bottom');
  // 뒤에 사진을 이리저리
  const at: [number, number][] = [[104, 72], [328, 66], [548, 82], [92, 214], [540, 226], [322, 216]];
  pics.slice(0, 6).forEach((p, i) => sticker(ctx, p, at[i]![0] + between(r, -10, 10), at[i]![1], 228, 142, between(r, -0.13, 0.13)));
  // 네 자리 해는 얼굴 오른쪽에 들어오게 줄이고, 뒤의 둘은 숫자 위로
  const n = s.n || ''; const wide = n.length > 3;
  const spots: [number, number, number][] = wide ? [[148, 140, 158], [372, 56, 78], [540, 62, 78]] : [[176, 138, 158], [348, 92, 82], [58, 250, 76]];
  cast.slice(0, 3).map((c, i) => ({ c, i })).reverse().forEach(({ c, i }) => {
    const [fx, fy, w] = spots[i]!;
    castAt(ctx, c, { faceW: w, fx: fx + between(r, -8, 8), fy, flip: r() < 0.5, turn: between(r, -0.1, 0.1), outline: '#fff', outlineW: i ? 3 : 5 });
  });
  const ink = pick(r, INKS.slice(0, 3));
  block(ctx, [n], 628, wide ? 182 : s.g ? 172 : 146, { font: PIXEL, size: s.g ? 184 : 262, max: wide ? 366 : n.length > 2 ? 420 : 330, ink, align: 'right', turn: -0.05, edgeW: 34 });
  if (s.g) block(ctx, [s.g], 626, 25, { font: SANS, weight: 900, size: 38, max: 300, ink: '#fff', align: 'right', edgeW: 12 });
  if (s.t.length) block(ctx, s.t, 320, 308, { ...loud(s.t), size: 78, max: 612, ink: '#fff', hl: s.hl, hlInk: ink, align: 'center', turn: -0.015, edgeW: 22, each: true });
};

const LAYOUTS: Record<ThumbKind, Draw> = { big, low, cap, bar, cute, many, news, num, still, vol };

/** 재료가 아직 안 온 것은 비우고 그림. 오면 다시 부름. 돌려주는 값은 글, 얼굴, 사진이 놓인 자리 (640x360 기준) */
export function drawThumb(canvas: HTMLCanvasElement, spec: ThumbSpec, assets: ThumbAssets, cssWidth: number, ratio = 1): Box[] {
  const w = Math.max(1, Math.round(cssWidth * ratio)); const h = Math.round((w * THUMB_H) / THUMB_W);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d');
  marks = [];
  if (!ctx) return marks;
  const k = w / THUMB_W;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, THUMB_W, THUMB_H);
  (LAYOUTS[spec.k] || big)(ctx, spec, assets, rng(`${spec.id}#${spec.s ?? 0}`));
  return marks;
}
