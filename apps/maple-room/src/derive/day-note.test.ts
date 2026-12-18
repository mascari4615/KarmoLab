import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom, EXP_TABLE } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { dayNotes } from './day-note.ts';
import { mk } from './test-helpers.ts';

const B = 100_000_000n;

test('이번 주 순위, 7일 평균 배수, 방 순위를 한 문장으로', () => {
  // 12/17 (목) 이 주 시작. 12/10~12/16 평소 10억, 12/17 15억, 12/18 30억
  const room = buildRoom({ members: [
    grow('갑', '2026-12-09', 260, 0, [...Array(8).fill(10n * B), 15n * B, 30n * B]),
    grow('을', '2026-12-09', 260, 0, [...Array(8).fill(10n * B), 15n * B, 40n * B]),
  ] });
  const n = dayNotes(room, '2026-12-19').find((x) => x.name === '갑')!;
  assert.equal(n.kind, 'up');
  assert.match(n.text, /이번 주 가장 많이 오른 날/);
  assert.match(n.text, /7일 평균의 2\.\d배/);
  assert.match(n.text, /방 2등/);
});

test('첫날: 만든 지 30일 안이면 생성 n일 만에, 아니면 기록 첫날', () => {
  const room = buildRoom({ members: [
    mk('새', [['2026-12-17', 120, 50]], { created: '2026-12-15' }),
    mk('옛', [['2026-12-17', 260, 50]], { created: '2024-01-01' }),
  ] }, { virtualStart: (m) => m.created! >= '2026-12-01' });
  const [a, b] = dayNotes(room, '2026-12-17');
  assert.equal(a.text, '생성 3일 만에 Lv.120 50%');
  assert.match(b.text, /^기록 첫날 Lv\.260 50%/);
});

test('그대로인 날과 레벨업, 오늘 점 없음', () => {
  const need = EXP_TABLE.need[250];
  const room = buildRoom({ members: [
    grow('쉼', '2026-12-14', 250, 10, [B, 0n, 0n, 0n]),
    grow('업', '2026-12-16', 250, 90, [need / 5n]),
    mk('늦', [['2026-12-15', 250, 0]]),
  ] });
  const ns = dayNotes(room, '2026-12-18');
  assert.match(ns[0].text, /^3일째 그대로/);
  assert.equal(ns[2].kind, 'none');
  const up = dayNotes(room, '2026-12-17')[1];
  assert.match(up.text, /^Lv\.251 달성/);
});
