import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { gradeOf, roomScore, SCORE_GRADES, SCORE_WEIGHTS, scoreRows } from './score.ts';
import { demoInput, demoRoom, fixture, member, mk, seasonOpts } from './test-helpers.ts';

test('가중치 합 1, 등급 6단계 (남의 등급명 없음)', () => {
  const sum = Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b!, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  assert.equal(SCORE_GRADES.length, 6);
  assert.ok(!SCORE_GRADES.some((g) => /브론즈|실버|골드|플래티넘|다이아|챌린저|마스터/.test(g.name)));
  assert.deepEqual([0, 199, 200, 599, 600, 949, 950, 1000].map(gradeOf), ['새싹', '새싹', '풀잎', '단풍', '황금단풍', '별단풍', '무지개단풍', '무지개단풍']);
});

test('점수: 모든 축 1등이면 1000, 없는 축은 방 전체에 없을 때만 뺌', () => {
  const full = { exp: 100, pace: 100, steady: 100, power: 100, symbol: 100, hexa: 100 };
  assert.deepEqual(scoreRows([full]), [1000]);
  const noSym = { ...full, symbol: null, hexa: null };
  assert.deepEqual(scoreRows([noSym]), [1000]); // 방 전체 미수집 -> 빼고 다시 나눔
  // 남은 있는데 나만 없으면 0 으로
  const [a, b] = scoreRows([{ ...full, hexa: null }, full]);
  assert.equal(b, 1000);
  assert.equal(a, 900);
  // 페이스는 점수에 안 들어감
  assert.deepEqual(scoreRows([{ ...full, pace: 0 }]), [1000]);
});

test('모의 방 점수와 어제 대비', () => {
  const s = roomScore(demoRoom());
  assert.equal(s.hidden, false);
  assert.deepEqual(s.usedAxes, ['exp', 'power', 'steady']);
  const top = s.members[0];
  assert.deepEqual([top.name, top.score, top.grade, top.rank, top.delta], ['잠수함', 1000, '무지개단풍', 1, 0]);
  const late = s.members.find((m) => m.name === '늦깎이')!;
  assert.ok(late.delta! > 0);
  const fresh = s.members.find((m) => m.name === '오늘시작')!;
  assert.equal(fresh.yesterday, null);
  assert.equal(fresh.grade, '새싹');
  assert.equal(fresh.rank, 6);
  for (let i = 1; i < s.members.length; i++) assert.ok(s.members[i - 1].score >= s.members[i].score);
});

test('심볼, 헥사가 들어오면 축으로 쓰고 등급 변화 표시', () => {
  const input = demoInput();
  const rabbit = member(input, '꾸준토끼');
  rabbit.series.at(-1)!.symbols = fixture('nongkkeun-symbol-equipment.json');
  rabbit.series.at(-1)!.hexa = fixture('nongkkeun-hexamatrix.json');
  const s = roomScore(buildRoom(input, seasonOpts));
  assert.deepEqual(s.usedAxes, ['exp', 'power', 'steady', 'symbol', 'hexa']);
  const r = s.members.find((m) => m.name === '꾸준토끼')!;
  // 어제는 심볼, 헥사가 방에 없었고 오늘은 꾸준토끼 혼자 1등 -> 점수 급등, 등급 상승
  assert.ok(r.delta! > 0);
  assert.equal(r.gradeChange, 'up');
});

test('첫날은 숨김', () => {
  const s = roomScore(buildRoom({ members: [mk('a', [['2026-12-17', 200, 1, 100]])] }));
  assert.equal(s.hidden, true);
});
