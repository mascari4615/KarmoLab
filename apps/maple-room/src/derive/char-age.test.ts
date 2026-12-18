import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { charAge } from './char-age.ts';
import { demoRoom } from './test-helpers.ts';

test('오래된 순, 생성일 없으면 끝, 생성 당일은 1일', () => {
  const r = buildRoom({ members: [
    grow('갑', '2026-12-10', 260, 0, [0n], { created: '2024-12-11' }),
    grow('을', '2026-12-10', 250, 0, [0n]),
    grow('병', '2026-12-10', 200, 0, [0n], { created: '2026-12-11' }),
    grow('정', '2026-12-10', 240, 0, [0n], { created: '2025-12-11' }),
  ] });
  const a = charAge(r);
  assert.deepEqual(a.rows.map((x) => x.id), ['id-갑', 'id-정', 'id-병', 'id-을']);
  assert.equal(a.rows[2].days, 1);
  assert.equal(a.rows[3].days, null);
  assert.equal(a.rows[0].years, 2);
});

test('생성일이 기간 끝 뒤면 모름, 모의 방은 NaN 없음', () => {
  const r = buildRoom({ members: [grow('갑', '2026-12-10', 260, 0, [0n], { created: '2026-12-30' })] });
  assert.equal(charAge(r).ready, false);
  const d = charAge(demoRoom());
  assert.ok(d.ready && !JSON.stringify(d).includes('NaN'));
});
