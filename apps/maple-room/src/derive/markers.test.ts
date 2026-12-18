import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom, EXP_TABLE } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { markers } from './markers.ts';
import { demoRoom, mk } from './test-helpers.ts';

test('레벨 고지 표식은 5단위, 장비는 대박과 터졌나만 (중요도 60 이상)', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 264, 50, [EXP_TABLE.need[264], EXP_TABLE.need[265], 0n])] });
  const eq = [
    { d: '2026-12-02', memberId: 'id-갑', kind: 'destroy_suspect', score: 90, text: '터졌나' },
    { d: '2026-12-03', memberId: 'id-갑', kind: 'star_up', score: 70, text: '22성' },
    { d: '2026-12-03', memberId: 'id-갑', kind: 'star_up', score: 20, text: '17성' },
    { d: '2026-12-03', memberId: 'id-갑', kind: 'scroll', score: 90, text: '주문서' },
  ];
  const m = markers(room, eq, '2026-12-01').members[0];
  assert.deepEqual(m.markers.map((x) => [x.d, x.kind, x.label]), [['2026-12-02', 'level', 'Lv.265'], ['2026-12-02', 'boom', '터졌나'], ['2026-12-03', 'equip', '22성']]);
  assert.equal(m.points.length, 4);
});

test('시즌 시작 전 도착과 from 앞 사건은 안 보임, 첫날은 점 하나 표식 없음', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 264, 50, [EXP_TABLE.need[264]])] });
  assert.equal(markers(room, [], '2026-12-02').members[0].markers.length, 1, '12/2 도착은 from 12/2 에 보임');
  assert.equal(markers(room, [], '2026-12-03').members[0].markers.length, 0);
  const one = buildRoom({ members: [grow('을', '2026-12-17', 250, 0, [])] });
  const m = markers(one, [], '2026-12-17').members[0];
  assert.equal(m.points.length, 1);
  assert.equal(m.markers.length, 0);
});

test('모의 방: 멤버마다 고지 표식', () => {
  const ms = markers(demoRoom(), [], '2026-10-01').members;
  assert.ok(ms.filter((m) => m.markers.length).length >= 4);
});

test('99.995% 이상도 다음 레벨로 올려 그리지 않음, 마지막 점은 레벨과 % 그대로', () => {
  const room = buildRoom({ members: [mk('갑', [['2026-12-16', 260, 50], ['2026-12-17', 260, 99.996]])] });
  const m = markers(room, [], '2026-12-01').members[0];
  assert.ok(m.points[1].v < 261);
  assert.deepEqual(m.last, { lv: 260, rate: 99.996 });
});
