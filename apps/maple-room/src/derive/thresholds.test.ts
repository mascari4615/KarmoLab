import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom, dayOf, totalExp } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { todayThresholds } from './thresholds.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;
const all = (ids: string[]) => new Set(ids);

test('레벨업, 한 칸 위, 개인 최고, 오늘 1등 네 문턱과 필요한 양', () => {
  // 갑: 하루 5B, 3B, 오늘 2B. 을: 1B, 1B, 오늘 4B. 을이 총 경험치 위 (Lv.262 시작)
  const a = grow('갑', '2026-12-01', 260, 0, [5n * B, 3n * B, 2n * B]);
  const b = grow('을', '2026-12-01', 262, 0, [B, B, 4n * B]);
  b.series[3].live = true;
  const room = buildRoom({ members: [a, b] });
  const t = todayThresholds(room, all(['id-갑', 'id-을']), '2026-12-01');
  assert.equal(t.ready, true);
  assert.equal(t.live, true);
  const at = (id: string) => t.members.find((m) => m.id === id)!;
  const ga = at('id-갑');
  const item = (k: string) => ga.items.find((x) => x.key === k)!;
  // grow 는 경험치%를 셋째 자리로 반올림해 실제 하루 증가는 근사. 계산은 기록의 값으로
  const g = (i: number, d: string) => dayOf(room.tracks[i], d)!.gain!;
  assert.equal(item('pb').need, String(g(0, '2026-12-02') + 1n - g(0, '2026-12-04')));
  assert.equal(item('top').need, String(g(1, '2026-12-04') + 1n - g(0, '2026-12-04')));
  assert.equal(item('top').target, 'id-을');
  const pa = dayOf(room.tracks[0], '2026-12-04')!;
  const pb = dayOf(room.tracks[1], '2026-12-04')!;
  assert.equal(item('overtake').need, String(pb.T - pa.T + 1n));
  assert.equal(item('levelup').need, String(totalExp(pa.lv + 1, 0) - pa.T));
  // 을은 1등이라 한 칸 위 없음, 오늘 1등은 이미 됨 (done, 맨 뒤)
  const gb = at('id-을');
  assert.equal(gb.items.some((x) => x.key === 'overtake'), false);
  assert.equal(gb.items.find((x) => x.key === 'top')!.done, true);
  assert.equal(gb.items.at(-1)!.done, true);
});

test('구경만 멤버는 한 칸 위와 오늘 1등을 겨루지 않고 남의 위아래에서도 빠짐', () => {
  const a = grow('갑', '2026-12-01', 260, 0, [B, B]);
  const w = grow('구경', '2026-12-01', 270, 0, [9n * B, 9n * B]);
  const t = todayThresholds(buildRoom({ members: [a, w] }), all(['id-갑']), '2026-12-01');
  const ga = t.members.find((m) => m.id === 'id-갑')!;
  assert.equal(ga.items.some((x) => x.key === 'overtake'), false);
  assert.equal(ga.items.some((x) => x.key === 'top'), false);
  const gw = t.members.find((m) => m.id === 'id-구경')!;
  assert.deepEqual(gw.items.map((x) => x.key).sort(), ['levelup', 'pb']);
});

test('첫날은 오늘 증가가 없어 준비 전, 모의 방은 모든 수가 정수 문자열', () => {
  const one = todayThresholds(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), all(['id-갑']), '2026-12-17');
  assert.equal(one.ready, false);
  const room = demoRoom();
  const t = todayThresholds(room, all(room.tracks.map((x) => x.id)), '2026-10-19');
  assert.equal(t.ready, true);
  for (const m of t.members) for (const x of m.items) assert.match(x.need, /^\d+$/);
});

test('오늘 점이 아직 없는 멤버도 마지막 실제 점으로 사이에 끼어 한 칸 위가 됨', () => {
  const B = 100_000_000n;
  const a = grow('갑', '2026-12-01', 270, 0, [B, B, B]);
  const b = grow('을', '2026-12-01', 265, 0, [B, B]); // 끝날 점 없음
  const c = grow('병', '2026-12-01', 260, 0, [B, B, B]);
  const room = buildRoom({ members: [a, b, c] });
  const r = todayThresholds(room, new Set(['id-갑', 'id-을', 'id-병']), '2026-12-01', '2026-12-04');
  const over = r.members.find((m) => m.id === 'id-병')!.items.find((x) => x.key === 'overtake')!;
  assert.equal(over.target, 'id-을');
  assert.equal(r.members.some((m) => m.id === 'id-을'), false);
});
