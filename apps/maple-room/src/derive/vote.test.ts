import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { freezeReady, judgeWeek, prophetBoard, voteWindow, weekMvp } from './vote.ts';
import { demoRoom, mk } from './test-helpers.ts';

test('투표 창: 목요일에 열리고 금요일까지, 토요일부터 닫힘', () => {
  assert.deepEqual(voteWindow('2026-12-17'), { week: '2026-12-17', open: true, closesOn: '2026-12-18', judgedOn: '2026-12-24' });
  assert.equal(voteWindow('2026-12-18').open, true);
  assert.equal(voteWindow('2026-12-19').open, false);
  // 수요일은 앞 주 (12-10 시작) 마지막 날. 창은 이미 닫힘
  assert.deepEqual([voteWindow('2026-12-23').week, voteWindow('2026-12-23').open], ['2026-12-17', false]);
  assert.deepEqual([voteWindow('2026-12-24').week, voteWindow('2026-12-24').open], ['2026-12-24', true]);
});

test('주간 MVP: 그 주 증가 합 1등, 동점 모두, 아무도 안 오르면 없음', () => {
  const room = demoRoom();
  // 12/10 주는 몰아치는 늦깎이, 11/26 주는 3주 잠수 뒤 돌아온 잠수함
  assert.deepEqual(weekMvp(room, '2026-12-10')?.members.map((m) => m.name), ['늦깎이']);
  assert.deepEqual(weekMvp(room, '2026-11-26')?.members.map((m) => m.name), ['잠수함']);
  const tie = buildRoom({ members: [mk('a', [['2026-12-16', 200, 10], ['2026-12-17', 200, 20]]), mk('b', [['2026-12-16', 200, 30], ['2026-12-17', 200, 40]])] });
  assert.deepEqual(weekMvp(tie, '2026-12-17')?.members.map((m) => m.name), ['a', 'b']);
  const idle = buildRoom({ members: [mk('a', [['2026-12-16', 200, 10], ['2026-12-17', 200, 10]])] });
  assert.equal(weekMvp(idle, '2026-12-17'), null);
  // 주 밖의 증가는 안 셈 (수요일 12-16 증가는 12-10 주)
  assert.equal(weekMvp(tie, '2026-12-24'), null);
});

test('판정: 주가 끝나야 확정, 맞힌 사람이 예언자', () => {
  const room = demoRoom();
  const ballots = [
    { voter: 'v1', name: '민트', pick: 'demo00000004' },
    { voter: 'v2', name: '슬라임', pick: 'demo00000001' },
  ];
  const mid = judgeWeek(room, '2026-12-10', ballots, '2026-12-16');
  assert.deepEqual([mid.final, mid.prophets], [false, []]);
  assert.match(mid.text, /주가 끝나면 확정/);
  const done = judgeWeek(room, '2026-12-10', ballots, '2026-12-17');
  assert.deepEqual([done.final, done.prophets, done.tally], [true, ['민트'], { demo00000004: 1, demo00000001: 1 }]);
  assert.equal(done.text, '12/10 ~ 12/16 MVP 늦깎이, 예언자 민트');
  const board = prophetBoard([
    { result: done, ballots },
    { result: judgeWeek(room, '2026-12-03', [{ voter: 'v1', name: '민트2', pick: 'demo00000004' }], '2026-12-17'), ballots: [{ voter: 'v1', name: '민트2', pick: 'demo00000004' }] },
    { result: mid, ballots },
  ]);
  // 같은 토큰은 마지막 이름, 확정 안 된 주는 안 셈
  assert.deepEqual(board, [{ name: '민트', count: 2 }]);
});

test('확정 조건: 다음 목요일 2시 (KST) 뒤 + 주 마지막 날 확정값', () => {
  const room = demoRoom();
  const at = (s: string) => Date.parse(s);
  assert.equal(freezeReady(room, '2026-12-10', at('2026-12-17T01:59:59+09:00')), false);
  assert.equal(freezeReady(room, '2026-12-10', at('2026-12-17T02:00:00+09:00')), true);
  // 이번 주는 아직
  assert.equal(freezeReady(room, '2026-12-17', at('2026-12-18T12:00:00+09:00')), false);
  const live = buildRoom({ members: [mk('a', [['2026-12-15', 200, 1], ['2026-12-16', 200, 5]])] });
  live.tracks[0].days[1].live = true;
  assert.equal(freezeReady(live, '2026-12-10', at('2026-12-17T09:00:00+09:00')), false);
  const gap = buildRoom({ members: [mk('a', [['2026-12-14', 200, 1], ['2026-12-15', 200, 5]])] });
  assert.equal(freezeReady(gap, '2026-12-10', at('2026-12-17T09:00:00+09:00')), false);
});
