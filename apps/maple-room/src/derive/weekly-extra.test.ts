/**
 * 8c 나머지 시험: 직업 순위 class 인자와 빈 응답, 본캐 부캐, 패션왕, 연무장, 정규화 함수
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { altView, cashNames, fashionView, jobRankView, latestReplay, practiceSummary, practiceView, raidSummary, rankingClassOf, RANKING_CLASSES, weeklyExtra, type ExtraMember } from './weekly-extra.ts';
import type { WeeklyEntry } from './ranking.ts';

const base = (w: string, extra: Partial<WeeklyEntry> = {}): WeeklyEntry => ({
  w,
  d: w,
  world: '루나',
  worldRank: null,
  unionRank: null,
  unionLevel: null,
  unionPower: null,
  trophyRank: null,
  trophyGrade: null,
  trophyScore: null,
  seedRank: null,
  seedFloor: null,
  seedTime: null,
  popularity: null,
  ability: null,
  ...extra,
});
const member = (id: string, list: WeeklyEntry[], series: ExtraMember['series'] = []): ExtraMember => ({ id, name: id, weekly: { list }, series });

test('직업 순위 class 인자: 순위 줄이 먼저, 없으면 basic 직업 이름, 표에 없으면 null', () => {
  assert.equal(rankingClassOf('비숍', { class_name: '마법사', sub_class_name: '비숍' }), '마법사-비숍');
  // 실측 2026-12-18: 아란은 sub_class_name 이 빈 문자열
  assert.equal(rankingClassOf(undefined, { class_name: '아란', sub_class_name: '' }), '아란-전체 전직');
  assert.equal(rankingClassOf('나이트로드', null), '도적-나이트로드');
  assert.equal(rankingClassOf('키네시스', null), '프렌즈 월드-키네시스');
  assert.equal(rankingClassOf('카인', null), '카인-전체 전직');
  assert.equal(rankingClassOf('없는직업', null), null);
  assert.ok(RANKING_CLASSES.every((c) => c.includes('-')));
});

test('직업 순위: 빈 응답 (null) 주는 같은 월드 같은 직업의 지난 값을 stale 로, 10위 안 진입 소식', () => {
  const a = member('a', [base('2026-12-03', { jobRank: 12, jobClass: '마법사-비숍' }), base('2026-12-10', { jobRank: 9, jobClass: '마법사-비숍' }), base('2026-12-17', { jobRank: null, jobClass: '마법사-비숍' })]);
  const leap = member('b', [base('2026-12-10', { jobRank: 30, jobClass: '카인-전체 전직' }), base('2026-12-17', { world: '엘리시움', jobRank: null, jobClass: '카인-전체 전직' })]);
  const old = member('c', [base('2026-12-17')]);
  const v = jobRankView([a, leap, old], '2026-12-18');
  const ra = v.rows.find((r) => r.memberId === 'a')!;
  assert.deepEqual([ra.rank, ra.stale, ra.delta, ra.job, ra.thisWeek], [9, true, 3, '비숍', true]);
  assert.equal(ra.news, 'a 비숍 직업 10위 안 진입 (9위)');
  // 월드 리프 뒤 빈 응답이면 옛 월드 순위를 안 보임
  assert.equal(v.rows.find((r) => r.memberId === 'b')!.rank, null);
  // 옛 기록 (jobRank 필드 없음) 은 none
  assert.equal(v.rows.find((r) => r.memberId === 'c')!.none, true);
});

test('본캐 부캐: 공격대 최고 블록이 더 높으면 부캐, 블록 합 증가에서 본인 레벨 증가를 뺀 만큼 부캐 성장', () => {
  const raid = (sum: number, top: number, classes: string[]) => ({ n: classes.length, sum, top: { cls: '아크', lv: top }, classes });
  const alt = member('alt', [base('2026-12-10', { raid: raid(4000, 278, ['아크', '카인']) }), base('2026-12-17', { raid: raid(4015, 278, ['아크', '카인', '호영']) })], [
    { d: '2026-12-10', lv: 250 },
    { d: '2026-12-17', lv: 252 },
  ]);
  const v = altView([alt], '2026-12-17').rows[0];
  assert.deepEqual([v.role, v.main, v.weekAltGain, v.newClasses, v.growing], ['alt', { cls: '아크', lv: 278 }, 13, ['호영'], true]);
  assert.match(v.text!, /부캐 키우는 중 \(공격대 \+13, 새 직업 호영\)/);
  // 같은 직업 한 레벨 위 블록은 자기 자신 (공격대는 어제 값), 문턱 (5) 아래 증가는 안 셈
  const self = { ...member('s', [base('2026-12-10', { raid: { n: 2, sum: 400, top: { cls: '비숍', lv: 259 }, classes: ['비숍'] } }), base('2026-12-17', { raid: { n: 2, sum: 403, top: { cls: '비숍', lv: 260 }, classes: ['비숍'] } })], [
    { d: '2026-12-10', lv: 258 },
    { d: '2026-12-17', lv: 259 },
  ]), cls: '비숍' };
  const sv = altView([self], '2026-12-17').rows[0];
  assert.deepEqual([sv.role, sv.growing], ['main', false]);
  // 공격대 기록 없으면 판정 없음, 일일 유니온으로 근사 (본인 레벨 증가는 뺌)
  const daily = member('d', [], [
    { d: '2026-12-10', lv: 260, union: 8000 },
    { d: '2026-12-17', lv: 261, union: 8010 },
  ]);
  const dv = altView([daily], '2026-12-17').rows[0];
  assert.deepEqual([dv.role, dv.dailyAltGain, dv.growing], [null, 9, true]);
});

test('패션왕: 앞 주와 다른 주 수가 가장 많은 사람 (동점 모두), 0 이면 없음', () => {
  const a = member('a', [base('2026-12-03', { cash: ['x', 'y'] }), base('2026-12-10', { cash: ['x', 'z'] }), base('2026-12-17', { cash: ['w', 'z'] })]);
  const b = member('b', [base('2026-12-03', { cash: ['x'] }), base('2026-12-10', { cash: ['x'] })]);
  const v = fashionView([a, b], '2026-12-18');
  assert.deepEqual(v.kings, ['a']);
  const ra = v.rows[0];
  assert.deepEqual([ra.changes, ra.lastChange, ra.newThisWeek, ra.added], [2, '2026-12-17', true, ['w']]);
  assert.deepEqual(fashionView([b], '2026-12-18').kings, []);
});

test('연무장: 등록한 멤버만 dps 순, 리플레이 id 는 안 나감', () => {
  const p = { id: 'secret-id', period: 3, date: '2026-12-17', dps: 500, ms: 179600, skills: [{ name: 's', pct: 50 }] };
  const v = practiceView([member('a', [base('2026-12-10', { practice: p })]), member('b', [base('2026-12-10')])], '2026-12-18');
  assert.deepEqual(v.leader, ['a']);
  assert.deepEqual([v.rows[0].dps, v.rows[0].seconds, v.rows[0].fresh, v.rows[1].dps], [500, 180, true, null]);
  assert.ok(!JSON.stringify(weeklyExtra([member('a', [base('2026-12-10', { practice: p })])], '2026-12-18')).includes('secret-id'));
});

test('정규화: 공격대, 캐시 장비, 리플레이 목록과 결과, 응답 없음은 null', () => {
  assert.deepEqual(raidSummary({ union_block: [{ block_class: '비숍', block_level: '260' }, { block_class: '비숍', block_level: '200' }, { block_class: '', block_level: '1' }] }), { n: 2, sum: 460, top: { cls: '비숍', lv: 260 }, classes: ['비숍'] });
  assert.deepEqual(raidSummary({ union_block: [] }), { n: 0, sum: 0, top: null, classes: [] });
  assert.equal(raidSummary(null), null);
  assert.deepEqual(cashNames({ cash_item_equipment_base: [{ cash_item_name: 'b' }, { cash_item_name: 'a' }, { cash_item_name: 'a' }] }), ['a', 'b']);
  assert.equal(cashNames(null), null);
  const r = latestReplay({ replay_list: [{ period_no: 2, register_date: '2026-12-01T00:00+09:00', replay_id: 'old' }, { period_no: 3, register_date: '2026-12-10T00:00+09:00', replay_id: 'new' }] });
  assert.deepEqual(r, { id: 'new', period: 3, date: '2026-12-10' });
  assert.equal(latestReplay(null), null);
  assert.equal(latestReplay({ replay_list: [] }), null);
  assert.equal(practiceSummary(r!, null), null);
  assert.equal(practiceSummary(r!, { total_dps: 10, skill_statistic: [] })!.date, '2026-12-10');
});
