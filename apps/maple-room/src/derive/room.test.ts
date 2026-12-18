import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { defaultGoal, goalProgress, reachForecast, relay, todayLine, weeklyBoss } from './room.ts';
import { demoInput, demoRoom, member, mk, seasonOpts } from './test-helpers.ts';

test('방 이어달리기', () => {
  const r = relay(demoRoom());
  // 기록 첫날 (10/19, 출발선) 을 1일째로: 60일 모의 방은 「이어달리기 60일째」 = D+60 (common.ts seasonDay)
  assert.deepEqual([r.days, r.best, r.atRisk], [60, 60, false]);
  assert.equal(r.text, '방 이어달리기 60일째');
  // 오늘 기록은 들어왔는데 아무도 안 오름
  const idle = buildRoom({ members: [mk('a', [['2026-12-15', 200, 1], ['2026-12-16', 200, 2], ['2026-12-17', 200, 2]]), mk('b', [['2026-12-16', 200, 1], ['2026-12-17', 200, 1]])] });
  const ri = relay(idle);
  // 12/15 첫 기록 (출발선) + 12/16 성장 = 2일째, 12/17 은 아직 아무도 안 뜀
  assert.deepEqual([ri.days, ri.atRisk], [2, true]);
  assert.equal(ri.text, '방 이어달리기 2일째, 오늘 아무도 안 뛰었어요');
  // 첫날 (비교할 증가가 없음) 은 세지 않음. 시즌 캐릭터 가상 출발점이 있어도 같음 (모의 방 첫날 50일째 회귀)
  const first = relay(buildRoom({ members: [mk('a', [['2026-12-17', 200, 1]])] }));
  assert.deepEqual([first.days, first.text], [0, '방 이어달리기는 내일부터 세요']);
  const seasonFirst = relay(buildRoom({ members: [mk('a', [['2026-12-17', 232, 1]], { created: '2026-10-29' })] }, { virtualStart: true }));
  assert.deepEqual([seasonFirst.days, seasonFirst.best], [0, 0]);
  assert.equal(relay(buildRoom({ members: [] })).text, '');
});

test('주간 보스: 체력 = 지난주 방 합 x 1.1, 목요일 초기화, 막타', () => {
  const room = demoRoom();
  const b = weeklyBoss(room);
  assert.equal(b.weekStart, '2026-12-17');
  assert.equal(b.firstWeek, false);
  assert.equal(b.defeated, false);
  assert.ok(b.remainingRatio > 0.85 && b.remainingRatio < 0.9);
  assert.equal(b.dealt, room.tracks.reduce((s, t) => s + (t.byDate.get('2026-12-17')?.gain ?? 0n), 0n));
  assert.match(b.text, /^이번 주 보스 .+ 체력 88% 남음/);
  const last = weeklyBoss(room, '2026-12-16');
  assert.equal(last.weekStart, '2026-12-10');
  // 지난 주는 몰아치는 늦깎이가 기여 1등이고 막타
  assert.deepEqual(last.lastHit, { memberId: 'demo00000004', name: '늦깎이', d: '2026-12-15' });
  assert.match(last.text, /격파! 막타 늦깎이 \(12\/15\)$/);
  assert.equal(last.contributions[0].name, '늦깎이');
  // 지난주 기록이 없으면 첫 주 규칙 (멤버마다 필요 경험치 x 2)
  const fresh = buildRoom({ members: [mk('a', [['2026-12-17', 200, 1], ['2026-12-18', 200, 30]])] });
  const fb = weeklyBoss(fresh);
  assert.equal(fb.firstWeek, true);
  assert.equal(fb.hp, fresh.table.need[200] * 2n);
});

test('공동 목표 게이지: 이번 주 레벨업 합 (가상 출발점은 빼고)', () => {
  const room = demoRoom();
  const g = defaultGoal(room);
  assert.deepEqual([g.kind, g.target, g.from], ['levels', 12, '2026-12-17']);
  const p = goalProgress(room);
  assert.equal(p.current, 3); // 꾸준토끼 259->260, 늦깎이 250->251, 뉴비샛별 231->232
  assert.equal(p.text, '이번 주 방 레벨업 3/12레벨');
  const exp = goalProgress(room, { kind: 'exp', target: 1, from: '2026-12-17', label: '오늘 1조' });
  assert.equal(exp.done, false);
  assert.match(exp.text, /^오늘 1조 0\.6\/1조$/);
});

test('오늘의 한 줄: 우선순위 (첫날 > 추월 > 고지 > 1등 > 아무도)', () => {
  const room = demoRoom();
  // 마지막 날은 추월 (늦깎이가 쉬는 주말전사를 넘음) 이 고지 (꾸준토끼 260) 보다 앞
  assert.deepEqual(todayLine(room), { kind: 'overtake', text: '늦깎이가 주말전사를 추월' });
  assert.deepEqual(todayLine(room, '2026-12-13'), { kind: 'overtake', text: '주말전사가 꾸준토끼를 추월' });
  assert.deepEqual(todayLine(room, '2026-12-14'), { kind: 'mvp', text: '오늘 1등 늦깎이 +176.9% (약 3,742억, Lv.253 -> 255)' });
  assert.equal(todayLine(room, '2026-11-12').text, '오늘 1등 꾸준토끼 +31.3% (약 473억)');
  const first = buildRoom({ members: [mk('농끈배메', [['2026-12-17', 266, 3]]), mk('티메토', [['2026-12-17', 260, 50]])] });
  assert.deepEqual(todayLine(first), { kind: 'first_day', text: '기록 첫날이에요. 내일부터 누가 얼마나 올랐는지 보여요. 지금 가장 높은 레벨 농끈배메 Lv.266' });
  const input = demoInput();
  member(input, '늦깎이').series.push({ d: '2026-12-18', lv: 259, rate: 70, power: 46000000, union: 5310 });
  member(input, '주말전사').series.push({ d: '2026-12-18', lv: 259, rate: 80, power: 48560000, union: 6550 });
  assert.deepEqual(todayLine(buildRoom(input, seasonOpts)), { kind: 'overtake', text: '주말전사가 늦깎이를 추월' });
  const still = buildRoom({ members: [mk('a', [['2026-12-16', 200, 1], ['2026-12-17', 200, 1]])] });
  assert.deepEqual(todayLine(still), { kind: 'nobody', text: '오늘은 아직 아무도 안 뛰었어요' });
  const lvUp = buildRoom({ members: [mk('a', [['2026-12-16', 201, 90], ['2026-12-17', 202, 10]])] });
  assert.equal(todayLine(lvUp).text.endsWith(', Lv.201 -> 202)'), true);
  assert.equal(todayLine(buildRoom({ members: [] })).kind, 'waiting');
});

test('도달 예상: 이 속도면 270 까지 n일, 누가 먼저', () => {
  const f = reachForecast(demoRoom(), 270);
  // 잠수함 (Lv.266, 하루 2~4%) 보다 몰아치는 늦깎이 (Lv.259) 가 먼저
  assert.deepEqual(f.first, { memberId: 'demo00000004', name: '늦깎이', days: 66, date: '2027-02-21' });
  assert.equal(f.text, '이 속도면 늦깎이가 270에 가장 먼저 (66일 뒤, 27.02.21)');
  assert.equal(f.rows.find((r) => r.name === '오늘시작')!.days, null);
  const done = reachForecast(demoRoom(), 250);
  assert.equal(done.rows.find((r) => r.name === '잠수함')!.reached, true);
  assert.equal(reachForecast(buildRoom({ members: [mk('a', [['2026-12-17', 200, 1]])] }), 270).text, '270 도달 예상은 기록 2일부터');
});
