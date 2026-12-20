import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { AXES, hexagon, normalizeAxes } from './hexagon.ts';
import { bumpHexa, bumpSymbols, demoInput, demoRoom, fixture, member, mk, seasonOpts } from './test-helpers.ts';

test('6축: 방 1등이 100, 심볼과 헥사 기록이 없으면 null', () => {
  const h = hexagon(demoRoom());
  assert.equal(h.hidden, false);
  assert.deepEqual(AXES.map((a) => a.key), ['exp', 'pace', 'steady', 'power', 'symbol', 'hexa']);
  const sub = h.members.find((m) => m.name === '잠수함')!;
  // 잠수함은 총 경험치와 전투력 1등, 7일 페이스 1등은 몰아치는 늦깎이
  assert.deepEqual([sub.today.exp, sub.today.power], [100, 100]);
  assert.ok(sub.today.pace! < 100);
  assert.equal(h.members.find((m) => m.name === '늦깎이')!.today.pace, 100);
  assert.equal(sub.today.symbol, null);
  assert.equal(sub.today.hexa, null);
  for (const m of h.members) for (const a of AXES) {
    const v = m.today[a.key];
    assert.ok(v == null || (v >= 0 && v <= 100));
  }
  // 오늘시작은 증가 기록이 하나뿐이라 꾸준함 null
  assert.equal(h.members.find((m) => m.name === '오늘시작')!.today.steady, null);
});

test('어제와 오늘 두 모양', () => {
  const h = hexagon(demoRoom());
  const late = h.members.find((m) => m.name === '늦깎이')!;
  assert.ok(late.today.exp! > late.yesterday.exp!);
  assert.ok(late.today.power! > late.yesterday.power!);
  assert.equal(h.members.find((m) => m.name === '오늘시작')!.yesterday.exp, null);
});

test('심볼, 헥사 축 (실제 응답)', () => {
  const input = demoInput();
  member(input, '꾸준토끼').series.at(-1)!.symbols = fixture('nongkkeun-symbol-equipment.json');
  member(input, '꾸준토끼').series.at(-1)!.hexa = fixture('nongkkeun-hexamatrix.json');
  member(input, '잠수함').series.at(-1)!.symbols = bumpSymbols(fixture('nongkkeun-symbol-equipment.json'), { '레헬른': { level: 20 } });
  member(input, '잠수함').series.at(-1)!.hexa = bumpHexa(fixture('mabogat-hexamatrix.json'), {});
  const h = hexagon(buildRoom(input, seasonOpts));
  const rabbit = h.members.find((m) => m.name === '꾸준토끼')!;
  const sub = h.members.find((m) => m.name === '잠수함')!;
  assert.equal(sub.today.symbol, 100);
  assert.ok(rabbit.today.symbol! < 100 && rabbit.today.symbol! > 90);
  assert.equal(rabbit.today.hexa, 100); // 7 vs 1
  assert.equal(sub.today.hexa, 14.3);
  assert.equal(h.members.find((m) => m.name === '주말전사')!.today.symbol, null);
});

test('첫날은 숨김, 정규화는 0 최대도 안전', () => {
  const first = hexagon(buildRoom({ members: [mk('a', [['2026-12-17', 200, 1, 100]]), mk('b', [['2026-12-17', 210, 1, 50]])] }));
  assert.equal(first.hidden, true);
  assert.equal(first.reason, '육각형은 기록 이틀째부터');
  const n = normalizeAxes([{ exp: 0, pace: null, steady: 0, power: null, symbol: null, hexa: 0 }]);
  assert.deepEqual(n[0], { exp: 0, pace: null, steady: 0, power: null, symbol: null, hexa: 0 });
});
