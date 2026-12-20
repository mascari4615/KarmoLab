/**
 * 폼 카드 (3차 C5, op.gg 「Recent 20 games vs season」). 최근 7일 대 기간 전체를 화살표 차이로.
 * - 지표 넷: 하루 평균 증가, 오른 날 비율, 최고 하루, 7일당 레벨업
 * - 실제 하루 (spot-days.ts) 만. 최근 7일 실제 하루 3일 이상, 기간이 최근 7일보다 길 때만 비교
 * - 폼 = 하루 평균 차이가 +15% 이상이면 상승세, -15% 이하면 하락세, 사이는 유지
 * 순수 함수
 */
import { addDays, formatExp } from './common.ts';
import type { DerivedRoom } from './exp.ts';
import { exactDays, meanGain, type GainDay } from './spot-days.ts';
import { one } from './awards.ts';
import { firstRealDay } from './chemistry.ts';
import { hasLevels } from './profile.ts';

export const FORM_RULES = { recent: 7, minRecent: 3, swing: 15 } as const;
export const FORM_LABEL = { up: '상승세', down: '하락세', flat: '유지' } as const;

type Dir = 'up' | 'down' | 'flat';
const dirOf = (delta: number, eps: number): Dir => (delta >= eps ? 'up' : delta <= -eps ? 'down' : 'flat');
const maxGain = (xs: GainDay[]) => xs.reduce((a, x) => (x.gain > a ? x.gain : a), 0n);
const pctDelta = (a: bigint, b: bigint) => (b > 0n ? Number(((a - b) * 1000n) / b) / 10 : a > 0n ? 100 : 0);
const signed = (x: number, unit: string) => `${x > 0 ? '+' : ''}${one(x)}${unit}`;

export function form(room: DerivedRoom, from0: string, today: string = room.today) {
  // 기간 시작과 최근 7일 시작은 첫 실제 기록보다 앞으로 안 감 (점검 7차 중4: 기록 하루인 방에서 「12/11 ~ 12/17」)
  const first = firstRealDay(room) ?? today;
  const from = first > from0 ? first : from0;
  const cut0 = addDays(today, -(FORM_RULES.recent - 1));
  const cut = from > cut0 ? from : cut0;
  const rows = room.tracks.map((tr) => {
    const all = exactDays(tr, from, today);
    const recent = all.filter((x) => x.d >= cut);
    if (recent.length < FORM_RULES.minRecent || all.length <= recent.length) {
      return { id: tr.id, ready: false, need: recent.length < FORM_RULES.minRecent ? `최근 실제 기록 ${FORM_RULES.minRecent}일부터 (지금 ${recent.length}일)` : `기간이 ${FORM_RULES.recent}일보다 길면 비교`, trend: null, metrics: [] };
    }
    const ra = meanGain(recent)!;
    const sa = meanGain(all)!;
    const rg = (recent.filter((x) => x.gain > 0n).length / recent.length) * 100;
    const sg = (all.filter((x) => x.gain > 0n).length / all.length) * 100;
    const rb = maxGain(recent);
    const sb = maxGain(all);
    const ru = (recent.reduce((s, x) => s + x.up, 0) * 7) / recent.length;
    const su = (all.reduce((s, x) => s + x.up, 0) * 7) / all.length;
    const avgDelta = pctDelta(ra, sa);
    const metrics: Array<{ key: string; label: string; recent: string; season: string; delta: string; dir: Dir }> = [
      { key: 'avg', label: '하루 평균', recent: formatExp(ra), season: formatExp(sa), delta: signed(avgDelta, '%'), dir: dirOf(avgDelta, 5) },
      { key: 'grew', label: '오른 날', recent: `${Math.round(rg)}%`, season: `${Math.round(sg)}%`, delta: signed(Math.round(rg - sg), '%p'), dir: dirOf(rg - sg, 5) },
      { key: 'best', label: '최고 하루', recent: formatExp(rb), season: formatExp(sb), delta: rb >= sb ? '기간 최고' : signed(pctDelta(rb, sb), '%'), dir: (rb >= sb && rb > 0n ? 'up' : 'flat') as Dir },
      { key: 'ups', label: '7일당 레벨업', recent: one(ru), season: one(su), delta: signed(Math.round((ru - su) * 10) / 10, ''), dir: dirOf(ru - su, 0.1) },
    ];
    // 레벨업이 없는 게임은 「7일당 레벨업」 지표를 뺌
    if (!hasLevels(room)) metrics.splice(metrics.findIndex((m) => m.key === 'ups'), 1);
    return { id: tr.id, ready: true, need: '', trend: dirOf(avgDelta, FORM_RULES.swing), avgDelta, metrics };
  });
  rows.sort((a, b) => Number(b.ready) - Number(a.ready) || (b.avgDelta ?? 0) - (a.avgDelta ?? 0));
  return { from, to: today, recentFrom: cut, rules: FORM_RULES, labels: FORM_LABEL, rows };
}
