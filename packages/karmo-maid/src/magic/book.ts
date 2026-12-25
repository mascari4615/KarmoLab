import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { wishKey } from './heard';

/**
 * 지은 마법을 모아 두는 책. 폴더 하나가 책이고 파일 하나가 한 장.
 *
 * 글자로 읽히는 .js 와 그림 (.webp) 이 나란히 있음. 사람이 열어 고쳐도, 남이 준 파일을 넣어도, 지워도 그대로 책에 비침.
 * 여기서는 코드를 **절대 안 돌림**. 도는 곳은 화면의 갇힌 액자뿐
 */
export interface Page {
  /** 파일 이름 (확장자 없이) */
  id: string;
  name: string;
  wish: string;
  chant: string;
  after: string;
  code: string;
  /** 지은 때 (epoch ms) */
  at: number;
  /** her = 소원을 듣고 지음, gift = 혼자 지어 둠, first = 처음부터 들어 있던 것 */
  from: 'her' | 'gift' | 'first';
  /** 짓는 데 걸린 초. 모르면 0 */
  took: number;
  casts: number;
  castAt: number;
  hasPicture: boolean;
}

export type NewPage = Pick<Page, 'name' | 'wish' | 'chant' | 'after' | 'code' | 'from' | 'took'>;

interface Marks {
  /** 처음부터 들어 있던 것 가운데 이미 넣어 준 것. 지운 것을 다시 넣지 않게 */
  received: string[];
  casts: Record<string, { casts: number; castAt: number }>;
  /** 한 번만 할 일 (알림 카드 따위) */
  told: string[];
  /** 하루 한 번 하는 일을 마지막으로 한 날 */
  days: Record<string, string>;
}

const FROM = { her: '욘', gift: '욘 (혼자)', first: '처음부터' } as const;
const LINES = { name: '이름', wish: '소원', chant: '영창', after: '뒷말', at: '지은 때', from: '지은 이', took: '걸린 초' } as const;

const oneLine = (text: string) => text.replace(/\*\//g, '* /').replace(/\s+/g, ' ').trim();
const stamp = (at: number) => new Date(at).toISOString();

export function writePage(page: Omit<Page, 'id' | 'casts' | 'castAt' | 'hasPicture'>): string {
  const rows: [string, string][] = [
    [LINES.name, page.name], [LINES.wish, page.wish], [LINES.chant, page.chant], [LINES.after, page.after],
    [LINES.at, stamp(page.at)], [LINES.from, FROM[page.from]], [LINES.took, String(Math.round(page.took))],
  ];
  return `/*\n${rows.map(([k, v]) => `${k}: ${oneLine(v)}`).join('\n')}\n*/\n${page.code.trim()}\n`;
}

/** 머리말이 없는 파일도 받음. 누가 넣어 준 코드일 수 있어 파일 이름을 이름으로 씀 */
export function readPage(id: string, text: string, at: number): Omit<Page, 'casts' | 'castAt' | 'hasPicture'> {
  const head = /^\s*\/\*([\s\S]*?)\*\/\s*/.exec(text);
  const rows = new Map<string, string>();
  for (const line of (head?.[1] ?? '').split('\n')) {
    const cut = line.indexOf(':');
    if (cut > 0) rows.set(line.slice(0, cut).replace(/^[\s*]+/, '').trim(), line.slice(cut + 1).trim());
  }
  const named = rows.get(LINES.name);
  const made = Date.parse(rows.get(LINES.at) ?? '');
  const from = (Object.keys(FROM) as (keyof typeof FROM)[]).find((k) => FROM[k] === rows.get(LINES.from));
  return {
    id,
    name: named || id,
    wish: rows.get(LINES.wish) ?? '',
    chant: rows.get(LINES.chant) ?? '',
    after: rows.get(LINES.after) ?? '',
    code: named === undefined ? text : text.slice(head?.[0].length ?? 0).trim(),
    at: Number.isFinite(made) ? made : at,
    from: from ?? 'first',
    took: Number(rows.get(LINES.took)) || 0,
  };
}

/** 이름을 파일 이름으로. 윈도우가 못 쓰는 글자를 뺌 */
export function fileName(name: string): string {
  const safe = name.normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48).replace(/[. ]+$/, '');
  if (/^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(safe)) return `${safe} 마법`;
  return safe === '' ? '이름 없는 마법' : safe;
}

export interface BookOptions {
  folder: string;
  /** 처음부터 넣어 줄 것들이 있는 폴더 */
  first?: string;
  log?: (message: string) => void;
}

const MAX_BYTES = 200_000;

export class Book {
  private pages = new Map<string, Page>();
  private marks: Marks = { received: [], casts: {}, told: [], days: {} };
  private seen = '';

  constructor(private readonly options: BookOptions) {
    mkdirSync(options.folder, { recursive: true });
    this.marks = this.readMarks();
    this.receive();
  }

  get folder(): string {
    return this.options.folder;
  }

  /** 최근에 짓거나 건 것부터 */
  list(): Page[] {
    this.refresh();
    return [...this.pages.values()].sort((a, b) => Math.max(b.at, b.castAt) - Math.max(a.at, a.castAt));
  }

  get(id: string): Page | null {
    this.refresh();
    return this.pages.get(id.normalize('NFC')) ?? null;
  }

  /** 같은 소원으로 지은 것. 이름으로 불러도 찾음 */
  find(wish: string): Page | null {
    const key = wishKey(wish);
    if (key === '') return null;
    return this.list().find((p) => wishKey(p.wish) === key || wishKey(p.name) === key) ?? null;
  }

  /** 이름을 대충 불러도 가장 비슷한 것. 낱말이 하나도 안 겹치면 null */
  like(words: string): Page | null {
    const exact = this.find(words);
    if (exact !== null) return exact;
    const split = (text: string) => text.split(/\s+/).map(wishKey).filter((w) => w !== '');
    const wanted = split(words);
    let best: Page | null = null;
    let score = 0;
    for (const page of this.list()) {
      const has = split(`${page.name} ${page.wish}`);
      const text = has.join('');
      // 한 글자 낱말 (눈, 비) 은 다른 말 속에 섞여 있기 쉬워 낱말째로만 맞춤
      const n = wanted.filter((w) => (w.length === 1 ? has.includes(w) : text.includes(w))).length;
      if (n > score) [best, score] = [page, n];
    }
    return best;
  }

  add(page: NewPage, picture: Buffer | null, at = Date.now()): Page {
    this.refresh();
    const base = fileName(page.name);
    // 윈도우는 대소문자를 안 가림. "RGB" 가 있는데 "rgb" 로 적으면 덮어씀
    const taken = new Set([...this.pages.keys()].map((k) => k.toLowerCase()));
    let id = base;
    for (let n = 2; taken.has(id.toLowerCase()) || existsSync(this.path(id, '.js')); n += 1) id = `${base} ${n}`;
    this.save(id, { ...page, at }, picture);
    return this.pages.get(id) as Page;
  }

  /** 고친 것을 그 자리에. 옛 판은 옆 폴더에 남김 */
  replace(id: string, page: NewPage, picture: Buffer | null): Page | null {
    const old = this.get(id);
    if (old === null) return null;
    // 옮기지 않고 베껴 둠. 새 판을 못 적어도 원래 것은 책에 남음
    this.keep(old, '옛 판');
    this.save(old.id, { ...page, at: old.at }, picture);
    return this.pages.get(old.id) as Page;
  }

  /** 책에서 뺌. 파일은 옆 폴더로 옮겨 두어 되돌릴 수 있음 */
  forget(id: string): Page | null {
    const page = this.get(id);
    if (page === null) return null;
    this.move(page, '버린 마법');
    this.pages.delete(page.id);
    return page;
  }

  counted(id: string, at = Date.now()): void {
    const page = this.get(id);
    if (page === null) return;
    page.casts += 1;
    page.castAt = at;
    this.marks.casts[page.id] = { casts: page.casts, castAt: at };
    this.saveMarks();
  }

  picture(id: string): Buffer | null {
    const page = this.get(id);
    if (page === null || !page.hasPicture) return null;
    try {
      return readFileSync(this.path(page.id, '.webp'));
    } catch {
      return null;
    }
  }

  /** 스스로 지은 장 수 (처음부터 있던 것과 넣어 준 것은 빼고) */
  get made(): number {
    return this.list().filter((p) => p.from !== 'first').length;
  }

  /** 벌써 한 일인가. 하루 한 번 하는 일이면 day 에 오늘을 줌 */
  did(what: string, day?: string): boolean {
    return day === undefined ? this.marks.told.includes(what) : this.marks.days[what] === day;
  }

  /** 평생 한 번만 하는 일. 처음 물었을 때만 true */
  once(what: string): boolean {
    if (this.marks.told.includes(what)) return false;
    this.marks.told.push(what);
    this.saveMarks();
    return true;
  }

  /** 하루 한 번만 하는 일. 그날 처음 물었을 때만 true */
  onceOn(day: string, what: string): boolean {
    if (this.marks.days[what] === day) return false;
    this.marks.days[what] = day;
    this.saveMarks();
    return true;
  }

  private path(id: string, ext: string, side = ''): string {
    return join(this.options.folder, side, `${id}${ext}`);
  }

  private save(id: string, page: Omit<Page, 'id' | 'casts' | 'castAt' | 'hasPicture'>, picture: Buffer | null): void {
    if (picture !== null) writeWhole(this.path(id, '.webp'), picture);
    writeWhole(this.path(id, '.js'), Buffer.from(writePage(page), 'utf8'));
    const mark = this.marks.casts[id];
    this.pages.set(id, { ...page, id, casts: mark?.casts ?? 0, castAt: mark?.castAt ?? 0, hasPicture: picture !== null });
  }

  private keep(page: Page, side: string): void {
    mkdirSync(join(this.options.folder, side), { recursive: true });
    const name = `${page.id} ${stamp(Date.now()).slice(0, 19).replace(/[:T]/g, '-')}`;
    for (const ext of ['.js', '.webp']) {
      if (existsSync(this.path(page.id, ext))) copyFileSync(this.path(page.id, ext), this.path(name, ext, side));
    }
  }

  private move(page: Page, side: string): void {
    this.keep(page, side);
    for (const ext of ['.js', '.webp']) stubborn(() => rmSync(this.path(page.id, ext), { force: true }));
  }

  /** 파일이 바뀌었을 때만 다시 읽음. 사람이 넣고, 지우고, 열어서 고친 것이 여기서 비침 */
  private refresh(): void {
    mkdirSync(this.options.folder, { recursive: true });
    const names = readdirSync(this.options.folder).filter((n) => n.endsWith('.js') || n.endsWith('.webp'));
    // 그 자리에서 고쳐 저장하면 폴더의 시각은 안 바뀜. 파일마다 봄
    const seen = names.map((n) => {
      const at = statSync(join(this.options.folder, n), { throwIfNoEntry: false });
      return `${n}/${at?.mtimeMs}/${at?.size}`;
    }).join('\n');
    if (seen === this.seen) return;
    this.seen = seen;
    const pages = new Map<string, Page>();
    const pictures = new Set(names.filter((n) => n.endsWith('.webp')).map((n) => n.slice(0, -5).normalize('NFC')));
    for (const file of names) {
      if (!file.endsWith('.js')) continue;
      try {
        const path = join(this.options.folder, file);
        const { size, mtimeMs } = statSync(path);
        if (size > MAX_BYTES) continue;
        const id = file.slice(0, -3).normalize('NFC');
        const mark = this.marks.casts[id];
        pages.set(id, { ...readPage(id, readFileSync(path, 'utf8'), mtimeMs), casts: mark?.casts ?? 0, castAt: mark?.castAt ?? 0, hasPicture: pictures.has(id) });
      } catch (e) {
        this.options.log?.(`못 읽은 장: ${file} (${e instanceof Error ? e.message : String(e)})`);
      }
    }
    this.pages = pages;
  }

  /** 처음부터 들어 있던 것을 한 번씩만 넣어 줌. 지운 것은 다시 안 넣음 */
  private receive(): void {
    const { first } = this.options;
    if (first === undefined || !existsSync(first)) return;
    let changed = false;
    for (const file of readdirSync(first)) {
      if (!file.endsWith('.js')) continue;
      const id = file.slice(0, -3).normalize('NFC');
      if (this.marks.received.includes(id)) continue;
      this.marks.received.push(id);
      changed = true;
      if (existsSync(this.path(id, '.js'))) continue;
      for (const ext of ['.webp', '.js']) {
        const from = join(first, file.slice(0, -3) + ext);
        if (existsSync(from)) copyFileSync(from, this.path(id, ext));
      }
    }
    if (changed) this.saveMarks();
  }

  private readMarks(): Marks {
    try {
      const raw = JSON.parse(readFileSync(join(this.options.folder, '책갈피.json'), 'utf8')) as Partial<Marks>;
      return {
        received: Array.isArray(raw.received) ? raw.received.filter((x) => typeof x === 'string') : [],
        casts: typeof raw.casts === 'object' && raw.casts !== null ? raw.casts : {},
        told: Array.isArray(raw.told) ? raw.told.filter((x) => typeof x === 'string') : [],
        days: typeof raw.days === 'object' && raw.days !== null ? raw.days : {},
      };
    } catch {
      return { received: [], casts: {}, told: [], days: {} };
    }
  }

  private saveMarks(): void {
    try {
      writeWhole(join(this.options.folder, '책갈피.json'), Buffer.from(JSON.stringify(this.marks, null, 1), 'utf8'));
    } catch (e) {
      this.options.log?.(`책갈피를 못 적었다: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

/** 쓰다 꺼져도 반쪽짜리가 안 남게 */
function writeWhole(path: string, data: Buffer): void {
  writeFileSync(`${path}.tmp`, data);
  stubborn(() => renameSync(`${path}.tmp`, path));
}

/** 윈도우에서는 백신이나 탐색기가 잠깐 파일을 쥐고 있을 수 있음. 조금씩 기다리며 다시 */
function stubborn(act: () => void): void {
  for (let n = 1; ; n += 1) {
    try {
      act();
      return;
    } catch (e) {
      const { code } = e as NodeJS.ErrnoException;
      if (n >= 6 || (code !== 'EBUSY' && code !== 'EPERM' && code !== 'EACCES')) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * n);
    }
  }
}
