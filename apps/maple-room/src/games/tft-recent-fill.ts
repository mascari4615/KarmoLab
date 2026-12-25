/**
 * 최근 판 채우기. 방마다 한 줄기, 방 잠금 밖에서 뒤로 돎 (갱신 응답과 친구 추가를 막지 않음)
 * - 멤버마다: 최근 판 id 목록 한 번 -> 처음 보는 판만 상세. 멤버 사이를 돌아가며 한 판씩 (몫이 모자라도 모두 조금씩, 최신 판부터)
 * - 그다음 (fillOlder): 사람마다 판 번호를 끝까지 (최대 1000) 받아 두고 이번 시즌 판을 한 사람씩 전부 받음. 몫이 넉넉할 때만
 * - 랭크 판이 20개가 안 차고 첫 쪽이 꽉 찼으면 둘째 쪽까지 한 번만 (TFT match-v1 목록에 큐 거르기가 없음). 그 이상은 안 감
 * - 멈춤: 남길 몫에 닿음 (mayCall), 한도나 키 거절, 연달아 셋 실패. 받은 만큼은 저장돼 있고 나머지는 다음 갱신이 이어 받음
 * - 상세 하나의 실패는 그 판만 건너뜀 (본 것으로 기억하지 않아 다음 갱신에 다시)
 */
import { TransientError, type CallMeter } from '../collect/nexon.ts';
import type { GameAdapter } from './adapter.ts';
import { DEEP_IDS, RECENT_PAGE, addRecent, currentSeason, emptyRecent, knowsGame, mergeIds, newestAt, type RecentLog } from './tft/recent.ts';

/** 저장소 멤버에서 채우기가 쓰는 칸 */
export interface RecentOwner {
  puuid?: string;
  hidden?: boolean;
  recent?: RecentLog;
}

export interface FillPort {
  adapter: GameAdapter;
  meter: CallMeter;
  /** 호출 하나 더 해도 되나 (추가와 갱신 몫을 남김) */
  mayCall(): boolean;
  /** 겹치는 판 찾기 (급하지 않음) 에 호출을 써도 되나. 친구 추가, 추천, 갱신 몫을 크게 남김 */
  mayDig(): boolean;
  /** 방의 보이는 롤토체스 멤버 전부 (겹치는 판 찾기) */
  members(): RecentOwner[];
  /** 방이 살아 있고 종료 중이 아님 */
  alive(): boolean;
  save(): void;
  /** 저장된 것보다 새 판이 들어옴 (방이 살아 있다는 표시) */
  played?(): void;
}

/** 멤버 하나의 할 일. ids null = 목록을 아직 안 받음 */
interface Work {
  page: 0 | 1;
  ids: string[] | null;
  fullPage: boolean;
  failed: number;
}

/** 판 번호 목록 한 번에 받는 수 */
const ID_PAGE = 100;
/** 중간 저장 간격 (상세 수). 한도 대기로 몇 분 걸려도 받은 판을 잃지 않게 */
const SAVE_EVERY = 20;
const MAX_FAIL_STREAK = 3;
const STOP_ERRORS = ['budget', 'quota', 'no_key'];

export class TftRecentFiller {
  private readonly jobs = new Map<string, { queue: Map<RecentOwner, Work>; done: Promise<void> }>();

  isFilling(code: string): boolean {
    return this.jobs.has(code);
  }

  async idle(code: string): Promise<void> {
    await this.jobs.get(code)?.done;
  }

  codes(): string[] {
    return [...this.jobs.keys()];
  }

  /** 채울 멤버 넣기. 이미 도는 방이면 그 줄기에 합류 */
  start(code: string, members: RecentOwner[], port: FillPort): void {
    const running = this.jobs.get(code);
    const queue = running?.queue ?? new Map<RecentOwner, Work>();
    for (const m of members) {
      if (!m.puuid || queue.has(m)) continue;
      m.recent ??= emptyRecent(RECENT_PAGE);
      // 비랭크를 안 남기던 옛 저장본: 봤다고만 적은 판을 한 번 다시 받음
      if (!m.recent.kinds) {
        m.recent.kinds = true;
        m.recent.old = m.recent.seen;
        m.recent.seen = [];
        delete m.recent.deep;
      }
      queue.set(m, { page: 0, ids: null, fullPage: false, failed: 0 });
    }
    if (running || !queue.size) return;
    const job = { queue, done: Promise.resolve() };
    this.jobs.set(code, job);
    job.done = (async () => {
      // 겹치는 판을 찾는 동안 들어온 멤버가 있으면 그 최근 판부터 다시
      do {
        if (!(await this.run(queue, port))) return;
        await fillOlder(port, () => queue.size > 0);
      } while (queue.size);
    })()
      .catch((error) => console.error('[maple-room] 최근 판 채우기 실패:', error))
      .finally(() => {
        this.jobs.delete(code);
        port.save();
      });
  }

  /** 큐를 다 비웠으면 true. 몫, 한도, 연속 실패로 멈췄으면 false */
  private async run(queue: Map<RecentOwner, Work>, port: FillPort): Promise<boolean> {
    let streak = 0;
    let steps = 0;
    while (queue.size) {
      for (const [member, work] of [...queue]) {
        if (!port.alive() || !port.mayCall()) return false;
        if (member.hidden) {
          queue.delete(member);
          continue;
        }
        try {
          if (await step(member, work, port)) queue.delete(member);
          streak = 0;
        } catch (error) {
          if (error instanceof Error && STOP_ERRORS.includes(error.message)) return false;
          streak += 1;
          if (!(error instanceof TransientError)) console.error('[maple-room] 최근 판 하나 실패:', error instanceof Error ? error.message : error);
          // 목록부터 실패한 멤버는 다음 갱신에
          if (work.ids === null) queue.delete(member);
          else work.failed += 1;
          if (streak >= MAX_FAIL_STREAK) return false;
        }
        steps += 1;
        if (steps % SAVE_EVERY === 0) port.save();
      }
    }
    return true;
  }
}

/**
 * 최근 창 (40판) 밖의 판: 사람마다 판 번호를 길게 받아 이번 시즌의 모르는 판을 전부 받음. 방 순서대로 한 사람씩 끝까지, 그 안에서는 여럿이 한 판 (같이한 판) 부터.
 * 끝난 판의 상세는 판 저장에 남아 다시 호출하지 않음
 */
async function fillOlder(port: FillPort, interrupted: () => boolean): Promise<void> {
  const { adapter, meter } = port;
  const members = port.members().filter((m) => m.puuid && !m.hidden && m.recent);
  if (interrupted()) return;
  let streak = 0;
  let steps = 0;
  /** 호출 하나. 멈춰야 하면 false */
  const call = async (run: () => Promise<void>): Promise<boolean> => {
    if (interrupted() || !port.alive() || !port.mayCall() || !port.mayDig()) return false;
    try {
      await run();
      streak = 0;
    } catch (error) {
      if (error instanceof Error && STOP_ERRORS.includes(error.message)) return false;
      if (!(error instanceof TransientError)) console.error('[maple-room] 지난 판 하나 실패:', error instanceof Error ? error.message : error);
      streak += 1;
    }
    steps += 1;
    if (steps % SAVE_EVERY === 0) port.save();
    return streak < MAX_FAIL_STREAK;
  };
  for (const m of members) {
    if (m.recent!.ids) continue;
    const ok = await call(async () => {
      // 목록 끝까지 (한 쪽이 덜 차면 끝)
      let ids: string[] = [];
      for (let start = 0; start < DEEP_IDS; start += ID_PAGE) {
        // 몫이 모자라 끊긴 목록은 안 남김. 남기면 나머지 판이 있는 줄 모르게 됨
        if (!port.mayDig()) return;
        const page = await adapter.recentIds!(m.puuid!, start, ID_PAGE, meter);
        ids = ids.concat(page);
        if (page.length < ID_PAGE) break;
      }
      m.recent!.ids = mergeIds(ids, []);
    });
    if (!ok) return;
  }
  const holders = new Map<string, number>();
  for (const m of members) for (const id of m.recent!.ids ?? []) holders.set(id, (holders.get(id) ?? 0) + 1);
  const wants = members.map((m) => ({
    m,
    ids: (m.recent!.ids ?? []).filter((id) => !knowsGame(m.recent!, id)).sort((a, b) => Number(holders.get(b)! > 1) - Number(holders.get(a)! > 1)),
  }));
  // 한 사람을 끝까지 받고 다음 사람. 다 받은 사람은 호출 없이 지나감
  for (const { m, ids } of wants) {
    while (ids.length) {
      const id = ids.shift()!;
      if (knowsGame(m.recent!, id)) continue;
      const got = await call(async () => {
        const game = await adapter.recentGame!(m.puuid!, id, meter);
        const season = currentSeason(members.map((x) => x.recent));
        // 지난 시즌 판은 화면에 안 씀. 번호 목록이 최신순이라 이 판부터 뒤는 모두 지난 시즌: 목록에서 자름.
        // 특별 모드 (other) 는 지금 해도 옛 세트 번호라 기준으로 안 씀
        if (season !== null && game.k !== 'other' && game.s !== undefined && game.s < season) {
          m.recent!.ids = m.recent!.ids!.slice(0, m.recent!.ids!.indexOf(id));
          const left = new Set(m.recent!.ids);
          ids.splice(0, ids.length, ...ids.filter((x) => left.has(x)));
          return;
        }
        addRecent(m.recent!, game);
      });
      if (!got) return;
    }
  }
}

/** 한 걸음 = 호출 하나까지. 그 멤버가 끝났으면 true */
async function step(member: RecentOwner, work: Work, { adapter, meter, played }: FillPort): Promise<boolean> {
  const log = member.recent!;
  const puuid = member.puuid!;
  if (work.ids === null) {
    const ids = await adapter.recentIds!(puuid, work.page * RECENT_PAGE, RECENT_PAGE, meter);
    work.fullPage = ids.length >= RECENT_PAGE;
    if (log.ids && work.page === 0) {
      if (ids.length >= RECENT_PAGE && !ids.some((id) => log.ids!.includes(id))) delete log.ids;
      else log.ids = mergeIds(ids, log.ids);
    }
    work.ids = ids.filter((id) => !knowsGame(log, id));
  } else if (work.ids.length) {
    const before = newestAt(log);
    addRecent(log, await adapter.recentGame!(puuid, work.ids.shift()!, meter));
    if (before && newestAt(log) > before) played?.();
  }
  // 둘째 쪽은 랭크 판이 화면 줄을 채우면 거기서 멈춤
  const enough = log.games.length + work.failed >= RECENT_PAGE;
  if (work.page === 1 && enough) work.ids = [];
  const left = work.ids.length;
  const nextPage = work.page === 0 && work.fullPage && !log.deep;
  log.todo = left + work.failed + (nextPage && log.games.length + work.failed + left < RECENT_PAGE ? RECENT_PAGE : 0);
  if (left) return false;
  if (nextPage && !enough) {
    work.page = 1;
    work.ids = null;
    return false;
  }
  if (work.page === 1 && !work.failed) log.deep = true;
  return true;
}
