import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { bracketOrder, monthThursdays, roundName, tournament } from './tournament.ts';
import { grow } from './contest-test-helpers.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('대진 순서와 라운드 이름', () => {
  assert.deepEqual(bracketOrder(2), [1, 2]);
  assert.deepEqual(bracketOrder(4), [1, 4, 2, 3]);
  assert.deepEqual(bracketOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.equal(roundName(8), '8강');
  assert.equal(roundName(2), '결승');
  assert.deepEqual(monthThursdays('2026-12'), ['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']);
});

test('토너먼트: 5명이면 8강 대진에 상위 3시드 부전승, 끝난 라운드만 올라감', () => {
  // 레벨 순 = 시드 순 (A 가 1시드). 매일 같은 양이라 모두 평소 대비 100점인데, 12/17 부터 E 만 평소의 두 배
  const days = 40;
  const mem = (n: string, lv: number, mult: bigint) => grow(n, '2026-11-25', lv, 0, Array(days).fill(0n).map((_, i) => (i >= 21 ? 100n * B * mult : 100n * B)));
  const room = buildRoom({ members: [mem('A', 270, 1n), mem('B', 268, 1n), mem('C', 266, 1n), mem('D', 264, 1n), mem('E', 262, 2n)] });
  // 12월 목요일 다섯 중 마지막 셋 (12/17, 24, 31) 이 8강, 4강, 결승. 12/25 = 4강 진행 중
  const t = tournament(room, '2026-12-25');
  if (t.state === 'none') throw new Error('none');
  assert.equal(t.size, 8);
  assert.deepEqual(t.entrants.map((e) => e.name), ['A', 'B', 'C', 'D', 'E']);
  const r1 = t.rounds[0];
  assert.equal(r1.name, '8강');
  assert.equal(r1.state, 'done');
  assert.equal(r1.matches.filter((m) => m.bye).length, 3);
  // 4시드 D vs 5시드 E: E 가 평소의 두 배라 이김
  const de = r1.matches.find((m) => !m.bye)!;
  assert.equal(de.a?.name, 'D');
  assert.equal(de.leader, 'id-E');
  const r2 = t.rounds[1];
  assert.equal(r2.state, 'live');
  assert.equal(r2.matches[0].b?.name, 'E', '1시드와 4-5 승자');
  assert.equal(t.rounds[2].state, 'upcoming');
  assert.equal(t.rounds[2].matches[0].a, null, '결승 자리는 아직 모름');
  assert.equal(t.champion, null);
});

test('토너먼트: 동점이면 높은 시드가 이김, 달에 주가 모자라면 대진을 줄임', () => {
  // 아무도 안 올라 모두 0점 (동점)
  const g = Array(30).fill(0n);
  // 12/24 에 처음 기록 -> 12월 남은 목요일 24, 31 두 주 -> 4강부터
  const room = buildRoom({ members: ['A', 'B', 'C', 'D', 'E'].map((n, i) => grow(n, '2026-12-24', 270 - i, 0, g.slice(0, 8))) });
  const t = tournament(room, '2026-12-31');
  if (t.state === 'none') throw new Error('none');
  assert.equal(t.size, 4);
  assert.equal(t.rounds[0].name, '4강');
  assert.deepEqual(t.spectators, ['id-E']);
  const first = t.rounds[0].matches[0];
  assert.equal(first.aTotal, first.bTotal);
  assert.equal(first.leader, first.a!.id, '동점이면 1시드');
});

test('토너먼트: 멤버 하나면 없음, 모의 방은 진행 중', () => {
  const one = buildRoom({ members: [grow('A', '2026-12-17', 260, 0, [])] });
  assert.deepEqual(tournament(one), { state: 'none', month: '2026-12', reason: 'few_members' });
  const t = tournament(demoRoom());
  assert.equal(t.state, 'live');
});

test('토너먼트: 거슬러 채운 기록이 있어도 시즌 시작 전 주는 안 쓰고, 시즌 캐릭터도 대진에 듦', () => {
  const old = ['A', 'B'].map((n, i) => grow(n, '2026-11-20', 270 - i, 0, Array(28).fill(100n * B)));
  const fresh = ['C', 'D'].map((n) => grow(n, '2026-12-17', 100, 0, [10n * B], { created: '2026-12-17' }));
  const room = buildRoom({ members: [...old, ...fresh] }, { virtualStart: (m) => m.created === '2026-12-17' });
  const t = tournament(room, '2026-12-18', { notBefore: '2026-12-17' });
  if (t.state === 'none') throw new Error('none');
  assert.equal(t.state, 'upcoming');
  assert.equal(t.size, 4);
  assert.deepEqual(t.rounds.map((r) => r.start), ['2026-12-24', '2026-12-31']);
  assert.deepEqual(t.spectators, []);
});
