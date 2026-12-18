import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { bumpHexa, fixture, mk } from './test-helpers.ts';
import { hexaProgress } from './hexa-progress.ts';
import { demoRoom } from './test-helpers.ts';

const hx = fixture('timeto-hexamatrix.json');
const first = hx.character_hexa_core_equipment[0];

test('스냅샷이 없으면 판정 안 함', () => {
  const m = mk('갑', [['2026-12-01', 270, 10]]);
  const h = hexaProgress(buildRoom({ members: [m] }), '2026-12-01');
  assert.equal(h.ready, false);
  assert.equal((h.members[0] as any).why, '헥사 기록 없음');
});

test('레벨 합 / (코어 수 x 30), 기간 첫 스냅샷 대비 오른 레벨', () => {
  const m = mk('갑', [['2026-12-01', 270, 10], ['2026-12-02', 270, 20]]);
  m.series[0].hexa = hx;
  m.series[1].hexa = bumpHexa(hx, { [first.hexa_core_name]: Number(first.hexa_core_level) + 2 });
  const r = hexaProgress(buildRoom({ members: [m] }), '2026-12-01').members[0] as any;
  assert.equal(r.ready, true);
  assert.equal(r.max, r.cores * 30);
  assert.equal(r.gain, 2);
});

test('보는 기간 전날 스냅샷이 있으면 그날이 기준 (기간 첫날 오른 레벨도 셈)', () => {
  const m = mk('갑', [['2026-12-01', 270, 10], ['2026-12-02', 270, 20], ['2026-12-03', 270, 30]]);
  m.series[0].hexa = hx;
  m.series[1].hexa = bumpHexa(hx, { [first.hexa_core_name]: Number(first.hexa_core_level) + 1 });
  m.series[2].hexa = bumpHexa(hx, { [first.hexa_core_name]: Number(first.hexa_core_level) + 3 });
  const r = hexaProgress(buildRoom({ members: [m] }), '2026-12-02').members[0] as any;
  assert.equal(r.gain, 3);
});

test('모의 방: NaN 없음', () => {
  assert.ok(!JSON.stringify(hexaProgress(demoRoom(), '2026-10-19')).includes('NaN'));
});
