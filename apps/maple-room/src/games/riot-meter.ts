/**
 * Riot 하루 호출 계량기 (넥슨 900/일 예산과 완전히 따로)
 * - 상한 기본 1000, 환경 변수 RIOT_DAILY_CAP 으로 조정
 * - 날짜는 KST. 파일 경로를 주면 재시작해도 그날 쓴 수 유지 (없으면 메모리만)
 * - 429 재시도는 클라이언트 안쪽 호출이라 세지 않음 (상한은 어림잡은 안전선)
 */
import fs from 'node:fs';
import path from 'node:path';
import { kstDay } from './tft/stats.ts';

export const RIOT_DEFAULT_DAILY_CAP = 10_000;

/** 양의 정수 환경 변수, 아니면 기본값 */
export function riotDailyCap(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : RIOT_DEFAULT_DAILY_CAP;
}

export class RiotMeter {
  private readonly cap: number;
  private readonly now: () => number;
  private readonly filePath: string;
  private day = '';
  private count = 0;

  constructor(cap = RIOT_DEFAULT_DAILY_CAP, now: () => number = () => Date.now(), filePath = '') {
    this.cap = cap;
    this.now = now;
    this.filePath = filePath;
    this.load();
  }

  private load(): void {
    if (!this.filePath) return;
    try {
      const saved = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as { day?: unknown; count?: unknown };
      if (typeof saved.day === 'string' && typeof saved.count === 'number' && Number.isFinite(saved.count)) {
        this.day = saved.day;
        this.count = saved.count;
      }
    } catch {
      /* 파일 없음이나 깨짐 = 오늘 0 */
    }
  }

  private roll(): void {
    const today = kstDay(this.now());
    if (this.day !== today) {
      this.day = today;
      this.count = 0;
    }
  }

  /** 오늘 남은 호출 수 */
  get left(): number {
    this.roll();
    return Math.max(0, this.cap - this.count);
  }

  /** 호출 하나 차감. 상한이면 Error('budget') */
  spend(): void {
    this.roll();
    if (this.count >= this.cap) throw new Error('budget');
    this.count += 1;
    this.persist();
  }

  private persist(): void {
    if (!this.filePath) return;
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify({ day: this.day, count: this.count }));
      fs.renameSync(tmp, this.filePath);
    } catch (error) {
      console.error('[maple-room] Riot 호출 수 저장 실패:', (error as NodeJS.ErrnoException).code ?? error);
    }
  }
}
