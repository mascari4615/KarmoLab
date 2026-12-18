import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { recap, recapRange } from './recap.ts';
import { demoRoom, mk, SEASON_START } from './test-helpers.ts';

test('결산 기간: 이번 주, 지난 주, 시즌', () => {
  const room = demoRoom();
  assert.deepEqual(recapRange(room, 'week', SEASON_START), { from: '2026-12-17', to: '2026-12-17' });
  assert.deepEqual(recapRange(room, 'lastWeek', SEASON_START), { from: '2026-12-10', to: '2026-12-16' });
  // 시즌은 첫 기록이 늦어도 시즌 시작일부터 (일수가 D+N 과 같게)
  assert.deepEqual(recapRange(room, 'season', SEASON_START), { from: SEASON_START, to: '2026-12-17' });
  assert.deepEqual(recapRange(room, 'season', '2026-10-19'), { from: '2026-10-19', to: '2026-12-17' });
  assert.equal(recap(room, 'season', '2026-10-19').days, 60);
});

test('지난 주 결산: 칭호, 메달, 최고의 하루, 보스', () => {
  const r = recap(demoRoom(), 'lastWeek', SEASON_START);
  assert.equal(r.days, 7);
  assert.equal(r.empty, false);
  const top = r.members[0];
  // 지난 주 (12/10 ~ 12/16) 는 몰아치는 늦깎이 주간
  assert.equal(top.name, '늦깎이');
  assert.equal(top.title, 'MVP');
  assert.ok(top.titles.includes('메달 수집가'));
  assert.deepEqual(top.medals, { gold: 7, silver: 0, bronze: 0 });
  assert.equal(top.best?.text, '12/16 +3,871억');
  // 7일 메달 = 날마다 3개
  assert.equal(r.members.reduce((s, m) => s + m.medals.gold + m.medals.silver + m.medals.bronze, 0), 21);
  assert.deepEqual(r.room.boss, { name: '핑크빈', defeated: true, lastHit: '늦깎이', remainingPct: 0 });
  // 이 주에 없던 캐릭터 (12-17 생성) 는 기록 대기, 등급 없음
  const late = r.members.find((m) => m.name === '오늘시작')!;
  assert.deepEqual([late.title, late.grade, late.lvTo], ['기록 대기', null, null]);
});

test('레벨업 수는 가상 출발점 (Lv1) 을 빼고 셈', () => {
  const r = recap(demoRoom(), 'week', SEASON_START);
  const fresh = r.members.find((m) => m.name === '오늘시작')!;
  assert.deepEqual([fresh.lvFrom, fresh.lvTo], [10, 10]);
  assert.ok(!fresh.titles.includes('레벨업왕'));
  assert.equal(r.room.levels, 3);
});

test('시즌 결산은 보스 없음, 기록 없는 방은 empty', () => {
  assert.equal(recap(demoRoom(), 'season', SEASON_START).room.boss, null);
  const empty = recap(buildRoom({ members: [] }), 'week', SEASON_START);
  assert.equal(empty.empty, true);
  const one = recap(buildRoom({ members: [mk('a', [['2026-12-17', 200, 1]])] }), 'lastWeek', SEASON_START);
  assert.equal(one.empty, true);
});
