/**
 * 매일 자동 수집 (WP8a). 방을 아무도 안 열어도 하루 한 번 어제 확정값, 장비, 심볼, 헥사를 받음.
 * - KST 02:10 이후 첫 확인 때 하루 한 번. 모든 방을 오늘 기록이 오래된 순으로 (store.dailyOrder), 방마다 store.runDaily
 * - 마지막 실행 날짜와 끝낸 방을 파일에 남김. 재시작해도 같은 날 다시 돌지 않고, 중간에 멈췄으면 남은 방만 이어서
 * - 실행 중 겹침 방지 (확인이 겹쳐도 하나만), 종료 신호 때 다음 방으로 넘어가지 않음
 * - 전역 예산이 다하면 그 게임만 멈춤 (넥슨 예산 = 메이플 방, Riot 한도 = TFT 방. 남은 방은 다음 날이나 방을 열 때)
 * - TFT 를 일부만 받은 방 (한도, 일시 오류) 은 끝낸 것으로 안 치고 DAILY_RETRY_MS 뒤 같은 날 다시 (방당 DAILY_MAX_ATTEMPTS 회까지)
 */
import fs from 'node:fs';
import path from 'node:path';
import { kstDate } from './nexon.ts';
import type { DailyControl, MapleRoomStore } from '../store.ts';
import type { GameId } from '../games/adapter.ts';
import { runWeeklyPass } from './weekly.ts';
import { runPacerPass } from './pacer.ts';

/** 매일 수집을 시작하는 KST 시각 (분). 넥슨 확정값 (2시) 뒤 여유 10분 */
export const DAILY_RUN_AFTER_MIN_KST = 2 * 60 + 10;
/** 시각 확인 간격 */
export const DAILY_CHECK_MS = 5 * 60e3;
/** 일부를 못 받은 방 (TFT 한도, 일시 오류) 을 같은 날 다시 도는 간격과 방당 최대 시도 수 (첫 시도 포함) */
export const DAILY_RETRY_MS = 30 * 60e3;
export const DAILY_MAX_ATTEMPTS = 3;
/** 게임별 멈춤 판정에 쓰는 게임 목록 (둘 다 멈추면 남은 방을 돌 필요 없음) */
const ALL_GAMES: readonly GameId[] = ['maple', 'tft', 'lol', 'steam', 'loa'];

interface RunFile {
  /** 마지막으로 시작한 KST 날짜 */
  day: string;
  /** 그날 끝낸 방 코드 */
  done: string[];
  /** 그날 실행을 끝냄 (모든 방을 돌았거나 예산 소진) */
  finished: boolean;
  /** 방별 그날 시도 수 (일부만 받아 다시 돌 방). 재시작해도 상한을 지킴 */
  attempts?: Record<string, number>;
}

export type DailyRunner = Pick<MapleRoomStore, 'dailyOrder' | 'runDaily' | 'budgetLeft'>;

export class DailyCollector {
  private readonly store: DailyRunner;
  private readonly filePath: string;
  private readonly now: () => number;
  private running: Promise<void> | null = null;
  private stopped = false;
  private timer: NodeJS.Timeout | undefined;
  private state: RunFile;
  /** 이 시각 전에는 다시 안 돎 (일부를 못 받은 방의 재시도 간격). 재시작하면 바로 */
  private retryNotBefore = 0;
  private readonly log: (line: string) => void;

  constructor(store: DailyRunner, filePath: string, now: () => number = () => Date.now(), log: (line: string) => void = (line) => console.log(line)) {
    this.store = store;
    this.filePath = filePath;
    this.now = now;
    this.log = log;
    this.state = this.load();
  }

  private load(): RunFile {
    try {
      const saved = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<RunFile>;
      if (typeof saved.day === 'string') {
        const attempts = saved.attempts && typeof saved.attempts === 'object' ? Object.fromEntries(Object.entries(saved.attempts).filter(([, n]) => typeof n === 'number')) : undefined;
        return { day: saved.day, done: Array.isArray(saved.done) ? saved.done.filter((c) => typeof c === 'string') : [], finished: saved.finished === true, ...(attempts ? { attempts } : {}) };
      }
    } catch {
      /* 파일 없음이나 깨짐 = 한 번도 안 돎 */
    }
    return { day: '', done: [], finished: false };
  }

  private save(): void {
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(this.state));
      fs.renameSync(tmp, this.filePath);
    } catch (error) {
      console.error('[maple-room] 매일 수집 기록 저장 실패:', (error as NodeJS.ErrnoException).code ?? error);
    }
  }

  /** 마지막 실행 날짜 (시험, 상태 확인) */
  get lastDay(): string {
    return this.state.day;
  }

  get isRunning(): boolean {
    return this.running !== null;
  }

  /** 지금 돌 차례인가. KST 02:10 이후이고 오늘 실행을 아직 안 끝냄 */
  due(): boolean {
    const ms = this.now();
    const kst = new Date(ms + 9 * 3600e3);
    if (kst.getUTCHours() * 60 + kst.getUTCMinutes() < DAILY_RUN_AFTER_MIN_KST) return false;
    if (this.state.day === kstDate(ms) && this.state.finished) return false;
    return ms >= this.retryNotBefore;
  }

  /** 시각 확인 한 번. 돌 차례면 시작하고 그 작업을 돌려줌. 실행 중이면 그 작업 */
  tick(): Promise<void> | null {
    if (this.stopped) return null;
    if (this.running) return this.running;
    if (!this.due()) return null;
    this.running = this.run().finally(() => (this.running = null));
    return this.running;
  }

  private async run(): Promise<void> {
    const today = kstDate(this.now());
    if (this.state.day !== today) this.state = { day: today, done: [], finished: false };
    this.save();
    const resumed = this.state.done.length;
    const before = this.store.budgetLeft;
    let rooms = 0;
    let stopReason = '';
    // 게임별 멈춤: 넥슨 예산 소진은 메이플 방만, Riot 한도와 키 거절은 TFT 방만 건너뜀 (서로의 방을 막지 않음)
    const ctl: DailyControl = { skip: new Set<GameId>(), stopped: new Set<GameId>() };
    const retryRooms: string[] = [];
    const retryAfter = this.now() + DAILY_RETRY_MS;
    for (const code of this.store.dailyOrder()) {
      if (this.stopped) {
        stopReason = 'stop';
        break;
      }
      if (this.state.done.includes(code)) continue;
      let result: Awaited<ReturnType<DailyRunner['runDaily']>>;
      try {
        result = await this.store.runDaily(code, { skip: new Set(ctl.stopped), stopped: ctl.stopped });
      } catch (error) {
        console.error('[maple-room] 매일 수집 방 실패:', error instanceof Error ? error.message : error);
        result = 'ok';
      }
      if (result === 'closing') {
        stopReason = 'stop';
        break;
      }
      // 게임을 모르는 실행기 (시험용 가짜) 의 budget 은 예전처럼 전체 멈춤
      if (result === 'budget' && !ctl.stopped.size) ALL_GAMES.forEach((g) => ctl.stopped.add(g));
      // 건드리지 않은 방과 키 문제 방은 끝낸 것으로 안 침 (이어 돌 때 다시)
      if (result === 'skipped' || result === 'no_key') continue;
      if (result === 'retry') {
        const attempts = (this.state.attempts ??= {});
        attempts[code] = (attempts[code] ?? 0) + 1;
        if (attempts[code] < DAILY_MAX_ATTEMPTS) {
          retryRooms.push(code);
          this.save();
          continue;
        }
        // 상한: 오늘은 포기 (내일 새로)
      }
      this.state.done.push(code);
      this.save();
      if (result === 'ok') rooms += 1;
      if (ALL_GAMES.every((g) => ctl.stopped.has(g))) break;
    }
    if (ctl.stopped.has('maple')) stopReason ||= 'budget';
    // 종료 신호로 멈춘 날은 끝냄 표시를 안 해서 재시작 뒤 남은 방만 이어서 돎. 다시 돌 방이 있으면 간격을 두고 같은 날 다시
    if (stopReason !== 'stop') {
      this.state.finished = !retryRooms.length;
      this.retryNotBefore = retryRooms.length ? retryAfter : 0;
    }
    this.save();
    // 방 코드는 보기 링크 비밀이라 로그에 안 남김
    this.log(`[maple-room] 매일 수집 ${today}: 방 ${rooms}개${resumed ? ` (이어서, 앞서 ${resumed}개)` : ''}, 넥슨 호출 ${Math.max(0, before - this.store.budgetLeft)}회${stopReason ? `, 멈춤 ${stopReason}` : ''}${ctl.stopped.has('tft') ? ', TFT 멈춤' : ''}${retryRooms.length ? `, 다시 돌 방 ${retryRooms.length}개` : ''}`);
    if (!stopReason && !retryRooms.length) await runPacerPass(this.store, this.now(), this.log, () => this.stopped); // 페이서 (방 몫, collect/pacer.ts)
    // 주간 계정 (WP8c) 은 모든 방을 끝낸 뒤, 방 몫과 상세 몫 분배에서 남는 전역 예산으로만 (우선순위 맨 뒤, store.weeklyReserve, collect/weekly.ts)
    if (!stopReason && !retryRooms.length) await runWeeklyPass(this.store, this.now(), this.log, () => this.stopped);
  }

  /** 주기 확인 시작. 바로 한 번 확인 (재시작 직후가 02:10 뒤면 그날 몫을 돎) */
  start(intervalMs = DAILY_CHECK_MS): void {
    this.stopped = false;
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref();
    void this.tick();
  }

  /** 종료 신호 때. 새 방으로 안 넘어가고, 진행 중인 방이 끝나기를 기다림 */
  async stop(): Promise<void> {
    this.stopped = true;
    clearInterval(this.timer);
    await this.running;
  }
}
