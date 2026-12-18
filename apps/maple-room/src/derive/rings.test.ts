import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { accessFrom, ringsBoard, ringsOn } from './rings.ts';
import type { MemberInput } from './common.ts';

const B = 100_000_000n;
const snap = (levels: Array<[string, number, number]>) => ({ regions: levels.map(([region, level, growth]) => ({ region, kind: 'arcane', level, growth, require: 100, max: 20 })) });

function withSymbols(m: MemberInput, byDay: Record<string, unknown>): MemberInput {
  return { ...m, series: m.series.map((p) => (byDay[p.d] ? { ...p, symbols: byDay[p.d] } : p)) };
}

test('경험치 링: 평소만큼이면 닫힘 (100), 반이면 50. 숙제 링: 성장한 지역 / 만렙 아닌 지역', () => {
  const m = withSymbols(grow('갑', '2026-12-08', 260, 0, [...Array(7).fill(10n * B), 5n * B, 10n * B]), {
    '2026-12-15': snap([['가', 10, 5], ['나', 10, 5], ['다', 20, 0]]),
    '2026-12-16': snap([['가', 10, 9], ['나', 10, 5], ['다', 20, 0]]),
  });
  const room = buildRoom({ members: [m] });
  const none = accessFrom([]);
  const half = ringsOn(room, room.tracks[0], '2026-12-16', none);
  assert.ok(Math.abs(half.exp! - 50) <= 1);
  assert.equal(half.homework, 50);
  assert.equal(half.homeworkText, '1/2');
  assert.equal(half.star, false);
  const full = ringsOn(room, room.tracks[0], '2026-12-17', none);
  assert.equal(full.exp, 100);
  assert.equal(full.homework, null, '그날 스냅샷 없음');
  assert.equal(full.star, true, '값이 있는 링이 모두 닫힘');
});

test('접속 링: 그날 값이 없으면 앞 7일 안 마지막 값, 8일 전 값은 안 씀. false 면 별 없음', () => {
  const m = grow('갑', '2026-12-01', 260, 0, Array(16).fill(10n * B));
  const room = buildRoom({ members: [m] });
  const acc = accessFrom([{ id: 'id-갑', series: [{ d: '2026-12-08', acc: true }, { d: '2026-12-14', acc: false }] }]);
  assert.equal(ringsOn(room, room.tracks[0], '2026-12-13', acc).access, 100);
  assert.equal(ringsOn(room, room.tracks[0], '2026-12-15', acc).access, 0);
  assert.equal(ringsOn(room, room.tracks[0], '2026-12-15', acc).star, false);
  const only8 = accessFrom([{ id: 'id-갑', series: [{ d: '2026-12-08', acc: true }] }]);
  assert.equal(ringsOn(room, room.tracks[0], '2026-12-15', only8).access, null);
});

test('첫날: 경험치 링 없음, 별 없음. 7칸 판과 마지막 숙제 값', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-17', 250, 0, [])] });
  const b = ringsBoard(room, accessFrom([]));
  assert.equal(b.members[0].days.length, 7);
  assert.equal(b.members[0].today.exp, null);
  assert.equal(b.members[0].stars, 0);
  assert.equal(b.members[0].homeworkLatest, null);
  assert.equal(ringsBoard(buildRoom({ members: [] }), accessFrom([])).members.length, 0);
});
