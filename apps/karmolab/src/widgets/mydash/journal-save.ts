/**
 * 지금 보는 하루나 기간을 그림 한 장으로 내려받기
 */
import { arrange, bySpace, coverFor, placeName, rangeOf, specOf } from './journal-data';
import type { Place } from './journal-data';
import { drawThumb } from './journal-thumb';
import type { ThumbSpec } from './journal-thumb';
import type { Stage } from './journal-view';

type Range = Extract<Place, { view: 'day' | 'year' | 'month' | 'span' }>;

/** 글을 폭에 맞춰 나눔. 낱말 사이에서 끊음 */
export function wrap(measure: (s: string) => number, text: string, width: number): string[] {
  const out: string[] = []; let line = '';
  for (const word of bySpace(text)) { const next = line ? line + ' ' + word : word; if (line && measure(next) > width) { out.push(line); line = word; } else line = next; }
  if (line) out.push(line);
  return out;
}

export async function drawPicture(s: Stage, p: Range, days: string[]): Promise<HTMLCanvasElement | null> {
  const c = document.createElement('canvas'); const [from, to] = rangeOf(p, days)!;
  await s.j.load(from, to);
  if (p.view === 'day') {
    const r = s.j.rec(p.d); if (!r) return null;
    await s.art.need([specOf(r)], true); drawThumb(c, specOf(r), s.art, 1280); return c;
  }
  const recs = s.j.range(from, to); const y = p.view === 'year' ? s.j.yearIndex(p.y) : undefined; const m = p.view === 'month' ? s.j.month(p.m) : undefined;
  const cover = coverFor(p, recs, y?.s || m?.s, y ? y.best || y.months.flatMap((v) => v.best.slice(0, 1)) : m?.best);
  if (!cover) return null;
  const rest: ThumbSpec[] = y ? y.months.map((v) => coverFor({ view: 'month', m: v.m }, recs.filter((r) => r.d.startsWith(v.m)), v.s, v.best, true)).filter((v): v is ThumbSpec => !!v) : recs.map(specOf);
  const specs = [cover, ...rest]; const say = y?.x || m?.x;
  await s.art.need(specs, false);
  const W = 1920; const H = 1080; const gap = 4;
  const plan = arrange([5, ...(y ? rest.map(() => 3) : recs.map((r) => r.w))], { w: W, h: H }, { gap, text: !!say, fixed: [0] });
  const [cw, ch] = plan.cell; const high = Math.round(plan.rows * ch + gap * (plan.rows - 1));
  c.width = W; c.height = high; const g = c.getContext('2d')!; g.fillStyle = '#0f141c'; g.fillRect(0, 0, W, high);
  const one = document.createElement('canvas');
  plan.spots.forEach((v, i) => { const w = v.size * cw + gap * (v.size - 1); drawThumb(one, specs[i]!, s.art, w); g.drawImage(one, v.col * (cw + gap), v.row * (ch + gap), w, v.size * ch + gap * (v.size - 1)); });
  if (say && plan.rest.cols) {
    const x = plan.rest.col * (cw + gap); const w = plan.rest.cols * cw - 64; const box = 2 * ch + gap;
    for (const px of [30, 27, 24, 21, 18]) {
      g.font = '500 ' + px + 'px Pretendard'; const lines = wrap((v) => g.measureText(v).width, say, w); const lead = px * 1.55;
      if (lines.length * lead > box - 40 && px > 18) continue;
      g.fillStyle = '#f2f4f7'; g.textBaseline = 'middle';
      const top = plan.rest.row * (ch + gap) + box / 2 - ((lines.length - 1) * lead) / 2; lines.forEach((v, i) => g.fillText(v, x + 32, top + i * lead));
      break;
    }
  }
  return c;
}

export async function savePicture(s: Stage, p: Range, days: string[]): Promise<void> {
  const c = await drawPicture(s, p, days); if (!c) return;
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png')); if (!blob) return;
  const a = document.createElement('a'); const url = URL.createObjectURL(blob);
  a.href = url; a.download = '그림일지 ' + (p.view === 'day' ? p.d : placeName(p)) + '.png'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}
