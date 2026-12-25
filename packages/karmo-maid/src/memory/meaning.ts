import { fork, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { MemoryEntry } from '../types';

/**
 * 뜻으로 찾는 기억. **낱말이 안 겹쳐도 찾는다.**
 *
 * 3회차에 옛 기억 회상을 만들 때 낱말로 찾게 했다. 한국어 어미 때문에 먹는다고로는
 * 먹어가 안 걸려서, 낱말을 뒤에서부터 깎아 가며 찾는 수를 얹었다. 그래도 **낱말이
 * 하나도 안 겹치면 영영 못 찾는다**. 매운 거 싫어와 마라탕은 못 먹어가 서로를
 * 못 부른다.
 *
 * 뉴로 쪽이 오래된 것을 꺼내 쓰는 방식이 벡터다. 얼마나 맞히는지는 정답 세트로 잼
 * (`test-support/meaning-answers.json`, 다시 재기는 `scripts/measure-meaning.mjs`).
 *
 * 규율 셋:
 * - **기다리게 하지 않는다.** 모델은 처음 뜰 때 수십 초가 걸린다. 준비 안 됐으면 이번
 *   turn 은 낱말 회상만 쓰고 넘어간다. 첫 소리까지가 이 프로젝트의 핵심 지표다(7, 65회차).
 * - **없어도 굴러간다.** 모델을 못 불러오면 뜻 회상만 빠지고 나머지는 그대로다.
 * - **맞는 것이 없으면 조용히.** 엉뚱한 옛말을 붙이느니 안 붙이는 쪽
 */
export interface MeaningMeasure {
  /** 벡터를 낸 모델의 이름. 색인에 같이 남기고, 다르면 옛 벡터를 안 씀 */
  model: string;
  /** 이 모델에 맞는 문턱 */
  gap?: number;
  /** 글 하나를 벡터로. 못 재면 null. 묻는 말과 담는 말은 모델이 다르게 받음 */
  measure: (content: string, as: 'asked' | 'stored') => Promise<readonly number[] | null>;
  /** 곧 쓸 것 같으니 미리 깨움 */
  warm?: () => void;
}

/** 뜻을 재는 모델 하나와 그 모델에 맞는 값 */
export interface MeaningModel {
  name: string;
  /** 받아 올 판. 작을수록 가볍고 덜 정확함 */
  dtype: string;
  /** 받을 커밋과 파일별 sha256. 올린 쪽이 내용을 바꿔도 섞이거나 몰래 바뀌지 않게 */
  revision: string;
  files: Record<string, string>;
  /** 묻는 말 앞에 붙이는 글. 모델이 배울 때 붙어 있던 것이라 빼면 덜 맞힘 */
  asked: string;
  /** 담는 말 앞에 붙이는 글 */
  stored: string;
  /** 1등이 넷째를 이만큼 앞서야 떠올림. 점수 폭이 모델마다 달라 모델과 같이 둠 */
  gap: number;
}

/**
 * 지금 쓰는 모델. 고른 까닭은 정답 세트 64문장의 1등 적중 (2026-12-25): 옛 MiniLM 16, multilingual-e5-small 28, 이것 48.
 * 앞의 둘은 상관없는 말의 점수가 맞는 말과 겹쳐 어떤 문턱으로도 못 가름
 */
export const meaningModel: MeaningModel = {
  name: 'onnx-community/embeddinggemma-300m-ONNX',
  dtype: 'q4',
  revision: '5090578d9565bb06545b4552f76e6bc2c93e4a66',
  files: {
    'config.json': '6e1f06404b7163e0325ed2ea3e6781cde50f4a50b31780a95ad0d30e8404d77b',
    'tokenizer_config.json': '3ca953eea6c3c9fcda9cf3df22949ff18b216f7c74bd6459230f3f1013953f3a',
    'tokenizer.json': '4dda02faaf32bc91031dc8c88457ac272b00c1016cc679757d1c441b248b9c47',
    'onnx/model_q4.onnx': 'ad1dfee81a70f7944b9b9d1cc6e48075b832881cf33fab2f2b248be78f3f0043',
    'onnx/model_q4.onnx_data': '599962c3143b040de2dd05e5975be3e9091dd067cacc6a8f7186e3203bab9e02',
  },
  asked: 'task: search result | query: ',
  stored: 'title: none | text: ',
  gap: 0.12,
};

export interface MeaningMemoryOptions {
  /** 색인을 담아 둘 파일. 없으면 이 프로세스에서만 산다. */
  path?: string;
  measure: MeaningMeasure;
  /** 몇 개까지 담아 둘지. 오래된 것부터 빠진다. */
  max?: number;
  /** 넷째로 닮은 말보다 이만큼 더 닮아야 꺼냄. 낮추면 엉뚱한 게 딸려 옴 */
  gap?: number;
  /** 견줄 말이 이보다 적으면 안 꺼냄. 몇 줄 없으면 넷째가 뚝 떨어져 아무거나 앞서 보임 */
  least?: number;
  log?: (message: string) => void;
}

interface storedLines {
  text: string;
  at: number;
  /** 아직 지금 모델로 못 잰 말은 null */
  v: Float32Array | null;
}

/** 파일에 적는 모양. v 가 없으면 아직 못 잰 말 */
interface savedIndex {
  model: string;
  lines: { text: string; at: number; v?: string }[];
}

/** 몇 번째와 견주나. 같은 얘기를 세 번 했어도 셋 다 떠오르게 넷째 */
const RIVAL = 4;
/** 모델이 바뀐 뒤 한 번에 다시 재는 줄 수. 한꺼번에 하면 1분 넘게 CPU 를 다 씀 */
const REMEASURE_AT_ONCE = 60;

/** 축 하나를 한 바이트로. 768축 2000줄이 JSON 숫자로는 30MB, 이렇게는 2MB. 닮은 정도의 차이는 0.002 안쪽 */
export function pack(v: ArrayLike<number> & Iterable<number>): string {
  let top = 0;
  for (const x of v) top = Math.max(top, Math.abs(x));
  return Buffer.from(Int8Array.from(v, (x) => Math.round((x / (top || 1)) * 127)).buffer).toString('base64');
}

export function unpack(saved: string): Float32Array {
  const v = Float32Array.from(new Int8Array(Buffer.from(saved, 'base64')));
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
}

/** 두 벡터가 얼마나 닮았나 (둘 다 길이 1 로 맞춰져 있다고 본다). */
export function similarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += (a[i] as number) * (b[i] as number);
  return sum;
}

export class meaningMemory {
  private readonly stored: storedLines[] = [];
  private readonly max: number;
  private readonly gap: number;
  private readonly least: number;
  private readonly log: (message: string) => void;
  private storing = false;
  /** store 가 도는 사이에 지운 낱말. 이미 떠 온 줄이 뒤늦게 담기는 것을 막음 */
  private forgotten: string[] = [];

  constructor(private readonly options: MeaningMemoryOptions) {
    this.max = options.max ?? 2000;
    this.gap = options.gap ?? options.measure.gap ?? meaningModel.gap;
    this.least = options.least ?? 16;
    this.log = options.log ?? (() => {});
    this.read();
  }

  get storedCount(): number {
    return this.stored.length;
  }

  /** 말을 걸려는 기척이 보이면 미리 깨움. 담긴 게 없으면 찾을 것도 없어 안 깨움 */
  warm(): void {
    if (this.stored.length > 0) this.options.measure.warm?.();
  }

  private read(): void {
    const path = this.options.path;
    if (path === undefined || existsSync(path) === false) return;
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<savedIndex> | savedIndex['lines'];
      // 모델 이름이 없던 때의 색인은 줄 목록만 있음. 한 번 다시 적으면 이 갈래는 안 탐 (2027-06 뒤 지워도 됨)
      const saved: Partial<savedIndex> = Array.isArray(parsed) ? { lines: parsed } : parsed;
      const same = saved.model === this.options.measure.model;
      for (const line of saved.lines ?? []) {
        if (typeof line?.text !== 'string') continue;
        // 모델이 다르면 벡터만 버림. 말은 남겨 store 가 뒤에서 다시 잼
        this.stored.push({ text: line.text, at: line.at, v: same && typeof line.v === 'string' ? unpack(line.v) : null });
      }
    } catch {
      // 깨진 색인 하나 때문에 얘가 못 뜨면 안 된다. 없는 셈 치고 다시 담는다.
    }
  }

  private write(): boolean {
    const path = this.options.path;
    if (path === undefined) return true;
    try {
      mkdirSync(dirname(path), { recursive: true });
      const lines = this.stored.map(({ text, at, v }) => (v === null ? { text, at } : { text, at, v: pack(v) }));
      // 쓰다 꺼지면 옛말까지 잃으므로 옆에 다 쓴 뒤 바꿔 끼움
      writeFileSync(`${path}.new`, JSON.stringify({ model: this.options.measure.model, lines } satisfies savedIndex), 'utf8');
      renameSync(`${path}.new`, path);
      return true;
    } catch {
      // 못 남겨도 이번 판은 멀쩡하다.
      return false;
    }
  }

  /**
   * 그 낱말이 든 말을 지우고 몇 줄인지 돌려줌. 기준은 대화 기억의 `forget` 과 같음.
   * 대화에서만 지우면 여기 남은 사본이 다시 떠오름
   */
  forget(keyword: string): number {
    const needle = keyword.trim().toLowerCase();
    if (needle === '') return 0;
    if (this.storing) this.forgotten.push(needle);
    const kept = this.stored.filter((line) => line.text.toLowerCase().includes(needle) === false);
    const removed = this.stored.length - kept.length;
    if (removed === 0) return 0;
    this.stored.splice(0, this.stored.length, ...kept);
    const saved = this.write();
    this.log(`뜻 색인에서 ${removed}줄 지웠다${saved ? '' : '. 파일에는 못 적었다. 껐다 켜면 되살아난다'}`);
    return removed;
  }

  private wasForgotten(text: string): boolean {
    const lower = text.toLowerCase();
    return this.forgotten.some((needle) => lower.includes(needle));
  }

  /** 이미 담긴 말인가. */
  private has(text: string): boolean {
    return this.stored.some((line2) => line2.text === text);
  }

  /**
   * 오간 말을 색인에 담는다. **뒤에서 돈다**. 부르는 쪽은 기다리지 않는다.
   *
   * 이미 담긴 것은 건너뛰므로 몇 번을 불러도 값이 안 든다.
   * 모델이 바뀌어 벡터를 잃은 옛말도 여기서 최근 것부터 조금씩 다시 잼.
   */
  async store(entries: readonly MemoryEntry[]): Promise<number> {
    if (this.storing) return 0;
    this.storing = true;
    let storedCount = 0;
    try {
      for (const e of entries) {
        const content2 = (e.text ?? '').trim();
        // 아주 짧은 말은 뜻이 없다. 응 뭐가 색인을 채우면 아무거나 닮아 보인다.
        if (content2.length < 6 || this.has(content2) || this.wasForgotten(content2)) continue;
        const v = await this.options.measure.measure(content2, 'stored');
        if (v === null) break; // 재는 쪽이 아직 준비 안 됐다. 다음에 다시.
        if (this.wasForgotten(content2)) continue; // 재는 사이에 지워짐
        this.stored.push({ text: content2, at: e.at, v: Float32Array.from(v) });
        storedCount += 1;
      }
      if (this.stored.length > this.max) this.stored.splice(0, this.stored.length - this.max);
      const lost = this.stored.filter((line) => line.v === null);
      let again = 0;
      for (const line of lost.slice(-REMEASURE_AT_ONCE).reverse()) {
        const v = await this.options.measure.measure(line.text, 'stored');
        if (v === null) continue; // 한 줄이 늘 실패해도 나머지는 잼
        line.v = Float32Array.from(v);
        again += 1;
      }
      if (storedCount + again > 0) {
        this.write();
        this.log(`뜻 색인에 ${storedCount}줄 담았다 (총 ${this.stored.length}${again > 0 ? `, 새 모델로 다시 잰 옛말 ${again}, 남은 ${lost.length - again}` : ''})`);
      }
    } finally {
      this.storing = false;
      this.forgotten = [];
    }
    return storedCount;
  }

  /**
   * 뜻이 닮은 옛 말을 꺼낸다. 준비 안 됐거나 닮은 게 없으면 빈 목록.
   *
   * 몇 점을 넘었나로는 안 가림. 짧은 한국어는 상관없는 말끼리도 점수가 높고, 그 높이가 물음마다 다름.
   * 대신 담긴 말 가운데 혼자 튀는지를 봄. 비슷한 말이 넷 넘게 담긴 얘기는 서로를 가려 안 떠오름
   *
   * 방금 나눈 말은 뺀다. 두뇌가 이미 보고 있는 걸 또 붙이면 자리만 먹는다.
   */
  async find(
    question: string,
    options: { count?: number; toDrop?: ReadonlySet<string> } = {},
  ): Promise<{ text: string; similar: number }[]> {
    const content3 = question.trim();
    if (content3.length < 2 || this.stored.length === 0) return [];
    const v = await this.options.measure.measure(content3, 'asked');
    if (v === null) return [];

    const toDrop = options.toDrop ?? new Set<string>();
    const ranked = this.stored
      .filter((line3) => toDrop.has(line3.text) === false && line3.text !== content3)
      .flatMap((line4) => (line4.v === null ? [] : [{ text: line4.text, similar: similarity(v, line4.v) }]))
      .sort((a, b) => b.similar - a.similar);
    if (ranked.length < Math.max(this.least, RIVAL)) return [];
    const rival = (ranked[RIVAL - 1] as { similar: number }).similar;
    return ranked.filter((r) => r.similar - rival >= this.gap).slice(0, options.count ?? 3);
  }
}

/**
 * 옆에 깔린 작은 모델로 뜻을 재는 자리.
 *
 * **처음 한 번은 라이브러리와 모델을 받아 오느라 오래 걸린다**. 받은 것은 `folder` 에 남음. 그래서 부르는 쪽을
 * 기다리게 하지 않는다. 준비될 때까지는 `null` 을 돌려주고, 준비되면 그때부터 잰다.
 * 91회차에서 목소리에 쓴 규율과 같다: 무거운 건 뒤에서 켜고, 그 사이엔 하던 대로 한다.
 *
 * 모델은 따로 띄운 프로세스에 삶. 서버 안에 두면 한 번 쓴 뒤로 855MB 를 계속 쥐고 있고, 치워도 430MB 가 남음
 * (실측 2026-12-24, 옛 모델). 안 쓰면 프로세스째 끝내서 다 돌려줌. 늘 떠 있는 프로그램이라 무게가 곧 거슬림
 */
export function measureWithSmallModel(options: { model?: MeaningModel; folder?: string; retryMs?: number; idleMs?: number; child?: string; log?: (m: string) => void } = {}): MeaningMeasure {
  const model = options.model ?? meaningModel;
  const idleMs = options.idleMs ?? 3 * 60_000;
  // 켤 때 인터넷이 없었을 뿐일 수 있음. 부를 때마다 다시 띄우면 시끄러우므로 한참 뒤에
  const retryMs = options.retryMs ?? 30 * 60_000;
  const log = options.log ?? (() => {});
  let child: ChildProcess | null = null;
  let ready = false;
  let unavailableUntil = 0;
  let rest: NodeJS.Timeout | undefined;
  let asked = 0;
  const waiting = new Map<number, (v: readonly number[] | null) => void>();

  const gone = (): void => {
    clearTimeout(rest);
    child = null;
    ready = false;
    for (const answer of waiting.values()) answer(null);
    waiting.clear();
  };
  const restLater = (): void => {
    clearTimeout(rest);
    rest = setTimeout(() => child?.kill(), idleMs);
    rest.unref();
  };
  const prepare = (): void => {
    if (child !== null || Date.now() < unavailableUntil) return;
    const start = Date.now();
    const made = fork(options.child ?? join(__dirname, 'meaning-child.js'), [JSON.stringify(model), options.folder ?? ''], { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] } as Parameters<typeof fork>[2]);
    child = made;
    made.on('message', (raw) => {
      const said = raw as { ready?: boolean; failed?: string; note?: string; id?: number; v?: number[] | null };
      if (said.ready === true) {
        ready = true;
        log(`뜻 재는 자리가 준비됐다 (${Math.round((Date.now() - start) / 1000)}초)`);
        restLater();
      } else if (said.note !== undefined) {
        log(said.note);
      } else if (said.failed !== undefined) {
        unavailableUntil = Date.now() + retryMs;
        log(`뜻을 못 재게 됐다. 낱말로만 찾는다: ${said.failed}`);
      } else if (said.id !== undefined) {
        waiting.get(said.id)?.(said.v ?? null);
        waiting.delete(said.id);
      }
    });
    made.on('error', (e) => {
      unavailableUntil = Date.now() + retryMs;
      log(`뜻을 못 재게 됐다. 낱말로만 찾는다: ${e.message}`);
      gone();
    });
    made.on('exit', () => {
      // 뜨기도 전에 말없이 죽음 (메모리 부족 등). 바로 다시 띄우면 말할 때마다 되풀이됨
      if (child === made && ready === false && Date.now() >= unavailableUntil) {
        unavailableUntil = Date.now() + retryMs;
        log('뜻 재는 자리가 뜨다 말고 끝났다. 낱말로만 찾는다');
      }
      gone();
    });
    // 이것 때문에 서버가 못 끝나면 안 됨
    made.unref();
    made.channel?.unref();
  };

  return {
    // 담는 말에 붙인 글이 바뀌어도 옛 벡터를 못 쓰므로 이름에 넣음
    model: `${model.name} ${model.dtype} ${model.stored}`,
    gap: model.gap,
    warm: prepare,
    measure(content6: string, as: 'asked' | 'stored'): Promise<readonly number[] | null> {
      if (!ready || child === null) {
        prepare();
        return Promise.resolve(null);
      }
      restLater();
      asked += 1;
      const id = asked;
      return new Promise((done) => {
        waiting.set(id, done);
        child?.send({ id, text: model[as] + content6 }, (e) => {
          if (e === null) return;
          waiting.delete(id);
          done(null);
        });
      });
    },
  };
}
