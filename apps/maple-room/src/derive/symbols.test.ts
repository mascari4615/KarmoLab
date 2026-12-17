import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffHexa, diffSymbols, normalizeHexa, normalizeSymbols, symbolNews, symbolProgress } from './symbols.ts';
import { bumpHexa, bumpSymbols, fixture } from './test-helpers.ts';

const nongSym = fixture('nongkkeun-symbol-equipment.json');
const nongHexa = fixture('nongkkeun-hexamatrix.json');

test('심볼 정규화: 실제 응답 (농끈배메, 아케인 6 + 어센틱 2)', () => {
  const s = normalizeSymbols(nongSym)!;
  assert.equal(s.regions.length, 8);
  const arcane = s.regions.filter((r) => r.kind === 'arcane');
  assert.equal(arcane.length, 6);
  assert.ok(arcane.every((r) => r.level === 14 && r.max === 20 && r.growth === 68 && r.require === 207));
  const cern = s.regions.find((r) => r.region === '세르니움')!;
  assert.deepEqual([cern.kind, cern.level, cern.max, cern.growth], ['authentic', 5, 11, 35]);
  assert.ok(s.regions.some((r) => r.region === '소멸의 여로'));
  const p = symbolProgress(s)!;
  assert.equal(p.levelSum, 6 * 14 + 5 + 5);
  assert.equal(p.maxSum, 6 * 20 + 11 + 11);
  // 이미 정규화한 값은 그대로 통과
  assert.deepEqual(normalizeSymbols(s), s);
  assert.equal(normalizeSymbols(null), null);
  assert.equal(normalizeSymbols({ foo: 1 }), null);
  assert.equal(symbolProgress(normalizeSymbols({ symbol: [] })), null);
});

test('심볼 정규화: 다른 두 응답도 읽힘 (마보갓맛 7지역, 티메토 7지역)', () => {
  assert.equal(normalizeSymbols(fixture('mabogat-symbol-equipment.json'))!.regions.length, 7);
  const tm = normalizeSymbols(fixture('timeto-symbol-equipment.json'))!;
  assert.equal(tm.regions.find((r) => r.region === '소멸의 여로')!.level, 11);
});

test('헥사 정규화: 코어 레벨 합 (솔 야누스 0 레벨 포함)', () => {
  const h = normalizeHexa(nongHexa)!;
  assert.equal(h.cores.length, 8);
  assert.equal(h.levelSum, 7);
  assert.equal(normalizeHexa(fixture('mabogat-hexamatrix.json'))!.levelSum, 1);
  assert.deepEqual(normalizeHexa({ date: null, character_hexa_core_equipment: null }), { cores: [], levelSum: 0 });
  assert.deepEqual(normalizeHexa(h), h);
});

test('전날 대비 심볼 변화: 레벨업, 숙제 수행 추정, 안 한 지역', () => {
  const prev = normalizeSymbols(nongSym);
  const cur = normalizeSymbols(bumpSymbols(nongSym, { '소멸의 여로': { level: 15, growth: 0 }, '세르니움': { growth: 45 } }));
  const d = diffSymbols(prev, cur)!;
  assert.deepEqual(d.levelUps, [{ region: '소멸의 여로', kind: 'arcane', from: 14, to: 15, maxed: false }]);
  assert.deepEqual(d.homeworkDone, ['소멸의 여로', '세르니움']);
  assert.ok(d.homeworkSkipped.includes('아르크스'));
  assert.equal(d.homeworkSkipped.length, 6);
  assert.equal(diffSymbols(null, cur), null);
  const lines = symbolNews('농끈배메', d, null);
  assert.deepEqual(lines.map((l) => l.text), [
    '농끈배메 소멸의 여로 심볼 Lv.15',
    '농끈배메 오늘 숙제 (추정): 소멸의 여로, 세르니움 완료, 츄츄 아일랜드, 레헬른, 아르카나, 모라스, 에스페라, 아르크스 안 함',
  ]);
});

test('만렙 지역은 「안 함」 에서 빠지고, 만렙 달성은 큰 소식', () => {
  const at19 = normalizeSymbols(bumpSymbols(nongSym, { '레헬른': { level: 19 } }));
  const at20 = normalizeSymbols(bumpSymbols(nongSym, { '레헬른': { level: 20, growth: 0 } }));
  const d = diffSymbols(at19, at20)!;
  assert.equal(d.levelUps[0].maxed, true);
  const news = symbolNews('갑', d, null);
  assert.equal(news[0].kind, 'symbol_max');
  assert.equal(news[0].text, '갑 아케인 레헬른 심볼 만렙 (Lv.20)');
  const stay = diffSymbols(at20, at20)!;
  assert.ok(!stay.homeworkSkipped.includes('레헬른'));
});

test('헥사 변화: 코어 레벨업과 해금', () => {
  const prev = normalizeHexa(nongHexa);
  const cur = normalizeHexa(bumpHexa(nongHexa, { '크림슨 팩텀': 2, '솔 야누스': 1 }));
  const d = diffHexa(prev, cur)!;
  assert.equal(d.sumDelta, 2);
  assert.deepEqual(d.levelUps.map((u) => [u.name, u.from, u.to]), [['크림슨 팩텀', 1, 2], ['솔 야누스', 0, 1]]);
  const lines = symbolNews('농끈배메', null, d);
  assert.deepEqual(lines.map((l) => [l.kind, l.text]), [
    ['hexa_level', '농끈배메 헥사 크림슨 팩텀 Lv.2'],
    ['hexa_unlock', '농끈배메 헥사 솔 야누스 해금'],
  ]);
});
