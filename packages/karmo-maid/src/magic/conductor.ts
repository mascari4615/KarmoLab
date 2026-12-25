import type { Book, Page } from './book';
import { hearMagic } from './heard';
import { type Draft, type Order, type Pen, type Slip, type Writing, readSlip } from './pen';

/**
 * 마법 하나가 말에서 화면까지 가는 순서를 이끔.
 *
 * 소원 → 짓기 (글자가 흘러나오는 대로 화면에) → 글로 살핌 → 화면의 액자에서 몰래 연습 → 안 되면 까닭을 들고 고침
 * → 책에 적음 → 화면에 걺. 걸고 나서 멈춰도 한 번은 고쳐 다시 걺.
 *
 * **안 된 것을 됐다고 말하지 않음.** 영창은 짓기 시작했을 때, 뒷말은 화면에 정말로 걸린 뒤에만
 */
export type MagicSignal =
  | { at: 'begin'; job: string; wish: string }
  | { at: 'head'; job: string; name: string; chant: string }
  | { at: 'ink'; job: string; text: string }
  /** 연습해 보라. quiet = 혼자 짓는 것이라 화면에 티를 안 냄 */
  | { at: 'try'; job: string; round: number; code: string; quiet: boolean }
  | { at: 'slip'; job: string; round: number; why: string }
  /** cast 는 몇 번째로 건 것인지. 같은 장을 다시 걸었을 때 옛것이 끝난 소식과 가름 */
  | { at: 'cast'; job: string | null; page: { id: string; name: string; code: string; cast: number } }
  /** 못 걺. why 가 빈 글이면 사람이 그만두라고 한 것 */
  | { at: 'fail'; job: string; why: string }
  | { at: 'stop'; id: string | null }
  | { at: 'book' };

/** 화면이 연습해 보고 돌려주는 것 */
export interface Tried {
  ok: boolean;
  where?: string;
  message?: string;
  stack?: string;
  picture?: Buffer | null;
}

/* 욘의 짧은 대사. 인격 말투에 맞춘 임시 글이고 확정은 사용자 몫 */
export const LINES = {
  start: ['…응. 잠깐만.', '…해 볼게.', '음… 적어 볼게.'],
  own: ['…아무거나? 그럼 내 맘대로.', '음… 하나 떠올랐어.'],
  later: ['…하나씩. 이거 다음에.'],
  full: ['…잠깐. 적던 것부터.'],
  stop: ['…응, 거둘게.'],
  lost: ['…몇 번 고쳐 봤는데 안 돼.', '…이건 안 되네.'],
  noPen: ['…지금은 못 적겠어.'],
  noStage: ['…걸 화면이 없는데.'],
  broke: ['…어, 잠깐.'],
} as const;

export interface ConductorOptions {
  book: Book;
  pen: Pen;
  signal: (signal: MagicSignal) => void;
  /** 욘의 목소리로 말함 */
  say: (text: string) => void;
  /** 마법을 걸 수 있는 화면이 몇 개 열려 있나 */
  stages: () => number;
  /** 무엇을 지을지 스스로 정할 때 볼 것 (시각, 철, 요즘 얘기) */
  notes?: () => string[];
  callName?: () => string | undefined;
  log?: (message: string) => void;
  now?: () => number;
  /** 연습 결과를 이만큼 기다림 */
  tryMs?: number;
  /** 걸고 나서 뒷말까지 */
  afterMs?: number;
}

interface Job {
  id: string;
  wish: string;
  from: 'her' | 'gift';
  /** 고치는 것이면 그 장 */
  base: Page | null;
  how: string | null;
  /** 아직 짓는 중인 것을 고쳐 달라는 말이면 그 일. 끝나야 고칠 장이 생김 */
  onto: Job | null;
  /** 다 지은 장의 이름 */
  made: string | null;
  startedAt: number;
  writing: Writing | null;
  stopped: boolean;
  done: (page: Page | null) => void;
}

const MAX_MENDS = 2;
/** 줄 세워 두는 소원 수 */
const MAX_QUEUE = 3;
/** 끝난 뒤 이만큼은 "더 크게" 만 해도 그 마법 얘기 */
const RECENT_MS = 60_000;
/** 걸려 있어도 건 지 이만큼 지나면 짧은 말을 마법 얘기로 안 들음. 끝나지 않는 마법이 하루 종일 떠 있을 수 있음 */
const FRESH_MS = 3 * 60_000;
/** "마법 고쳐줘" 라고 똑똑히 말해도 끝난 지 이만큼 지난 것은 안 고침 */
const CHANGE_MS = 10 * 60_000;

export class Conductor {
  private job: Job | null = null;
  private queue: Job[] = [];
  private readonly tries = new Map<string, { settle: (tried: Tried) => void; send: () => void }>();
  /** 화면에 걸려 있는 것 (장 이름 → 건 때와 몇 번째로 건 것인지) */
  private readonly live = new Map<string, { at: number; cast: number }>();
  private last: { id: string; at: number } | null = null;
  /** 걸다 멈춘 것을 고쳐 본 장. 같은 장을 끝없이 고치지 않게 */
  private readonly mended = new Set<string>();
  private afterTimer: NodeJS.Timeout | null = null;
  private count = 0;
  private casts = 0;

  constructor(private readonly options: ConductorOptions) {}

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }

  private line(kind: keyof typeof LINES): string {
    const set = LINES[kind];
    this.count += 1;
    return set[this.count % set.length] as string;
  }

  get busy(): boolean {
    return this.job !== null;
  }

  /** 곧 소원을 빈다는 귀띔 */
  warm(): void {
    this.options.pen.warm();
  }

  /** 사람이 한 말. 마법 얘기면 바로 할 말을 돌려주고 일을 시작함. 아니면 null 이라 두뇌가 받음 */
  hear(text: string): string | null {
    const heard = hearMagic(text, { name: this.options.callName?.(), recent: this.isRecent(), live: this.live.size > 0 });
    if (heard === null) return null;
    if (heard.kind === 'stop') return this.stop() ? this.line('stop') : null;
    if (this.options.stages() === 0) return this.line('noStage');

    if (heard.kind === 'again') {
      const page = heard.of === null ? this.lastPage() : this.options.book.like(heard.of);
      if (page !== null) return this.cast(page.id, { silent: true }) ?? this.line('start');
      return heard.of === null ? null : this.begin({ wish: `${heard.of} 마법` });
    }
    if (heard.kind === 'change') {
      // 짓는 중에 한 말은 짓고 있는 그것 얘기
      const onto = this.queue.at(-1) ?? (this.job?.from === 'her' ? this.job : null);
      if (onto !== null) return this.begin({ wish: onto.wish, onto, how: heard.how });
      const base = this.changeable();
      return base === null ? null : this.begin({ wish: base.wish, base, how: heard.how });
    }
    if (heard.kind === 'any') return this.begin({ wish: '' });

    // 새로 지어 달라는 말이 없으면 같은 소원은 전에 지은 것을 바로
    const fresh = /^(?:새로운?|또\s*다른|다른|이번엔|이번에는)\s+/;
    const known = fresh.test(heard.wish) ? null : this.options.book.find(heard.wish);
    if (known !== null) return this.cast(known.id, { silent: true }) ?? this.line('start');
    return this.begin({ wish: heard.wish.replace(fresh, '') });
  }

  /** 소원 칸에 적은 것. 마법이라는 말이 없어도 소원. aloud 면 알아들었다는 한마디까지 */
  wish(text: string, o: { aloud?: boolean } = {}): { ok: boolean; why?: string; cast?: string } {
    const wish = text.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (this.options.stages() === 0) return { ok: false, why: '마법을 걸 화면이 열려 있지 않다' };
    const known = wish === '' ? null : this.options.book.find(wish);
    if (known !== null) {
      this.cast(known.id);
      return { ok: true, cast: known.id };
    }
    const line = this.begin({ wish });
    if (o.aloud === true) this.options.say(line);
    return { ok: true };
  }

  /** 책의 한 장을 이 말대로 고침 */
  change(id: string, how: string): { ok: boolean; why?: string } {
    const base = this.options.book.get(id);
    if (base === null) return { ok: false, why: '그런 마법이 없다' };
    if (this.options.stages() === 0) return { ok: false, why: '마법을 걸 화면이 열려 있지 않다' };
    this.options.say(this.begin({ wish: base.wish, base, how: how.replace(/\s+/g, ' ').trim().slice(0, 200) }));
    return { ok: true };
  }

  /** 책에 있는 것을 바로 검. 영창을 돌려줌. silent 면 영창을 부르는 쪽이 말함 */
  cast(id: string, o: { silent?: boolean } = {}): string | null {
    const page = this.options.book.get(id);
    if (page === null || this.options.stages() === 0) return null;
    this.show(page, null);
    if (o.silent !== true && page.chant !== '') this.options.say(page.chant);
    return page.chant === '' ? null : page.chant;
  }

  /** 다 거두고, 적던 것도 그만둠. 거둘 것이 있었으면 true */
  stop(id?: string): boolean {
    const had = this.live.size > 0 || (this.job !== null && this.job.from === 'her');
    if (this.afterTimer !== null) clearTimeout(this.afterTimer);
    if (id === undefined) {
      this.queue = [];
      if (this.job?.from === 'her') this.drop(this.job);
    }
    // 거두라고 한 것은 여기서 끝. 스러지는 사이에 멎어도 고쳐서 다시 걸지 않게
    for (const gone of id === undefined ? [...this.live.keys()] : [id]) {
      if (this.live.delete(gone)) this.last = { id: gone, at: this.now() };
    }
    this.options.signal({ at: 'stop', id: id ?? null });
    return had;
  }

  /** 아무도 안 시켰을 때 혼자 하나 지음. 책에만 적고 안 걺. 바쁘거나 화면이 없으면 null */
  gift(notes: string[] = []): Promise<Page | null> {
    if (this.job !== null || this.options.stages() === 0) return Promise.resolve(null);
    return new Promise((done) => {
      this.start(this.newJob({ wish: '', from: 'gift', done }), notes);
    });
  }

  /** 화면이 연습 결과를 줌. 화면이 여럿이면 먼저 온 것만 씀 */
  tried(job: string, round: number, tried: Tried): boolean {
    const waiting = this.tries.get(`${job}/${round}`);
    waiting?.settle(tried);
    return waiting !== undefined;
  }

  /** 화면이 새로 붙음. 막 보낸 연습은 못 받았을 수 있어 다시 보냄 */
  stagesCame(): void {
    for (const waiting of [...this.tries.values()]) waiting.send();
  }

  /** 화면에서 마법이 끝남. cast 는 몇 번째로 건 것인지 */
  ended(id: string, why: string, trouble: Slip | null = null, cast?: number): void {
    const live = this.live.get(id);
    if (live === undefined || (cast !== undefined && cast !== live.cast)) return;
    this.live.delete(id);
    this.last = { id, at: this.now() };
    if (why !== 'broke') return;
    if (this.afterTimer !== null) clearTimeout(this.afterTimer);
    const page = this.options.book.get(id);
    this.options.log?.(`걸다 멈췄다: ${id}. ${trouble?.where ?? ''} ${trouble?.message ?? ''}`);
    if (page === null || trouble === null || this.mended.has(id) || this.job !== null) return;
    this.mended.add(id);
    this.options.say(this.line('broke'));
    this.begin({ wish: page.wish, base: page, how: `걸어 두었더니 도는 중에 멈췄다 (${trouble.where}). ${trouble.message}\n${trouble.stack ?? ''}\n하는 일은 그대로 두고 멈춘 까닭만 고친다.` });
  }

  /** 끊겼던 화면이 다시 붙어 무엇이 떠 있는지 알려 줌. 껐다 켰으면 여기는 다 잊었음. 지금 짓는 일을 돌려줌 */
  here(live: readonly { id: string; cast: number }[]): string | null {
    // 건 때를 모르니 오래된 것으로 침
    for (const { id, cast } of live) if (!this.live.has(id) && this.options.book.get(id) !== null) this.live.set(id, { at: 0, cast });
    return this.job?.from === 'her' ? this.job.id : null;
  }

  /** 화면이 다 닫힘. 걸려 있던 것도 같이 사라진 것 */
  stagesGone(): void {
    this.live.clear();
  }

  /** 두뇌에게 알려 줄 것. 지금 화면에 무엇이 떠 있는지 모르면 딴소리를 함 */
  note(): string | null {
    const tell = (page: Page) => `"${page.name}"${page.wish === '' ? '' : ` (소원: ${page.wish})`}`;
    if (this.job?.from === 'her') return `지금 너는 이 사람이 빈 소원을 마법으로 짓는 중이다: ${this.job.how ?? this.job.wish}`;
    const pages = [...this.live.keys()].map((id) => this.options.book.get(id)).filter((p) => p !== null);
    if (pages.length > 0) return `지금 이 사람 화면에 네가 건 마법이 떠 있다: ${pages.map(tell).join(', ')}`;
    const page = this.last !== null && this.now() - this.last.at < 5 * 60_000 ? this.options.book.get(this.last.id) : null;
    return page === null ? null : `조금 전까지 네가 건 마법이 화면에 떠 있었다: ${tell(page)}`;
  }

  private isRecent(): boolean {
    if (this.job?.from === 'her' || (this.last !== null && this.now() - this.last.at < RECENT_MS)) return true;
    return [...this.live.values()].some(({ at }) => this.now() - at < FRESH_MS);
  }

  /** 고쳐 달라는 말이 가리키는 장. 걸려 있거나 끝난 지 얼마 안 된 것만 */
  private changeable(): Page | null {
    return this.live.size > 0 || (this.last !== null && this.now() - this.last.at < CHANGE_MS) ? this.lastPage() : null;
  }

  private lastPage(): Page | null {
    const newest = [...this.live].sort((a, b) => b[1].cast - a[1].cast)[0]?.[0] ?? this.last?.id;
    return newest === undefined ? null : this.options.book.get(newest);
  }

  private newJob(o: { wish: string; from?: 'her' | 'gift'; base?: Page | null; how?: string | null; onto?: Job | null; done?: (page: Page | null) => void }): Job {
    this.count += 1;
    return {
      id: `m${this.now().toString(36)}${this.count}`, wish: o.wish, from: o.from ?? 'her', base: o.base ?? null, how: o.how ?? null, onto: o.onto ?? null, made: null,
      startedAt: this.now(), writing: null, stopped: false, done: o.done ?? (() => {}),
    };
  }

  /** 짓기 시작. 바쁘면 줄 세움. 혼자 짓던 것은 물러남 */
  private begin(o: { wish: string; base?: Page | null; how?: string | null; onto?: Job | null }): string {
    const job = this.newJob(o);
    if (this.job?.from === 'her') {
      // 받아 놓고 잊지 않게, 못 세우면 못 세운다고 말함
      if (this.queue.length >= MAX_QUEUE) return this.line('full');
      this.queue.push(job);
      return this.line('later');
    }
    if (this.job !== null) this.drop(this.job);
    this.start(job);
    return this.line(o.wish === '' && o.base === undefined ? 'own' : 'start');
  }

  private drop(job: Job): void {
    job.stopped = true;
    job.writing?.close();
    for (const [key, waiting] of [...this.tries]) if (key.startsWith(`${job.id}/`)) waiting.settle({ ok: false });
    if (this.job === job) this.job = null;
    if (job.from === 'her') this.options.signal({ at: 'fail', job: job.id, why: '' });
    job.done(null);
  }

  private start(job: Job, notes: string[] = []): void {
    this.job = job;
    job.startedAt = this.now();
    void this.run(job, notes)
      .catch((e: unknown) => {
        if (job.stopped) return null;
        const why = e instanceof Error ? e.message : String(e);
        this.options.log?.(`못 지었다: ${why}`);
        if (job.from === 'her') {
          this.options.signal({ at: 'fail', job: job.id, why });
          this.options.say(this.line('noPen'));
        }
        return null;
      })
      .then((page) => {
        job.writing?.close();
        if (job.stopped) return;
        this.job = null;
        job.made = page?.id ?? null;
        job.done(page);
        this.startNext();
      });
  }

  private startNext(): void {
    for (let next = this.queue.shift(); next !== undefined; next = this.queue.shift()) {
      if (next.onto !== null) {
        const base = next.onto.made === null ? null : this.options.book.get(next.onto.made);
        if (base === null) continue; // 고칠 것을 못 지었음. 못 지었다는 말은 이미 했음
        Object.assign(next, { base, wish: base.wish, onto: null });
      }
      this.start(next);
      return;
    }
  }

  private order(job: Job, notes: string[]): Order {
    if (job.base !== null) return { wish: job.wish, base: job.base, how: job.how ?? '' };
    if (job.wish !== '') return { wish: job.wish };
    const names = this.options.book.list().slice(0, 12).map((p) => p.name);
    return {
      wish: '이 사람이 따로 정해 준 것이 없다. 보면 피식 웃을 것 하나를 네가 정해서 짓는다.',
      notes: [...(this.options.notes?.() ?? []), ...notes, names.length === 0 ? '' : `이미 있는 것 (겹치지 않게): ${names.join(', ')}`],
    };
  }

  private async run(job: Job, notes: string[]): Promise<Page | null> {
    const { signal, pen, log } = this.options;
    const loud = job.from === 'her';
    if (loud) signal({ at: 'begin', job: job.id, wish: job.wish || job.how || '' });
    const ink = inkwell((text) => signal({ at: 'ink', job: job.id, text }));
    const hooks = {
      head: (head: Omit<Draft, 'code'>) => {
        if (!loud || job.stopped) return;
        signal({ at: 'head', job: job.id, name: head.name, chant: head.chant });
        // 고치는 중이면 이미 아는 마법이라 영창을 또 하지 않음
        if (head.chant !== '' && job.base === null) this.options.say(head.chant);
      },
      ink: (piece: string) => { if (loud && !job.stopped) ink.push(piece); },
    };
    job.writing = pen.write(this.order(job, notes), hooks);
    let draft = await job.writing.draft;
    for (let round = 1; ; round += 1) {
      ink.flush();
      if (job.stopped) return null;
      let trouble = readSlip(draft);
      let picture: Buffer | null = null;
      if (trouble === null) {
        const tried = await this.tryOut(job, round, draft.code);
        if (job.stopped) return null;
        if (tried.ok) picture = tried.picture ?? null;
        else trouble = { where: tried.where ?? '연습', message: tried.message ?? '', stack: tried.stack };
      }
      if (trouble === null) return this.finish(job, draft, picture);
      log?.(`${round}번째 판이 안 된다 (${trouble.where}): ${trouble.message}`);
      // 화면이 대답을 안 한 것은 코드를 고쳐서 될 일이 아님
      if (trouble.where === '무대' || round > MAX_MENDS) {
        if (loud) {
          signal({ at: 'fail', job: job.id, why: trouble.where === '무대' ? trouble.message : `${round}번 고쳐 썼는데 안 됐다. ${trouble.message}` });
          // 화면이 대답을 안 한 것이면 고쳐 봤다고 하지 않음
          this.options.say(this.line(trouble.where !== '무대' ? 'lost' : this.options.stages() === 0 ? 'noStage' : 'noPen'));
        }
        return null;
      }
      if (loud) signal({ at: 'slip', job: job.id, round, why: trouble.message.slice(0, 160) });
      draft = await job.writing.mend(trouble, { ink: hooks.ink });
    }
  }

  private finish(job: Job, draft: Draft, picture: Buffer | null): Page {
    const { book, signal, log } = this.options;
    const took = (this.now() - job.startedAt) / 1000;
    const base = job.base;
    const page = {
      name: draft.name || base?.name || (job.wish === '' ? '이름 없는 마법' : job.wish.slice(0, 24)),
      wish: job.wish, chant: draft.chant || base?.chant || '', after: draft.after || base?.after || '',
      code: draft.code, from: base?.from ?? job.from, took,
    } as const;
    const kept = (base === null ? null : book.replace(base.id, page, picture)) ?? book.add(page, picture, this.now());
    log?.(`"${kept.name}" 을 지었다. ${took.toFixed(1)}초, ${draft.code.split('\n').length}줄`);
    signal({ at: 'book' });
    if (job.from === 'her') {
      this.show(kept, job.id);
      if (base === null && kept.after !== '') {
        this.afterTimer = setTimeout(() => {
          this.afterTimer = null;
          if (this.live.has(kept.id)) this.options.say(kept.after);
        }, this.options.afterMs ?? 3600);
        this.afterTimer.unref();
      }
    }
    return kept;
  }

  private show(page: Page, job: string | null): void {
    // 껐다 켜도 앞서 건 것과 안 겹치게 시각에서 셈
    this.casts = Math.max(this.casts + 1, this.now());
    const cast = this.casts;
    this.live.set(page.id, { at: this.now(), cast });
    this.options.book.counted(page.id, this.now());
    this.options.signal({ at: 'cast', job, page: { id: page.id, name: page.name, code: page.code, cast } });
  }

  private tryOut(job: Job, round: number, code: string): Promise<Tried> {
    return new Promise((resolve) => {
      const key = `${job.id}/${round}`;
      let timer: NodeJS.Timeout | null = null;
      const settle = (tried: Tried) => {
        if (timer !== null) clearTimeout(timer);
        this.tries.delete(key);
        resolve(tried);
      };
      const send = () => {
        if (timer !== null) clearTimeout(timer);
        timer = setTimeout(() => settle({ ok: false, where: '무대', message: '화면이 연습 결과를 안 줬다' }), this.options.tryMs ?? 14_000);
        timer.unref();
        this.options.signal({ at: 'try', job: job.id, round, code, quiet: job.from === 'gift' });
      };
      this.tries.set(key, { settle, send });
      send();
    });
  }
}

/** 글자마다 화면을 두드리지 않게 모았다 보냄 */
function inkwell(send: (text: string) => void, everyMs = 90) {
  let held = '';
  let timer: NodeJS.Timeout | null = null;
  const flush = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (held === '') return;
    const text = held;
    held = '';
    send(text);
  };
  return {
    push(piece: string) {
      held += piece;
      timer ??= setTimeout(flush, everyMs);
    },
    flush,
  };
}

