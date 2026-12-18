import { test } from 'node:test';
import assert from 'node:assert/strict';
import { equipmentHall, type HallMember } from './hall.ts';

const slot = (s: string, star: number) => ({ slot: s, name: `${s} 장비`, star, starScroll: false, potGrade: null, potLabels: [], potScore: 0, addGrade: null, addLabels: [], flame: null });
const mem = (id: string, slots: ReturnType<typeof slot>[], legendary = 0, news: NonNullable<HallMember['equipment']>['news'] = []): HallMember => ({
  id,
  name: id,
  equipment: { card: { d: '2026-12-17', slots, sum: { starSum: slots.reduce((a, s) => a + s.star, 0), star22: slots.filter((s) => s.star >= 22).length, legendary } }, news },
});

test('부위별 최고 별: 동률이면 주인 모두, 장비 기록 없는 멤버는 건너뜀', () => {
  const h = equipmentHall([mem('a', [slot('모자', 22), slot('상의', 17)]), mem('b', [slot('모자', 22), slot('상의', 18)]), { id: 'c', name: 'c' }], '2026-12-17');
  assert.equal(h.members, 2);
  const hat = h.topSlots.find((s) => s.slot === '모자')!;
  assert.deepEqual(hat.owners.map((o) => o.memberId), ['a', 'b']);
  assert.deepEqual(h.topSlots.find((s) => s.slot === '상의')!.owners.map((o) => o.memberId), ['b']);
  assert.deepEqual(h.kings.starSum, { value: 40, members: ['b'] });
});

test('큐브 흔적: 잠재, 에디 사건만, 최근 30일만, 동률 1등 모두', () => {
  const n = (d: string, kind: string) => ({ d, text: '', score: 20, kind: kind as never, slot: '모자' });
  const h = equipmentHall(
    [
      mem('a', [slot('모자', 10)], 0, [n('2026-12-17', 'pot_reset'), n('2026-12-16', 'add_grade_up'), n('2026-12-16', 'star_up'), n('2026-11-01', 'pot_reset')]),
      mem('b', [slot('모자', 10)], 0, [n('2026-12-10', 'pot_grade_up'), n('2026-12-11', 'add_reset')]),
    ],
    '2026-12-17',
  );
  assert.deepEqual(h.rows.map((r) => [r.memberId, r.cube, r.cubeDays]), [['a', 2, 2], ['b', 2, 2]]);
  assert.deepEqual(h.kings.cube, { value: 2, members: ['a', 'b'] });
  assert.equal(h.kings.legendary, null);
});
