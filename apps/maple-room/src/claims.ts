/**
 * 라이엇 계정 본인 확인. 공식 로그인 (RSO) 은 운영 키 전용이라, 지정한 기본 아이콘으로 바꿨는지로 확인.
 * - 기본 아이콘 1~28 은 모든 계정이 가짐. 확인하는 계정과 대상마다 정해진 것 하나 (다시 뽑아 주인의 평소 아이콘을 노리지 못하게). 지금 것과 평소 것은 뺌. 10분 안에 확인
 * - 이미 확인된 계정은 풀기 전에 못 가져감 (풀기 = 본인이나 방 편집자)
 * - 지정과 횟수는 메모리에만. 결과는 Member.claim. 순수 상태만 다루고 라이엇 호출은 store 가 함
 */
import crypto from 'node:crypto';

export const CLAIM_TTL_MS = 10 * 60_000;
/** 계정 하나의 하루 라이엇 조회 상한. 보기 링크만 가진 사람이 방 몫을 다 쓰지 못하게 */
export const CLAIM_CALLS_PER_DAY = 20;
const STARTER_ICONS = 28;

export interface Claim {
  /** KarmoLab 계정 id. 화면에는 안 나감 */
  accountId: string;
  at: number;
  /** 이 확인으로 묶음에 들어감. 풀면 묶음에서도 뺌 (손으로 묶은 것은 그대로) */
  joined?: true;
}

export class ClaimDesk {
  private readonly open = new Map<string, { icon: number; until: number }>();
  private calls = { day: '', used: new Map<string, number>() };

  /** 오늘 조회 한 번. 넘으면 false */
  spend(accountId: string, day: string, limit = CLAIM_CALLS_PER_DAY): boolean {
    if (this.calls.day !== day) this.calls = { day, used: new Map() };
    const used = this.calls.used.get(accountId) ?? 0;
    if (used >= limit) return false;
    this.calls.used.set(accountId, used + 1);
    return true;
  }

  /** 지정. 안 지난 지정이 있으면 그대로. avoid = 지금 아이콘과 평소 아이콘 */
  start(key: string, avoid: Array<number | undefined>, now: number): number {
    for (const [k, v] of this.open) if (v.until <= now) this.open.delete(k);
    const open = this.open.get(key);
    if (open) return open.icon;
    const pool = Array.from({ length: STARTER_ICONS }, (_, i) => i + 1);
    const first = crypto.createHash('sha256').update(key).digest().readUInt32BE(0) % STARTER_ICONS;
    const icon = [...pool.slice(first), ...pool.slice(0, first)].find((i) => !avoid.includes(i))!;
    this.open.set(key, { icon, until: now + CLAIM_TTL_MS });
    return icon;
  }

  /** 지정한 아이콘. 없거나 지났으면 null */
  wanted(key: string, now: number): number | null {
    const task = this.open.get(key);
    return task && task.until > now ? task.icon : null;
  }

  done(key: string): void {
    this.open.delete(key);
  }
}
