import { fork, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
 * 뉴로 쪽이 오래된 것을 꺼내 쓰는 방식이 벡터다. 실측(2026-08-08): 마라탕은 매워서 못
 * 먹어 ↔ 매운 음식 싫어함 = **0.78**, 딴 얘기 = 0.39. 낱말은 하나도 안 겹친다.
 *
 * 규율 둘:
 * - **기다리게 하지 않는다.** 모델은 처음 뜰 때 수십 초가 걸린다. 준비 안 됐으면 이번
 *   turn 은 낱말 회상만 쓰고 넘어간다. 첫 소리까지가 이 프로젝트의 핵심 지표다(7, 65회차).
 * - **없어도 굴러간다.** 모델을 못 불러오면 뜻 회상만 빠지고 나머지는 그대로다.
 */
export interface MeaningMeasure {
  /** 글 하나를 벡터로. 못 재면 null. */
  measure: (content: string) => Promise<readonly number[] | null>;
  /** 곧 쓸 것 같으니 미리 깨움 */
  warm?: () => void;
}

export interface MeaningMemoryOptions {
  /** 색인을 담아 둘 파일. 없으면 이 프로세스에서만 산다. */
  path?: string;
  measure: MeaningMeasure;
  /** 몇 개까지 담아 둘지. 오래된 것부터 빠진다. */
  max?: number;
  /** 이보다 안 닮았으면 안 꺼낸다. 낮추면 엉뚱한 게 딸려 온다. */
  threshold?: number;
  log?: (message: string) => void;
}

interface storedLines {
  text: string;
  at: number;
  v: number[];
}

/** 두 벡터가 얼마나 닮았나 (둘 다 길이 1 로 맞춰져 있다고 본다). */
export function similarity(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += (a[i] as number) * (b[i] as number);
  return sum;
}

export class meaningMemory {
  private readonly stored: storedLines[] = [];
  private readonly max: number;
  private readonly threshold: number;
  private readonly log: (message: string) => void;
  private storing = false;

  constructor(private readonly options: MeaningMemoryOptions) {
    this.max = options.max ?? 2000;
    this.threshold = options.threshold ?? 0.5;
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
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as storedLines[];
      if (Array.isArray(parsed)) {
        for (const line of parsed) {
          if (typeof line?.text === 'string' && Array.isArray(line.v)) this.stored.push(line);
        }
      }
    } catch {
      // 깨진 색인 하나 때문에 얘가 못 뜨면 안 된다. 없는 셈 치고 다시 담는다.
    }
  }

  private write(): void {
    const path = this.options.path;
    if (path === undefined) return;
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, JSON.stringify(this.stored), 'utf8');
    } catch {
      // 못 남겨도 이번 판은 멀쩡하다.
    }
  }

  /** 이미 담긴 말인가. */
  private has(text: string): boolean {
    return this.stored.some((line2) => line2.text === text);
  }

  /**
   * 오간 말을 색인에 담는다. **뒤에서 돈다**. 부르는 쪽은 기다리지 않는다.
   *
   * 이미 담긴 것은 건너뛰므로 몇 번을 불러도 값이 안 든다.
   */
  async store(entries: readonly MemoryEntry[]): Promise<number> {
    if (this.storing) return 0;
    this.storing = true;
    let storedCount = 0;
    try {
      for (const e of entries) {
        const content2 = (e.text ?? '').trim();
        // 아주 짧은 말은 뜻이 없다. 응 뭐가 색인을 채우면 아무거나 닮아 보인다.
        if (content2.length < 6 || this.has(content2)) continue;
        const v = await this.options.measure.measure(content2);
        if (v === null) break; // 재는 쪽이 아직 준비 안 됐다. 다음에 다시.
        this.stored.push({ text: content2, at: e.at, v: [...v] });
        storedCount += 1;
      }
      if (this.stored.length > this.max) this.stored.splice(0, this.stored.length - this.max);
      if (storedCount > 0) {
        this.write();
        this.log(`뜻 색인에 ${storedCount}줄 담았다 (총 ${this.stored.length})`);
      }
    } finally {
      this.storing = false;
    }
    return storedCount;
  }

  /**
   * 뜻이 닮은 옛 말을 꺼낸다. 준비 안 됐거나 닮은 게 없으면 빈 목록.
   *
   * 방금 나눈 말은 뺀다. 두뇌가 이미 보고 있는 걸 또 붙이면 자리만 먹는다.
   */
  async find(
    question: string,
    options: { count?: number; toDrop?: ReadonlySet<string> } = {},
  ): Promise<{ text: string; similar: number }[]> {
    const content3 = question.trim();
    if (content3.length < 2 || this.stored.length === 0) return [];
    const v = await this.options.measure.measure(content3);
    if (v === null) return [];

    const toDrop = options.toDrop ?? new Set<string>();
    return this.stored
      .filter((line3) => toDrop.has(line3.text) === false && line3.text !== content3)
      .map((line4) => ({ text: line4.text, similar: similarity(v, line4.v) }))
      .filter((r) => r.similar >= this.threshold)
      .sort((a, b) => b.similar - a.similar)
      .slice(0, options.count ?? 3);
  }
}

/**
 * 옆에 깔린 작은 모델로 뜻을 재는 자리.
 *
 * **처음 뜰 때 수십 초 걸린다**(실측 54초, 모델을 받아 오는 시간 포함). 그래서 부르는 쪽을
 * 기다리게 하지 않는다. 준비될 때까지는 `null` 을 돌려주고, 준비되면 그때부터 잰다.
 * 91회차에서 목소리에 쓴 규율과 같다: 무거운 건 뒤에서 켜고, 그 사이엔 하던 대로 한다.
 *
 * 모델은 따로 띄운 프로세스에 삶. 서버 안에 두면 한 번 쓴 뒤로 855MB 를 계속 쥐고 있고, 치워도 430MB 가 남음
 * (실측 2026-12-24). 안 쓰면 프로세스째 끝내서 다 돌려줌. 늘 떠 있는 프로그램이라 무게가 곧 거슬림
 */
export function measureWithSmallModel(options: { model?: string; idleMs?: number; child?: string; log?: (m: string) => void } = {}): MeaningMeasure {
  const model = options.model ?? 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
  const idleMs = options.idleMs ?? 3 * 60_000;
  const log = options.log ?? (() => {});
  let child: ChildProcess | null = null;
  let ready = false;
  let unavailable = false;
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
    if (child !== null || unavailable) return;
    const start = Date.now();
    const made = fork(options.child ?? join(__dirname, 'meaning-child.js'), [model], { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] } as Parameters<typeof fork>[2]);
    child = made;
    made.on('message', (raw) => {
      const said = raw as { ready?: boolean; failed?: string; id?: number; v?: number[] | null };
      if (said.ready === true) {
        ready = true;
        log(`뜻 재는 자리가 준비됐다 (${Math.round((Date.now() - start) / 1000)}초)`);
        restLater();
      } else if (said.failed !== undefined) {
        unavailable = true;
        log(`뜻을 못 재게 됐다. 낱말로만 찾는다: ${said.failed}`);
      } else if (said.id !== undefined) {
        waiting.get(said.id)?.(said.v ?? null);
        waiting.delete(said.id);
      }
    });
    made.on('error', (e) => {
      unavailable = true;
      log(`뜻을 못 재게 됐다. 낱말로만 찾는다: ${e.message}`);
      gone();
    });
    made.on('exit', gone);
    // 이것 때문에 서버가 못 끝나면 안 됨
    made.unref();
    made.channel?.unref();
  };

  return {
    warm: prepare,
    measure(content6: string): Promise<readonly number[] | null> {
      if (!ready || child === null) {
        prepare();
        return Promise.resolve(null);
      }
      restLater();
      asked += 1;
      const id = asked;
      return new Promise((done) => {
        waiting.set(id, done);
        child?.send({ id, text: content6 }, (e) => {
          if (e === null) return;
          waiting.delete(id);
          done(null);
        });
      });
    },
  };
}
