/**
 * 내일 성장 예보 (3차 C4, 날씨 앱 예보 + Strava 기록 예측). 내일 오를 확률을 맑음, 구름, 비로.
 * - 확률 = 0.6 x (최근 8주 같은 요일에 오른 비율) + 0.4 x (최근 7일 오른 비율). 같은 요일이 2번 미만이면 최근 7일만
 * - 실제 하루 (spot-days.ts) 만 셈. 오늘 실시간 점은 하루가 안 끝나 뺌. 최근 7일 실제 하루가 3일 미만이면 예보 없음
 * - 70% 이상 맑음, 40% 이상 구름, 아래는 비. 방 날씨 = 예보가 있는 멤버 확률 평균
 * - 재미용 (과거 습관을 그대로 이어 본 것) 이라고 화면에 적음
 * 순수 함수 (내일 = 방 오늘 다음 날)
 */
import { addDays, weekday } from './common.ts';
import type { DerivedRoom } from './exp.ts';
import { exactDays } from './spot-days.ts';

export const FORECAST_RULES = { weeks: 8, minSameDay: 2, minRecent: 3, sun: 70, cloud: 40 } as const;
export const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;

export type Sky = 'sun' | 'cloud' | 'rain';
const skyOf = (p: number): Sky => (p >= FORECAST_RULES.sun ? 'sun' : p >= FORECAST_RULES.cloud ? 'cloud' : 'rain');
export const SKY_LABEL: Record<Sky, string> = { sun: '맑음', cloud: '구름', rain: '비' };

export function forecast(room: DerivedRoom, today: string = room.today) {
  const tomorrow = addDays(today, 1);
  const wd = weekday(tomorrow);
  const day = WEEKDAY_KO[wd];
  const rows = room.tracks.map((tr) => {
    const days = exactDays(tr, addDays(today, -(FORECAST_RULES.weeks * 7 - 1)), today, true);
    const same = days.filter((x) => x.wd === wd);
    const sameUp = same.filter((x) => x.gain > 0n).length;
    const recent = days.filter((x) => x.d > addDays(today, -7));
    const recentUp = recent.filter((x) => x.gain > 0n).length;
    // 끝에서부터 이어진 쉰 날 (실제 하루가 끊기면 멈춤)
    let rest = 0;
    for (let i = days.length - 1; i >= 0 && days[i].gain === 0n && (i === days.length - 1 || days[i + 1].d === addDays(days[i].d, 1)); i--) rest++;
    if (recent.length < FORECAST_RULES.minRecent) {
      return { id: tr.id, prob: null, sky: null, label: '', reason: `실제 기록 ${FORECAST_RULES.minRecent}일부터 예보 (지금 ${recent.length}일)`, rest };
    }
    const r = recentUp / recent.length;
    const useSame = same.length >= FORECAST_RULES.minSameDay;
    const prob = Math.round((useSame ? 0.6 * (sameUp / same.length) + 0.4 * r : r) * 100);
    const sky = skyOf(prob);
    const reason = (useSame ? `지난 ${day}요일 ${same.length}번 중 ${sameUp}번 성장, ` : '') + `최근 ${recent.length}일 중 ${recentUp}일` + (rest >= 2 ? `, ${rest}일째 쉼` : '');
    return { id: tr.id, prob, sky, label: SKY_LABEL[sky], reason, rest };
  });
  rows.sort((a, b) => (b.prob ?? -1) - (a.prob ?? -1));
  const ready = rows.filter((x) => x.prob != null);
  const avg = ready.length ? Math.round(ready.reduce((s, x) => s + x.prob!, 0) / ready.length) : null;
  return { today, tomorrow, day, rows, room: { prob: avg, sky: avg == null ? null : skyOf(avg), label: avg == null ? '' : SKY_LABEL[skyOf(avg)] } };
}
