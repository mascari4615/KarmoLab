/**
 * 오늘 한 줄 해설 (B18). 규칙으로 만든 한 문장: 「이번 주 세 번째로 많이 오른 날, 7일 평균의 1.4배, 방 2등」.
 * - 오늘 = 방의 오늘. 그날 점이 없는 멤버는 「오늘 기록 아직」
 * - 기록 첫날 (실제 점 하나): 만든 지 30일 안이면 「생성 n일 만에 Lv.x」, 아니면 「기록 첫날 Lv.x」
 * - 이번 주 몇 번째 = 메이플 주 (목요일 시작) 안 하루 증가가 있는 날 중 순위 (2일 이상일 때, 빈 날 나눠 채운 값은 뺌)
 * - 평균 배수 = 어제까지 7일 하루 증가 평균 (duel.ts usualGain, 가상 출발점 증가 제외, 빈 날은 나눠 채운 값)
 * - 방 순위 = 오늘 증가가 0 보다 큰 사람 중 (2명 이상일 때, 같은 증가는 같은 등수)
 */
import { addDays, dayDiff, formatExp, formatPct, weekStart } from './common.ts';
import { dayOf, realDays, type DerivedRoom, type Track } from './exp.ts';
import { usualGain } from './duel.ts';

const ORD = ['', '가장', '두 번째로', '세 번째로', '네 번째로', '다섯 번째로', '여섯 번째로', '일곱 번째로'];

export interface DayNote {
  memberId: string;
  name: string;
  text: string;
  /** first = 기록 첫날, up = 오른 날, flat = 그대로, none = 오늘 점 없음 */
  kind: 'first' | 'up' | 'flat' | 'none';
  gainText: string | null;
  live: boolean;
}

function idleDays(tr: Track, asOf: string): number {
  let n = 0;
  for (let d = asOf; ; d = addDays(d, -1)) {
    const p = dayOf(tr, d);
    if (!p || p.virtual || p.gain == null || p.gain !== 0n) return n;
    n++;
  }
}

export function dayNotes(room: DerivedRoom, asOf: string = room.today): DayNote[] {
  const ws = weekStart(asOf);
  const todays = room.tracks
    .map((t) => ({ id: t.id, p: dayOf(t, asOf) }))
    .filter((r) => r.p && !r.p.virtual && r.p.gain != null && r.p.gain > 0n)
    .sort((a, b) => (b.p!.gain! > a.p!.gain! ? 1 : b.p!.gain! < a.p!.gain! ? -1 : 0));
  return room.tracks.map((tr): DayNote => {
    const p = dayOf(tr, asOf);
    const base = { memberId: tr.id, name: tr.name, live: Boolean(p?.live) };
    if (!p || p.virtual) return { ...base, text: '오늘 기록을 아직 못 받았어요', kind: 'none', gainText: null };
    const lvText = `Lv.${p.lv} ${formatPct(p.rate, 2)}%`;
    if (realDays(tr, asOf).length <= 1 || p.gain == null) {
      // 생성일 문장은 만든 지 한 달 안 캐릭터만 (몇 년 된 캐릭터의 「생성 1021일 만에」 는 뜻이 없음)
      const text = tr.created && tr.created <= asOf && dayDiff(tr.created, asOf) < 30 ? `생성 ${dayDiff(tr.created, asOf) + 1}일 만에 ${lvText}` : `기록 첫날 ${lvText}, 내일부터 비교해요`;
      return { ...base, text, kind: 'first', gainText: null };
    }
    const g = p.gain;
    if (g <= 0n) {
      const idle = idleDays(tr, asOf);
      return { ...base, text: idle >= 2 ? `${idle}일째 그대로 (${lvText})` : `오늘은 아직 그대로 (${lvText})`, kind: 'flat', gainText: null };
    }
    const parts: string[] = [];
    const prev = dayOf(tr, addDays(asOf, -1));
    if (prev && !prev.virtual && p.lv > prev.lv) parts.push(`Lv.${p.lv} 달성`);
    const week: bigint[] = [];
    for (let d = ws; d <= asOf; d = addDays(d, 1)) {
      const x = dayOf(tr, d);
      if (x && !x.virtual && !x.filled && x.gain != null) week.push(x.gain);
    }
    if (week.length >= 2) {
      const rank = 1 + week.filter((x) => x > g).length;
      parts.push(rank === 1 ? '이번 주 가장 많이 오른 날' : `이번 주 ${ORD[rank] ?? `${rank}번째로`} 많이 오른 날`);
    }
    const usual = usualGain(tr, addDays(asOf, -1));
    if (usual != null && usual > 0n) {
      const r = Number((g * 100n) / usual) / 100;
      parts.push(r >= 0.95 && r <= 1.05 ? '7일 평균만큼' : `7일 평균의 ${r >= 10 ? r.toFixed(0) : r.toFixed(1)}배`);
    }
    if (todays.length >= 2) {
      // 같은 증가는 같은 등수
      const rank = 1 + todays.filter((x) => x.p!.gain! > g).length;
      parts.push(`방 ${rank}등`);
    }
    if (!parts.length) parts.push(`+${formatExp(g)}`);
    return { ...base, text: parts.join(', '), kind: 'up', gainText: `+${formatExp(g)}` };
  });
}
