/**
 * 그림일지 그림 재료. memo 에서 받은 캐릭터, 사진, 미리 구운 벽을 그리는 쪽에 건넴
 *
 * 공개 저장소에 둘 수 없는 그림이라 전부 `readBlob` 으로 받음 (셸이 Cache Storage 에 보관)
 */
import type { Journal, SheetArt } from './journal-data';
import { drawThumb, THUMB_FONT } from './journal-thumb';
import type { Box, ThumbAssets, ThumbCast, ThumbImage, ThumbSpec } from './journal-thumb';

/* 배포가 글자 그대로의 주소만 골라 담음 (site-closure.mjs). 이어 붙이지 말 것 */
const PIXEL_FONT = '/apps/karmolab/fonts/galmuri11-bold.woff2';
const SKIES = [
  '/apps/karmolab/img/home/sky-clouds.webp',
  '/apps/karmolab/img/home/sky-dusk.webp',
  '/apps/karmolab/img/home/sky-twilight.webp',
  '/apps/karmolab/img/home/sky-village.webp',
];

const split = (v?: string): string[] => (v || '').split('|').filter(Boolean);
let pixel: Promise<unknown> | null = null;
function pixelFont(): Promise<unknown> {
  if (!pixel) {
    const face = new FontFace(THUMB_FONT, 'url(' + PIXEL_FONT + ')', { weight: '700' });
    document.fonts.add(face);
    pixel = face.load().catch(() => undefined);
  }
  return pixel;
}
/** 글자 조각을 먼저 받아 둠. canvas 는 늦게 온 글꼴로 다시 안 그려 줌 */
async function fontsFor(specs: ThumbSpec[]): Promise<void> {
  const text = [...new Set(specs.flatMap((s) => [...s.t, s.g || '', s.n || '']).join(''))].join('');
  await Promise.all([pixelFont(), ...[700, 800, 900].map((w) => document.fonts.load(w + ' 40px Pretendard', text || '가').catch(() => []))]);
}

type Job = { canvas: HTMLCanvasElement; spec: ThumbSpec; width: number; big: boolean; done?: (texts: Box[]) => void };

export class Art implements ThumbAssets {
  private sheet: ImageBitmap | null = null;
  private pics = new Map<string, ImageBitmap | null>();
  private bigCast = new Map<string, ImageBitmap>();
  private skies: Array<ImageBitmap | null> = [];
  private once = new Map<string, Promise<unknown>>();
  private urls = new Map<string, Promise<string>>();
  private made: string[] = [];
  private jobs: Job[] = [];
  private busy = 0;
  private gone = false;

  constructor(readonly j: Journal) {}

  private run<T>(key: string, fn: () => Promise<T>): Promise<T | null> {
    let p = this.once.get(key) as Promise<T | null> | undefined;
    if (!p) { p = fn().catch((e: unknown) => { this.once.delete(key); if (!this.gone) this.j.fail(e); return null; }); this.once.set(key, p); }
    return p;
  }
  private bitmap(path: string): Promise<ImageBitmap> {
    if (!this.j.repo.readBlob) return Promise.reject(new Error('그림 읽기 없음'));
    return this.j.repo.readBlob(path).then((b) => createImageBitmap(b));
  }

  /* ── ThumbAssets ── */
  cast(id: string): ThumbCast | null {
    const c = this.j.index.cast?.at[id];
    if (!c) return null;
    const face: [number, number, number] = [c[4], c[5], c[6]];
    const big = this.bigCast.get(id);
    if (big) return { img: big, x: 0, y: 0, w: big.width, h: big.height * this.j.index.cast!.keep, face };
    return this.sheet ? { img: this.sheet, x: c[0], y: c[1], w: c[2], h: c[3], face } : null;
  }
  picture(ref: string): ThumbImage | null { return this.pics.get(ref) || null; }
  sky(n: number): ThumbImage | null { return this.skies.length ? this.skies[n % this.skies.length] || null : null; }

  /** 그 그림들에 필요한 것 받기. big 은 큰 화면용 캐릭터 원본까지, sheet 가 false 면 캐릭터 모음 (1MB) 은 안 받음 */
  async need(specs: ThumbSpec[], big = false, sheet = true): Promise<void> {
    const art = this.j.index.cast;
    const jobs: Array<Promise<unknown>> = [fontsFor(specs)];
    if (sheet && art && specs.some((s) => s.c)) jobs.push(this.run('sheet', async () => { this.sheet = await this.bitmap(art.file); }));
    jobs.push(this.run('sky', async () => { this.skies = await Promise.all(SKIES.map((u) => fetch(u).then((r) => r.blob()).then((b) => createImageBitmap(b)).catch(() => null))); }));
    for (const ref of new Set(specs.flatMap((s) => split(s.p)))) jobs.push(this.run(ref, async () => { this.pics.set(ref, await this.bitmap(this.j.pic(ref.replace('img:', '')))); }));
    await Promise.all(jobs);
    if (big && art) await Promise.all([...new Set(specs.flatMap((s) => split(s.c)))].filter((id) => art.big[id]).map((id) => this.run('big:' + id, async () => { this.bigCast.set(id, await this.bitmap(art.big[id]!)); })));
  }

  /* ── 그리기 줄 ── */

  /** 재료가 오면 한 장씩. 한 프레임에 12ms 까지만 */
  paint(canvas: HTMLCanvasElement, spec: ThumbSpec, width: number, o: { big?: boolean; done?: (texts: Box[]) => void } = {}): void {
    canvas.dataset.id = spec.id;
    void this.need([spec]).then(() => {
      if (this.gone) return;
      this.jobs.push({ canvas, spec, width, big: !!o.big, done: o.done });
      this.pump();
      if (o.big) void this.need([spec], true).then(() => { if (!this.gone && canvas.isConnected && canvas.dataset.id === spec.id) { this.jobs.push({ canvas, spec, width, big: true }); this.pump(); } });
    });
  }
  private pump(): void {
    if (this.busy) return;
    this.busy = requestAnimationFrame(() => {
      this.busy = 0;
      const until = performance.now() + 12;
      while (this.jobs.length && performance.now() < until) {
        const job = this.jobs.shift()!;
        if (!job.canvas.isConnected || job.canvas.dataset.id !== job.spec.id) continue;
        const texts = drawThumb(job.canvas, job.spec, this, job.width, Math.min(2, window.devicePixelRatio || 1));
        job.canvas.dataset.ready = '1';
        job.done?.(texts);
      }
      if (this.jobs.length && !this.gone) this.pump();
    });
  }

  /* ── 미리 구운 것 ── */
  url(path: string): Promise<string> {
    let p = this.urls.get(path);
    if (!p) {
      p = !this.j.repo.readBlob ? Promise.resolve('') : this.j.repo.readBlob(path).then((b) => {
        if (this.gone) return '';
        const u = URL.createObjectURL(b); this.made.push(u); return u;
      }).catch((e: unknown) => { this.urls.delete(path); if (!this.gone) this.j.fail(e); return ''; });
      this.urls.set(path, p);
    }
    return p;
  }

  dispose(): void {
    this.gone = true;
    cancelAnimationFrame(this.busy);
    this.jobs = [];
    this.made.forEach((u) => URL.revokeObjectURL(u));
    this.sheet?.close();
    for (const b of [...this.pics.values(), ...this.bigCast.values(), ...this.skies]) b?.close();
  }
}

/** 구운 그림의 i 번째 칸을 배경으로 까는 스타일. 칸 크기가 어떻든 맞음 */
export function cellStyle(a: SheetArt, i: number): string {
  const gw = a.w + a.gap * 2; const gh = a.h + a.gap * 2;
  const aw = gw * a.cols; const ah = gh * a.rows;
  const x = (i % a.cols) * gw + a.gap; const y = Math.floor(i / a.cols) * gh + a.gap;
  const f = (v: number): string => (v * 100).toFixed(4) + '%';
  return 'background-size:' + f(aw / a.w) + ' ' + f(ah / a.h) + ';background-position:' + f(aw === a.w ? 0 : x / (aw - a.w)) + ' ' + f(ah === a.h ? 0 : y / (ah - a.h));
}
