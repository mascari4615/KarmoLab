import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { bumpSymbols, fixture, mk } from './test-helpers.ts';
import { symbolMap } from './symbol-map.ts';
import { demoRoom } from './test-helpers.ts';

const raw = fixture('timeto-symbol-equipment.json');
const regions = raw.symbol.map((s: any) => String(s.symbol_name).split(':').slice(1).join(':').trim());

test('완성도와 연속: 이틀 연속 성장치가 오른 지역은 2, 전날 스냅샷이 없으면 끊김', () => {
  const r0 = regions[0];
  const base = raw.symbol[0];
  const m = mk('갑', [['2026-12-01', 270, 10], ['2026-12-02', 270, 20], ['2026-12-03', 270, 30], ['2026-12-05', 270, 40]]);
  const g = Number(base.symbol_growth_count);
  m.series[0].symbols = raw;
  m.series[1].symbols = bumpSymbols(raw, { [r0]: { growth: g + 10 } });
  m.series[2].symbols = bumpSymbols(raw, { [r0]: { growth: g + 20 } });
  const s = symbolMap(buildRoom({ members: [m] }));
  assert.equal(s.day, '2026-12-03');
  const cell = s.members[0].cells[r0];
  if (!cell.full) assert.equal(cell.streak, 2);
  assert.ok(s.members[0].ratio! > 0 && s.members[0].ratio! <= 100);
  // 12/05 에 스냅샷이 생기면 12/04 가 없어 연속 0
  m.series[3].symbols = bumpSymbols(raw, { [r0]: { growth: g + 30 } });
  const s2 = symbolMap(buildRoom({ members: [m] }));
  if (!s2.members[0].cells[r0].full) assert.equal(s2.members[0].cells[r0].streak, 0);
});

test('스냅샷이 없으면 준비 안 됨', () => {
  const m = mk('갑', [['2026-12-01', 270, 10]]);
  assert.equal(symbolMap(buildRoom({ members: [m] })).ready, false);
});

test('수집이 끊긴 멤버의 옛 연속은 0 (마지막 스냅샷이 방 기준일보다 앞)', () => {
  const r0 = regions[0];
  const g = Number(raw.symbol[0].symbol_growth_count);
  const a = mk('갑', [['2026-12-01', 270, 10], ['2026-12-02', 270, 20], ['2026-12-03', 270, 30], ['2026-12-04', 270, 40]]);
  const b = mk('을', [['2026-12-01', 270, 10], ['2026-12-02', 270, 20], ['2026-12-03', 270, 30], ['2026-12-04', 270, 40]]);
  a.series[0].symbols = raw;
  a.series[1].symbols = bumpSymbols(raw, { [r0]: { growth: g + 10 } });
  b.series[0].symbols = raw;
  b.series[1].symbols = raw;
  b.series[2].symbols = raw;
  b.series[3].symbols = raw;
  const s = symbolMap(buildRoom({ members: [a, b] }));
  assert.equal(s.day, '2026-12-04');
  const ca = s.members.find((m) => m.id === 'id-갑')!.cells[r0];
  if (!ca.full) assert.equal(ca.streak, 0);
  assert.ok(!s.streaks.some((x) => x.id === 'id-갑'));
});

test('모의 방: 심볼 지도 NaN 없음', () => {
  const s = symbolMap(demoRoom());
  assert.equal(s.ready, s.cols.length > 0);
  assert.ok(!JSON.stringify(s).includes('NaN'));
});
