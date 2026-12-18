// 두 배 도전 (2차 B26) 나머지: 성공 = 단계 칭호 한 칸 건너뛰기, 실패 = 다음 날 하루 허세 칩
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applySkips, titleTiers, type TierItem } from './title-tiers.ts';
import { bluffOf, type Challenge } from './double-challenge.ts';
import { buildRoom } from './exp.ts';
import { demoSource } from '../routes/demo.ts';
import { prefsBody } from '../routes/member-prefs.ts';
import { demoPrefs } from '../routes/demo.ts';
import { derivedRoomOf } from '../routes/votes.ts';

const demoPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/demo-room.json');

const item = (key: string, count: number, tier: TierItem['tier'], next: number | null): TierItem =>
  ({ key: key as TierItem['key'], label: key, count, tier, tierLabel: tier, next, left: next == null ? null : next - count });

test('단계 건너뛰기: 다음 단계에 가장 가까운 칭호부터 한 칸씩, 칭호마다 한 번, 끝 단계는 빠짐', () => {
  const items = [item('mvp', 3, 'bronze', 5), item('steady', 18, 'silver', 20), item('idle', 60, 'rainbow', null)];
  const one = applySkips(items, 1);
  assert.deepEqual(one.map((x) => [x.key, x.tier, x.skipped ?? false]), [['mvp', 'bronze', false], ['steady', 'gold', true], ['idle', 'rainbow', false]]);
  assert.equal(one[1].next, 50);
  assert.equal(one[1].left, 32);
  assert.equal(one[1].count, 18, '횟수는 그대로');
  const three = applySkips(items, 3);
  assert.deepEqual(three.map((x) => x.tier), ['silver', 'gold', 'rainbow']);
  assert.equal(three.filter((x) => x.skipped).length, 2, '남은 성공은 버림');
  assert.equal(applySkips(items, 0)[0].tier, 'bronze');
  assert.equal(items[1].tier, 'silver', '입력은 안 바꿈');
});

test('허세: 실패한 주 다음 날 (목요일) 하루만, 구경만은 아님', () => {
  const pts = (rates: number[], from = 2) => rates.map((r, i) => ({ d: `2026-12-${String(from + i).padStart(2, '0')}`, lv: 250, rate: r, power: null, union: null }));
  // 평소 (12/3 주 전 7일) 하루 1%, 12/10 주는 거의 안 오름 (실패), 12/17 이 다음 날
  const flat = pts(Array.from({ length: 16 }, (_, i) => (i < 8 ? 1 + i : 9 + (i - 8) * 0.01)));
  const room = (until: string) => buildRoom({ name: 't', members: [{ id: 'a', name: '허세', series: flat }, { id: 'b', name: '구경', series: flat }] }, { today: until });
  const list: Challenge[] = [{ member: 'a', week: '2026-12-10', at: 0 }, { member: 'b', week: '2026-12-10', at: 0 }];
  assert.deepEqual(Object.keys(bluffOf(room('2026-12-17'), list, new Set(['b']))), ['a']);
  assert.deepEqual(bluffOf(room('2026-12-16'), list), {}, '주 끝날은 아직');
  assert.deepEqual(Object.keys(bluffOf(room('2026-12-17'), list)).sort(), ['a', 'b'], '구경만 빼기 없으면 둘 다');
  assert.deepEqual(bluffOf(room('2026-12-18'), list), {}, '하루만');
});

test('모의 방: 주말전사 허세 칩 (12/10 주 실패, 오늘 12/17), 성공한 늦깎이와 뉴비샛별은 한 칸 건너뜀', () => {
  const src = demoSource(demoPath, '');
  const picks = demoPrefs(demoPath, src.from);
  const droom = derivedRoomOf(src.room, src.seasonStart);
  const body = prefsBody(droom, src.seasonStart, picks, droom.today) as { members: Array<{ id: string; bluff: { week: string } | null; options: Array<{ key: string; tier: string }> }>; challenge: { wins: Record<string, number> } };
  const bluffs = body.members.filter((m) => m.bluff).map((m) => m.id);
  assert.deepEqual(bluffs, ['demo00000002']);
  assert.equal(body.members.find((m) => m.id === 'demo00000002')!.bluff!.week, '2026-12-10');
  const plain = titleTiers(droom, src.seasonStart, droom.today);
  const skipped = titleTiers(droom, src.seasonStart, droom.today, body.challenge.wins);
  for (const id of Object.keys(body.challenge.wins)) {
    const n = skipped.members.find((m) => m.memberId === id)!.items.filter((x) => x.skipped).length;
    assert.equal(n, Math.min(body.challenge.wins[id], plain.members.find((m) => m.memberId === id)!.items.filter((x) => x.next != null).length), id);
  }
  assert.ok(Object.keys(body.challenge.wins).length >= 2);
  // 실패한 주말전사는 건너뛰기 없음
  assert.ok(!skipped.members.find((m) => m.memberId === 'demo00000002')!.items.some((x) => x.skipped));
});

test('첫날 변형: 허세와 건너뛰기 둘 다 없음', () => {
  const src = demoSource(demoPath, 'day1');
  const droom = derivedRoomOf(src.room, src.seasonStart);
  const body = prefsBody(droom, src.seasonStart, demoPrefs(demoPath, src.from), droom.today) as { members: Array<{ bluff: unknown }> };
  assert.ok(body.members.every((m) => m.bluff === null));
});
