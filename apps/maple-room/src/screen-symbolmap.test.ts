// 심볼 완성 지도 (C22) 폰 폭 배치 시험 (점검 8차 화면). css/sections/spotlight2.css 원문에서 폰 규칙을 읽어 셈
// - 375 폭 카드 안 (본문과 카드 여백을 뺀 309px, 모의 방 실측) 에 지역 8개 (모의 방) 와 이름, 합 칸이 다 들어감
// - 지역이 더 많아도 격자 최소 폭 <= min-width 라 넘친 칸은 카드 안 가로 밀기 (.sx-scroll) 로만 보임
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const css = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'css', 'sections', 'spotlight2.css'), 'utf8');
/** 375 폭에서 .sx-scroll 의 안쪽 폭 (모의 방 실측) */
const PHONE_INNER = 309;

function phoneGrid() {
  const block = /@media \(max-width:\s*480px\)\s*\{(.*)\}\s*$/m.exec(css.split('\n').find((l) => l.includes('@media') && l.includes('.sx-sm{')) ?? '')?.[1];
  assert.ok(block, '폰 폭 .sx-sm 규칙이 있어야 함');
  const cols = /\.sx-sm\{grid-template-columns:(\d+)px repeat\(var\(--n\),minmax\((\d+)px,1fr\)\) (\d+)px;gap:(\d+)px;min-width:calc\((\d+)px \+ var\(--n\) \* (\d+)px \+ (\d+)px\)/.exec(block!);
  assert.ok(cols, block);
  const [name, cell, sum, gap, a, b, c] = cols!.slice(1).map(Number);
  return { gridMin: (n: number) => name + n * cell + sum + (n + 1) * gap, minWidth: (n: number) => a + n * b + c };
}

test('폰 폭: 지역 8개 지도가 카드 안에 다 들어감 (넘침 0)', () => {
  const g = phoneGrid();
  assert.ok(g.minWidth(8) <= PHONE_INNER, `min-width ${g.minWidth(8)} > ${PHONE_INNER}`);
  assert.ok(g.gridMin(8) <= PHONE_INNER, `격자 ${g.gridMin(8)} > ${PHONE_INNER}`);
});

test('지역이 많아도 격자 최소 폭이 min-width 를 안 넘음 (밀기 폭 밖으로 칸이 새지 않음)', () => {
  const g = phoneGrid();
  for (let n = 1; n <= 20; n++) assert.ok(g.gridMin(n) <= g.minWidth(n), `n=${n}: ${g.gridMin(n)} > ${g.minWidth(n)}`);
});
