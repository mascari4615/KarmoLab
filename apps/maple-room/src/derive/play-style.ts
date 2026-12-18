/**
 * 플레이 스타일 레이더 (3차 C8, op.gg 「play style」 역할 비중). 성장 습관 여섯 축을 0~100 으로.
 * - 꾸준함: 오른 날 / 실제 하루 (절대 %)
 * - 폭발력: 최고 하루 / 평균 하루 (방 최고 = 100)
 * - 주말 비중: 토, 일 증가 / 전체 증가 (절대 %, 고르게 하면 약 29)
 * - 회복력: 쉰 날 다음 날 다시 오른 비율 (절대 %, 쉰 날이 없으면 100, 쉰 날 다음이 기록 밖이면 null)
 * - 가속도: 기간 뒤 절반 평균 / 앞 절반 평균. 1배 = 50, 2배 이상 = 100
 * - 스펙 투자: 기간 전투력 상승률 (로그 눈금, 방 최고 = 100, 전투력 기록 둘 미만이면 null)
 * - 실제 하루 (spot-days.ts) 7일부터. 성향 클럽 (하나로 분류) 과 달리 연속 값
 * 순수 함수
 */
import { addDays } from './common.ts';
import type { DerivedRoom } from './exp.ts';
import { exactDays, meanGain, sumGain } from './spot-days.ts';

export const STYLE_RULES = { minDays: 7 } as const;
export const STYLE_AXES = [
  { key: 'steady', label: '꾸준함' },
  { key: 'burst', label: '폭발력' },
  { key: 'weekend', label: '주말 비중' },
  { key: 'recover', label: '회복력' },
  { key: 'accel', label: '가속도' },
  { key: 'gear', label: '스펙 투자' },
] as const;

const clamp = (x: number) => Math.max(0, Math.min(100, Math.round(x)));

export function playStyle(room: DerivedRoom, from: string, to: string = room.today) {
  const raw = room.tracks.map((tr) => {
    const days = exactDays(tr, from, to);
    if (days.length < STYLE_RULES.minDays) return { id: tr.id, ready: false as const, days: days.length };
    const avg = meanGain(days)!;
    const best = days.reduce((a, x) => (x.gain > a ? x.gain : a), 0n);
    const total = sumGain(days);
    const weekend = sumGain(days.filter((x) => x.wd === 0 || x.wd === 6));
    let rests = 0;
    let back = 0;
    for (let i = 0; i < days.length - 1; i++) {
      if (days[i].gain !== 0n || days[i + 1].d !== addDays(days[i].d, 1)) continue;
      rests++;
      if (days[i + 1].gain > 0n) back++;
    }
    const half = Math.floor(days.length / 2);
    const a1 = meanGain(days.slice(0, half));
    const a2 = meanGain(days.slice(half));
    const pw = tr.days.filter((p) => !p.virtual && !p.filled && p.d >= from && p.d <= to && p.power != null && p.power > 0);
    return {
      id: tr.id,
      ready: true as const,
      days: days.length,
      steady: (days.filter((x) => x.gain > 0n).length / days.length) * 100,
      burst: avg > 0n ? Number((best * 100n) / avg) / 100 : 0,
      weekend: total > 0n ? Number((weekend * 1000n) / total) / 10 : 0,
      recover: rests ? (back / rests) * 100 : null,
      accel: a1 && a1 > 0n && a2 != null ? Number((a2 * 100n) / a1) / 100 : a2 && a2 > 0n ? 2 : 1,
      gear: pw.length >= 2 ? Math.max(0, (pw[pw.length - 1].power! / pw[0].power! - 1) * 100) : null,
    };
  });
  const ok = raw.filter((r) => r.ready);
  const maxBurst = Math.max(0, ...ok.map((r) => (r.ready ? r.burst : 0)));
  const maxGear = Math.max(0, ...ok.map((r) => (r.ready && r.gear != null ? r.gear : 0)));
  const members = raw.map((r) => {
    if (!r.ready) return { id: r.id, ready: false, need: `실제 기록 ${STYLE_RULES.minDays}일부터 (지금 ${r.days}일)`, axes: [], top: '' };
    const val: Record<string, { value: number | null; text: string }> = {
      steady: { value: clamp(r.steady), text: `${Math.round(r.steady)}% 날 성장` },
      burst: { value: maxBurst > 0 ? clamp((r.burst / maxBurst) * 100) : 0, text: `최고 하루가 평소의 ${Math.round(r.burst * 10) / 10}배` },
      weekend: { value: clamp(r.weekend), text: `증가의 ${Math.round(r.weekend)}% 가 주말` },
      recover: { value: r.recover == null ? (r.steady === 100 ? 100 : null) : clamp(r.recover), text: r.recover == null ? (r.steady === 100 ? '쉰 날 없음' : '판정할 쉰 날 없음') : `쉰 다음 날 ${Math.round(r.recover)}% 복귀` },
      accel: { value: clamp(r.accel * 50), text: `뒤 절반이 앞 절반의 ${Math.round(r.accel * 10) / 10}배` },
      // 새 캐릭터의 수천 % 가 나머지를 0 으로 누르지 않게 로그 눈금
      gear: { value: r.gear == null ? null : maxGear > 0 ? clamp((Math.log1p(r.gear) / Math.log1p(maxGear)) * 100) : 0, text: r.gear == null ? '전투력 기록 부족' : `전투력 +${Math.round(r.gear * 10) / 10}%` },
    };
    const axes = STYLE_AXES.map((a) => ({ key: a.key, label: a.label, ...val[a.key] }));
    // 대표 축 = 주말 비중 말고 (고르게 해도 29) 값이 가장 큰 축
    const top = axes.filter((a) => a.key !== 'weekend' && a.value != null).sort((x, y) => y.value! - x.value!)[0];
    return { id: r.id, ready: true, need: '', axes, top: top ? top.label : '' };
  });
  return { from, to, axes: STYLE_AXES, members };
}
