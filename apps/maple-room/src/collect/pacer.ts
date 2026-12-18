/**
 * 페이서 (B5) 매일 수집. 방 설정의 기준 캐릭터 하나를 하루 한 번 어제 확정값 (basic, stat = 2회) 으로.
 * - 매일 수집 (daily-run.ts) 이 모든 방을 끝낸 뒤 한 줄로 부름. 넥슨 몫은 그 방 몫 (store.pacerMeter, 오늘 기록 몫은 남김)
 * - 이미 그 날 확정값이 있으면 안 부름. 방 몫이 없으면 그 방은 건너뛰고, 전역 예산이 다하면 멈춤
 * - 등록 때 받은 실시간 점은 같은 날 확정값이 오면 교체 (room-settings.ts mergePacerPoint)
 * - 지난 날 채우기는 없음 (등록한 날부터 쌓임)
 */
import { confirmedUntil, type CallMeter, type NexonMapleClient, type Point } from './nexon.ts';
import type { PacerEntry } from '../room-settings.ts';

/** 매일 수집이 넘겨주는 저장소 (store.ts). 시험의 가짜 저장소에는 없어 건너뜀 */
export interface PacerHost {
  dailyOrder(): string[];
  pacerRooms?(): string[];
  getRoom?(code: string): { settings?: { pacer?: PacerEntry | null } } | null;
  pacerMeter?(code: string): CallMeter | null;
  savePacerPoint?(code: string, ocid: string, point: Point): void;
  readonly nexon?: NexonMapleClient;
}

/** 넥슨 호출 하나 = 날짜별 basic, stat (시험이 바꿈) */
export type PacerFetch = (ocid: string, date: string, meter: CallMeter) => Promise<Point | null>;

const errorCode = (error: unknown): string => (error instanceof Error ? error.message : '');

/** 돌려주는 값 = 점을 받은 방 수 */
export async function runPacerPass(host: PacerHost, nowMs: number, log: (line: string) => void, stopped: () => boolean, fetchPoint?: PacerFetch): Promise<number> {
  if (!host.pacerRooms || !host.getRoom || !host.pacerMeter || !host.savePacerPoint) return 0;
  if (!fetchPoint && !host.nexon?.hasKey) return 0;
  const nexon = host.nexon;
  const get: PacerFetch = fetchPoint ?? (async (ocid, date, meter) => (await nexon!.point(ocid, date, meter, false))?.point ?? null);
  const date = confirmedUntil(nowMs);
  let done = 0;
  let calls = 0;
  for (const code of host.pacerRooms()) {
    if (stopped()) break;
    const pacer = host.getRoom(code)?.settings?.pacer;
    if (!pacer || pacer.series.some((p) => p.d === date && !p.live)) continue;
    const meter = host.pacerMeter(code);
    if (!meter) continue;
    const counted: CallMeter = { spend: () => (meter.spend(), (calls += 1)) };
    try {
      const point = await get(pacer.ocid, date, counted);
      if (!point) continue;
      point.d = date;
      delete point.live;
      host.savePacerPoint(code, pacer.ocid, point);
      done += 1;
    } catch (error) {
      const why = errorCode(error);
      if (why === 'budget') break;
      // 방 몫 없음 (quota) 과 일시 오류는 그 방만 건너뜀. 방 코드는 로그에 안 남김
      if (why !== 'quota') console.warn(`[maple-room] 페이서 수집 실패: ${why || 'unknown'}`);
    }
  }
  if (done || calls) log(`[maple-room] 페이서 ${date}: 방 ${done}개, 넥슨 호출 ${calls}회`);
  return done;
}
