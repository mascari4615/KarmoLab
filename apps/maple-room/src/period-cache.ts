/**
 * 읽기 묶음 캐시 (방 x 기간). 방 기본 기간과 보는 사람 기간을 따로 담음 (점검 7차 하6).
 * 보는 사람 기간 (?from&to) 은 누구나 모의 경로로 수천 조합을 부를 수 있어, 한 칸에 담으면 실제 방의 기본 결과가 밀려 매번 다시 계산됨.
 * 방 기본은 ROOM_MAX (방 20개 + 모의 방 변형), 보는 사람 기간은 VIEWER_MAX 칸. 둘 다 오래 안 쓴 것부터 버림
 */
import type { Period } from './period.ts';

export const PERIOD_CACHE_ROOM_MAX = 32;
export const PERIOD_CACHE_VIEWER_MAX = 8;

export class PeriodCache<T> {
  private readonly room = new Map<string, { key: string; body: T }>();
  private readonly viewer = new Map<string, { key: string; body: T }>();

  private readonly roomMax: number;
  private readonly viewerMax: number;

  constructor(roomMax = PERIOD_CACHE_ROOM_MAX, viewerMax = PERIOD_CACHE_VIEWER_MAX) {
    this.roomMax = roomMax;
    this.viewerMax = viewerMax;
  }

  private mapOf(p: Pick<Period, 'source'>) {
    return p.source === 'viewer' ? this.viewer : this.room;
  }

  /** 열쇠 (key) 가 같을 때만 담아 둔 값 */
  get(id: string, key: string, p: Pick<Period, 'source'>): T | undefined {
    const m = this.mapOf(p);
    const hit = m.get(id);
    if (!hit || hit.key !== key) return undefined;
    m.delete(id);
    m.set(id, hit);
    return hit.body;
  }

  set(id: string, key: string, p: Pick<Period, 'source'>, body: T): void {
    const m = this.mapOf(p);
    m.delete(id);
    m.set(id, { key, body });
    const max = p.source === 'viewer' ? this.viewerMax : this.roomMax;
    while (m.size > max) m.delete(m.keys().next().value!);
  }

  /** 시험용 크기 */
  get sizes(): { room: number; viewer: number } {
    return { room: this.room.size, viewer: this.viewer.size };
  }
}
