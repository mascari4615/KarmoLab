import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { fortuneBoard, fortuneOf, hash32, judge, type Fortune } from './fortune.ts';
import { grow } from './contest-test-helpers.ts';

const B = 100_000_000n;

test('운세는 날짜와 멤버로 결정적, 별은 1~5', () => {
  assert.equal(hash32('a'), hash32('a'));
  assert.notEqual(hash32('a|2026-12-17'), hash32('a|2026-12-18'));
  const f1 = fortuneOf('m1', '2026-12-17');
  assert.deepEqual(fortuneOf('m1', '2026-12-17'), f1);
  // 여러 날 중 적어도 하루는 다름
  const days = ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'].map((d) => fortuneOf('m1', d).stars);
  assert.ok(days.some((s) => JSON.stringify(s) !== JSON.stringify(f1.stars)));
  for (const s of Object.values(f1.stars)) assert.ok(s >= 1 && s <= 5);
  assert.ok(f1.total >= 0 && f1.total <= 100);
  assert.ok(f1.phrase.length > 0);
});

const f = (enhance: number, option: number, drop: number): Fortune => ({ d: '2026-12-17', memberId: 'x', stars: { enhance, option, drop }, total: 0, phrase: '' });

test('적중 판정: 좋은 별 + 좋은 일은 적중, 일이 없으면 판정 없음', () => {
  const j = judge(f(5, 1, 3), { score: 100, kinds: ['star_up', 'pot_reset'] });
  assert.deepEqual(j.lines, { enhance: 'hit', option: 'hit', drop: 'hit' });
  assert.equal(j.overall, 'hit');
  const k = judge(f(5, 5, 5), { score: 30, kinds: ['destroy_suspect'] });
  assert.deepEqual(k.lines, { enhance: 'miss', option: 'skip', drop: 'miss' });
  assert.equal(k.overall, 'miss');
  const none = judge(f(5, 5, 5), { score: null, kinds: [] });
  assert.equal(none.overall, 'none');
  assert.equal(none.judged, 0);
});

test('운세판: 어제 운세는 어제 기록으로 판정, 첫날 방은 어제 판정 없음', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, Array(16).fill(100n * B))] });
  const b = fortuneBoard(room, [{ d: '2026-12-16', memberId: 'id-갑', kind: 'star_up' }]);
  assert.equal(b.today, '2026-12-17');
  assert.equal(b.todays.length, 1);
  assert.equal(b.yesterday[0].d, '2026-12-16');
  assert.notEqual(b.yesterday[0].judgement.lines.enhance, 'skip');
  const day1 = buildRoom({ members: [grow('을', '2026-12-17', 260, 0, [])] });
  assert.deepEqual(fortuneBoard(day1, []).yesterday, []);
});
