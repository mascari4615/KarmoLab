/**
 * 멤버 상세 요약 시험: 요약 지표 경계 (첫날, 기록 2일, 휴식일, 구멍), 공식 랭킹, 이력, 요일, 유사 레벨 레이더
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, weekday } from './common.ts';
import { memberSummary, type SummaryMember } from './member-summary.ts';
import type { WeeklyEntry } from './ranking.ts';

const S = '2026-12-01';
type P = SummaryMember['series'][number];
/** 날짜마다 누적 % 를 주어 점을 만듦 (null 은 구멍). 100 을 넘으면 레벨이 오름 */
function series(start: string, rates: Array<number | null>, lv0 = 250, extra: (i: number) => Partial<P> = () => ({})): P[] {
  const out: P[] = [];
  rates.forEach((r, i) => {
    if (r == null) return;
    out.push({ d: addDays(start, i), lv: lv0 + Math.floor(r / 100), rate: r % 100, power: 1000 + i, union: null, ...extra(i) });
  });
  return out;
}
const member = (id: string, s: P[], more: Partial<SummaryMember> = {}): SummaryMember => ({ id, name: id, cls: '비숍', created: '2020-01-01', series: s, ...more });
const stat = (r: ReturnType<typeof memberSummary>, key: string) => r!.stats.find((x) => x.key === key)!;

describe('요약 지표 8칸', () => {
  it('첫날: 순위만, 나머지는 채워지는 때를 적고 한 줄 안내', () => {
    const r = memberSummary([member('a', series(S, [10])), member('b', series(S, [50], 260))], 'a', { seasonStart: S });
    assert.equal(r!.stats.length, 8);
    assert.equal(stat(r, 'rank').value, '2위');
    for (const k of ['avg', 'max', 'rest', 'streak', 'levelup', 'eta', 'season']) {
      assert.equal(stat(r, k).value, null, k);
      assert.ok(stat(r, k).note, k);
    }
    assert.match(r!.fill!, /기록 1일째/);
    assert.equal(r!.radar.hidden, true);
  });

  it('기록 2일: 평균, 최대, 연속, 예상, 시즌 누적은 채우고 휴식일은 아직 (어제는 전날 비교가 없음)', () => {
    const r = memberSummary([member('a', series(S, [10, 40]))], 'a', { seasonStart: S });
    assert.ok(stat(r, 'avg').value);
    assert.equal(stat(r, 'max').sub, addDays(S, 1));
    assert.equal(stat(r, 'rest').value, null);
    assert.equal(stat(r, 'streak').value, '1일');
    assert.ok(stat(r, 'eta').value);
    assert.match(stat(r, 'season').value!, /^\+/);
    // 휴식일, 마지막 레벨업 (기록 안에 레벨업 없음) 두 칸
    assert.match(stat(r, 'levelup').note!, /레벨업 없음/);
    assert.match(r!.fill!, /기록 2일째, 대기 2칸/);
  });

  it('휴식일: 증가 0 인 날만, 오늘 0 은 안 끝나 빼고, 구멍 날은 모르는 날이라 뺌', () => {
    // 0:10 1:20 2:20(쉼) 3:20(쉼) 4:구멍 5:40 6:40(오늘, 아직)
    const r = memberSummary([member('a', series(S, [10, 20, 20, 20, null, 40, 40]))], 'a', { seasonStart: S });
    assert.equal(stat(r, 'rest').value, '2일');
    // 판정 = 1, 2, 3, 5 (오늘 6 제외, 구멍 4 제외)
    assert.match(stat(r, 'rest').sub!, /^판정 4일 중 성장 2일/);
    // 최대 하루는 구멍 뒤 몰린 날 (5) 을 빼고 1일 날
    assert.equal(stat(r, 'max').sub, addDays(S, 1));
    // 오늘 아직 안 올라 어제까지로 연속. 어제 (5) 는 구멍 뒤라도 실제로 오름
    assert.equal(stat(r, 'streak').value, '1일');
    assert.match(stat(r, 'streak').sub!, /최장 1일/);
  });

  it('연속 성장 최장, 마지막 레벨업 (구멍 사이면 약), 순위 변화', () => {
    const a = member('a', series(S, [10, 30, 60, 90, 120, 150, 180, 210, 240]));
    const b = member('b', series(S, [80, 80, 80, 80, 80, 80, 80, 80, 80]));
    const r = memberSummary([a, b], 'a', { seasonStart: S });
    assert.equal(stat(r, 'streak').value, '8일');
    assert.equal(stat(r, 'levelup').value, addDays(S, 7));
    assert.equal(stat(r, 'levelup').sub, 'Lv.252');
    // 7일 전 (S+1) 2위에서 지금 1위
    assert.equal(stat(r, 'rank').value, '1위');
    assert.equal(stat(r, 'rank').tone, 'up');
    const gap = memberSummary([member('a', series(S, [10, null, 130]))], 'a', { seasonStart: S });
    assert.match(stat(gap, 'levelup').sub!, /약/);
  });

  it('안 오른 멤버: 최대 하루는 「성장한 날 없음」, 다음 레벨 예상은 못 냄', () => {
    const r = memberSummary([member('a', series(S, [10, 10, 10]))], 'a', { seasonStart: S });
    assert.equal(stat(r, 'max').value, null);
    assert.match(stat(r, 'max').note!, /성장한 날 없음/);
    assert.equal(stat(r, 'eta').value, null);
    assert.equal(stat(r, 'rest').value, '1일');
  });

  it('시즌 누적은 첫 화면 레이스와 같은 기준점 (시즌 캐릭터는 생성 Lv1, 아니면 시즌 시작 점)', () => {
    // 방 첫 기록 (S) 뒤에 생긴 시즌 캐릭터는 레이스처럼 생성 전날 Lv1 부터
    const season = memberSummary([member('a', series(addDays(S, 2), [10, 20], 150), { created: addDays(S, 2) }), member('b', series(S, [1, 2, 3, 4]))], 'a', { seasonStart: S });
    assert.match(stat(season, 'season').sub!, /생성 \(Lv\.1\) 부터/);
    // 생성일이 시즌 안이어도 첫 점이 Lv.200 넘으면 (월드 리프 등) 가상 출발점 없음 (exp.ts VIRTUAL_START_MAX_LEVEL)
    const leap = memberSummary([member('a', series(addDays(S, 2), [10, 20], 260), { created: addDays(S, 2) }), member('b', series(S, [1, 2, 3, 4]))], 'a', { seasonStart: S });
    assert.match(stat(leap, 'season').sub!, new RegExp(`^${addDays(S, 2)} 부터, Lv\\.260`));
    const old = memberSummary([member('a', series(addDays(S, -3), [10, 20, 30, 40, 50]))], 'a', { seasonStart: S });
    assert.match(stat(old, 'season').sub!, new RegExp(`^${S} 부터`));
  });

  it('기록이 멈춘 멤버: 연속은 0, 빈 칸은 「최근 30일 기록 없음」', () => {
    const a = member('a', series(S, [10, 20, 30]));
    const b = member('b', series(S, [...Array(40)].map((_, i) => i * 5)));
    const r = memberSummary([a, b], 'a', { seasonStart: S });
    assert.equal(stat(r, 'streak').value, '0일');
    assert.match(stat(r, 'avg').note!, /최근 30일 기록 없음/);
    const near = memberSummary([a, member('b', series(S, [1, 2, 3, 4, 5]))], 'a', { seasonStart: S });
    assert.equal(stat(near, 'streak').value, '0일');
  });

  it('평균 일일은 오늘 실시간 점을 빼고 앞 날까지', () => {
    const s = series(S, [10, 30, 50, 51]);
    s[3].live = true;
    const r = memberSummary([member('a', s)], 'a', { seasonStart: S });
    assert.match(stat(r, 'avg').sub!, /20\.0% \/ 일, 2일/);
  });

  it('평균 일일 일수와 휴식일 「판정 n일」 이 같은 정의 (점검 6차 하3: 28일과 판정 29일 중)', () => {
    // 40일 이어진 기록, 오늘은 실시간 점
    const s = series(S, [...Array(40)].map((_, i) => i * 10));
    s.at(-1)!.live = true;
    const r = memberSummary([member('a', s)], 'a', { seasonStart: S });
    assert.match(stat(r, 'avg').sub!, /, 29일$/);
    assert.match(stat(r, 'rest').sub!, /^판정 29일 중/);
    // 기록이 창보다 짧은 새 멤버도 같음 (첫 점은 하루 증가가 없어 둘 다 뺌)
    const n = series(S, [10, 20, 30, 40, 50]);
    n.at(-1)!.live = true;
    const r2 = memberSummary([member('a', n)], 'a', { seasonStart: S });
    assert.match(stat(r2, 'avg').sub!, /, 3일$/);
    assert.match(stat(r2, 'rest').sub!, /^판정 3일 중/);
  });
});

describe('공식 랭킹, 이력, 요일, 레이더', () => {
  const wk = (w: string, worldRank: number | null, world = '스카니아'): WeeklyEntry => ({ w, d: addDays(w, 1), world, worldRank, unionRank: 500, unionLevel: 8000, unionPower: null, trophyRank: null, trophyGrade: '골드', trophyScore: 100, seedRank: 10, seedFloor: 40, seedTime: null, popularity: 1, ability: null });

  it('주간 기록이 없으면 pending, 있으면 4종과 앞 주 대비 (월드 리프한 주는 월드 순위 비교 안 함)', () => {
    const s = series(S, [10, 20]);
    assert.equal(memberSummary([member('a', s)], 'a', { seasonStart: S })!.ranks.pending, true);
    const r = memberSummary([member('a', s, { weekly: { list: [wk('2026-11-26', 120), wk('2026-12-03', 100)] } })], 'a', { seasonStart: S })!.ranks;
    assert.equal(r.pending, false);
    assert.deepEqual(r.rows.map((x) => x.key), ['worldRank', 'jobRank', 'unionRank', 'trophyRank', 'seedRank']);
    // 옛 기록에는 직업 순위 필드가 없음
    assert.equal(r.rows[1].missing, true);
    assert.equal(r.rows[0].delta, 20);
    assert.equal(r.rows[3].rank, null);
    assert.equal(r.rows[3].missing, false);
    const leap = memberSummary([member('a', s, { weekly: { list: [wk('2026-11-26', 120, '루나'), wk('2026-12-03', 100)] } })], 'a', { seasonStart: S })!.ranks;
    assert.equal(leap.rows[0].delta, null);
  });

  it('이력: 바뀐 날만, 필드 없는 점은 건너뜀, 닉네임은 보류', () => {
    const guild = ['', '', '모의길드', '모의길드', '새길드'];
    const s = series(S, [10, 20, 30, 40, 50], 250, (i) => ({ guild: i === 3 ? undefined : guild[i], union: 8000 + (i > 2 ? 1 : 0), world: '스카니아' }));
    const c = memberSummary([member('a', s)], 'a', { seasonStart: S })!.changes;
    const g = c.groups.find((x) => x.kind === 'guild')!;
    assert.equal(g.current, '새길드');
    assert.deepEqual(g.rows.map((x) => [x.d, x.from, x.to]), [[addDays(S, 4), '모의길드', '새길드'], [addDays(S, 2), '(없음)', '모의길드']]);
    assert.equal(c.groups.find((x) => x.kind === 'world')!.rows.length, 0);
    assert.equal(c.groups.find((x) => x.kind === 'union')!.rows.length, 1);
    assert.equal(c.held[0].field, '닉네임');
    const old = memberSummary([member('a', series(S, [10]))], 'a', { seasonStart: S })!.changes;
    assert.equal(old.groups[0].current, null);
  });

  it('요일 패턴은 그 멤버 하나, 전날도 실제 점인 날만, 7일 미만이면 안내', () => {
    // 하루 10% 씩, 토요일만 50%
    const rates: number[] = [];
    let r = 0;
    for (let i = 0; i < 15; i++) rates.push((r += weekday(addDays(S, i)) === 6 ? 50 : 10));
    const w = memberSummary([member('a', series(S, rates, 200)), member('b', series(S, rates.map(() => 5), 200))], 'a', { seasonStart: S })!.weekday;
    assert.equal(w.best, '토');
    assert.equal(w.rows[0].label, '월');
    assert.equal(w.note, null);
    const short = memberSummary([member('a', series(S, [10, 20, 30]))], 'a', { seasonStart: S })!.weekday;
    assert.match(short.note!, /7일부터/);
  });

  it('요일 패턴: 경험치가 줄어든 날은 0 으로 넣고 따로 셈, share 는 0~100 (점검 6차 하2)', () => {
    // 하루 30% 씩 오르다 매주 수요일만 20% 깎임 (레벨은 그대로 경험치%만 내려감)
    const rates: number[] = [];
    let r = 50;
    for (let i = 0; i < 21; i++) rates.push((r = i === 0 ? r : weekday(addDays(S, i)) === 3 ? r - 20 : r + 30));
    const res = memberSummary([member('a', series(S, rates, 200))], 'a', { seasonStart: S })!;
    const w = res.weekday;
    assert.ok(w.lossDays >= 2, String(w.lossDays));
    for (const row of w.rows) {
      if (row.share != null) assert.ok(row.share >= 0 && row.share <= 100, `${row.label} ${row.share}`);
      if (row.avg != null) assert.ok(!row.avg.startsWith('-'), `${row.label} ${row.avg}`);
    }
    assert.equal(w.rows.find((x) => x.label === '수')!.avg, '0');
    assert.ok(w.best && w.best !== '수');
    // 휴식일 칸도 줄어든 날을 성장으로 세지 않음
    const rest = res.stats.find((x) => x.key === 'rest')!;
    const [, judged, grew] = /판정 (\d+)일 중 성장 (\d+)일/.exec(rest.sub!)!.map(Number);
    assert.equal(judged - grew - Number(rest.value!.replace('일', '')), w.lossDays);
  });

  it('레이더: 레벨이 가장 가까운 두 명, 혼자면 숨김, 없는 멤버는 null', () => {
    const ms = [member('a', series(S, [10, 20], 250)), member('b', series(S, [10, 20], 280)), member('c', series(S, [10, 20], 251)), member('d', series(S, [90, 95], 249))];
    const r = memberSummary(ms, 'a', { seasonStart: S })!.radar;
    assert.equal(r.hidden, false);
    assert.deepEqual(r.peers.map((p) => p.id), ['d', 'c']);
    assert.ok(r.me.values);
    assert.equal(memberSummary([ms[0]], 'a', { seasonStart: S })!.radar.hidden, true);
    assert.equal(memberSummary(ms, 'nobody', { seasonStart: S }), null);
  });
});
