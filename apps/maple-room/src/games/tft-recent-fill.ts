/**
 * 최근 판 채우기. 방마다 한 줄기, 방 잠금 밖에서 뒤로 돎 (갱신 응답과 친구 추가를 막지 않음)
 * - 멤버마다: 최근 판 id 목록 한 번 -> 처음 보는 판만 상세. 멤버 사이를 돌아가며 한 판씩 (몫이 모자라도 모두 조금씩, 최신 판부터)
 * - 랭크 판이 20개가 안 차고 첫 쪽이 꽉 찼으면 둘째 쪽까지 한 번만 (TFT match-v1 목록에 큐 거르기가 없음). 그 이상은 안 감
 * - 멈춤: 남길 몫에 닿음 (mayCall), 한도나 키 거절, 연달아 셋 실패. 받은 만큼은 저장돼 있고 나머지는 다음 갱신이 이어 받음
 * - 상세 하나의 실패는 그 판만 건너뜀 (본 것으로 기억하지 않아 다음 갱신에 다시)
 */
import { TransientError, type CallMeter } from '../collect/nexon.ts';
import type { GameAdapter } from './adapter.ts';
import { RECENT_PAGE, addRecent, emptyRecent, knowsGame, type RecentLog } from './tft/recent.ts';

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
  /** 방이 살아 있고 종료 중이 아님 */
  alive(): boolean;
  save(): void;
}

/** 멤버 하나의 할 일. ids null = 목록을 아직 안 받음 */
interface Work {
  page: 0 | 1;
  ids: string[] | null;
  fullPage: boolean;
  failed: number;
}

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
    job.done = this.run(queue, port)
      .catch((error) => console.error('[maple-room] 최근 판 채우기 실패:', error))
      .finally(() => {
        this.jobs.delete(code);
        port.save();
      });
  }

  private async run(queue: Map<RecentOwner, Work>, port: FillPort): Promise<void> {
    let streak = 0;
    let steps = 0;
    while (queue.size) {
      for (const [member, work] of [...queue]) {
        if (!port.alive() || !port.mayCall()) return;
        if (member.hidden) {
          queue.delete(member);
          continue;
        }
        try {
          if (await step(member, work, port)) queue.delete(member);
          streak = 0;
        } catch (error) {
          if (error instanceof Error && STOP_ERRORS.includes(error.message)) return;
          streak += 1;
          if (!(error instanceof TransientError)) console.error('[maple-room] 최근 판 하나 실패:', error instanceof Error ? error.message : error);
          // 목록부터 실패한 멤버는 다음 갱신에
          if (work.ids === null) queue.delete(member);
          else work.failed += 1;
          if (streak >= MAX_FAIL_STREAK) return;
        }
        steps += 1;
        if (steps % SAVE_EVERY === 0) port.save();
      }
    }
  }
}

/** 한 걸음 = 호출 하나까지. 그 멤버가 끝났으면 true */
async function step(member: RecentOwner, work: Work, { adapter, meter }: FillPort): Promise<boolean> {
  const log = member.recent!;
  const puuid = member.puuid!;
  if (work.ids === null) {
    const ids = await adapter.recentIds!(puuid, work.page * RECENT_PAGE, RECENT_PAGE, meter);
    work.fullPage = ids.length >= RECENT_PAGE;
    work.ids = ids.filter((id) => !knowsGame(log, id));
  } else if (work.ids.length) {
    addRecent(log, await adapter.recentGame!(puuid, work.ids.shift()!, meter));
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
