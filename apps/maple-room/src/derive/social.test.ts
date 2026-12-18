import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom, totalExp } from './exp.ts';
import { actualPercent, bounties, cheerBoard, duoStreak, goalView, holdersOf, judgeBet, judgePair, pairsFor, pairsWeek, predictionBoard, rarityOf, SOCIAL_RULES } from './social.ts';
import { demoRoom, mk } from './test-helpers.ts';

const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(from + 'T00:00:00Z') + i * 86400e3).toISOString().slice(0, 10));

test('짝: 같은 방, 같은 주면 늘 같은 짝 (멤버 순서와 무관), 주가 바뀌면 다시 섞음', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const one = pairsFor('roomcode01', '2026-12-17', ids);
  assert.deepEqual(pairsFor('roomcode01', '2026-12-17', [...ids].reverse()), one);
  assert.equal(one.length, 3);
  assert.deepEqual(one.flat().sort(), ids);
  // 주와 방이 바뀌면 시드가 바뀜 (적어도 몇 주 안에 한 번은 다른 짝)
  const weeks = ['2026-12-24', '2026-12-31', '2027-01-07', '2027-01-14'].map((w) => JSON.stringify(pairsFor('roomcode01', w, ids)));
  assert.ok(weeks.some((w) => w !== JSON.stringify(one)));
});

test('짝: 홀수면 마지막 조가 셋, 한 명이면 짝 없음', () => {
  const g = pairsFor('roomcode01', '2026-12-17', ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(g.map((x) => x.length), [2, 3]);
  assert.deepEqual(pairsFor('roomcode01', '2026-12-17', ['a', 'b', 'c']).map((x) => x.length), [3]);
  assert.deepEqual(pairsFor('roomcode01', '2026-12-17', ['a']), []);
});

test('짝 판정: 둘 다 5일 성장이면 성공, 주가 끝나도 못 채우면 실패, 아직이면 진행', () => {
  const week = '2026-12-17';
  const d = ['2026-12-16', ...days(week, 7)];
  const grow = mk('grow', d.map((x, i) => [x, 250, 10 + i] as [string, number, number]));
  const lazy = mk('lazy', d.map((x, i) => [x, 250, i < 4 ? 10 + i : 13] as [string, number, number]));
  const room = buildRoom({ members: [grow, lazy, mk('grow2', d.map((x, i) => [x, 250, 20 + i] as [string, number, number]))] });
  assert.equal(judgePair(room, ['id-grow', 'id-grow2'], week, '2026-12-24')?.state, 'success');
  const fail = judgePair(room, ['id-grow', 'id-lazy'], week, '2026-12-24')!;
  assert.deepEqual([fail.state, fail.minDays], ['fail', 3]);
  assert.equal(judgePair(room, ['id-grow', 'id-lazy'], week, '2026-12-20')?.state, 'running');
});

test('짝 판정: 레벨업 합 3 (Lv200 위만) 이면 성공', () => {
  const week = '2026-12-17';
  const a = mk('a', [['2026-12-16', 250, 10], ['2026-12-17', 252, 10]]);
  const b = mk('b', [['2026-12-16', 260, 10], ['2026-12-17', 261, 10]]);
  const low = mk('low', [['2026-12-16', 10, 10], ['2026-12-17', 150, 10]]);
  const room = buildRoom({ members: [a, b, low] });
  const ok = judgePair(room, ['id-a', 'id-b'], week, '2026-12-17')!;
  assert.deepEqual([ok.state, ok.levelSum], ['success', 3]);
  assert.equal(judgePair(room, ['id-low', 'id-b'], week, '2026-12-17')!.levelSum, 1);
});

test('지난 주 짝에는 그 주 뒤에 들어온 멤버가 없음', () => {
  const room = demoRoom();
  const last = pairsWeek(room, 'demo', '2026-12-10', '2026-12-17');
  assert.ok(!last.pairs.flatMap((p) => p.members.map((m) => m.name)).includes('오늘시작'));
  assert.ok(pairsWeek(room, 'demo', '2026-12-17', '2026-12-17').pairs.flatMap((p) => p.members.map((m) => m.name)).includes('오늘시작'));
});

test('단짝 연속: 조원 모두 성장한 날이 이어진 일수, 하루 쉬면 끊김', () => {
  const a = mk('a', [['2026-12-13', 250, 1], ['2026-12-14', 250, 2], ['2026-12-15', 250, 3], ['2026-12-16', 250, 4], ['2026-12-17', 250, 5]]);
  const b = mk('b', [['2026-12-13', 250, 1], ['2026-12-14', 250, 2], ['2026-12-15', 250, 2], ['2026-12-16', 250, 4], ['2026-12-17', 250, 5]]);
  const room = buildRoom({ members: [a, b] });
  assert.equal(duoStreak(room.tracks, '2026-12-17'), 2);
  assert.equal(duoStreak([room.tracks[0]], '2026-12-17'), 4);
});

test('응원판: 최근 7일, 1등 (동점 모두)', () => {
  const room = demoRoom();
  const c = [
    { d: '2026-12-17', to: 'demo00000005' },
    { d: '2026-12-16', to: 'demo00000005' },
    { d: '2026-12-16', to: 'demo00000001' },
    { d: '2026-12-01', to: 'demo00000001' },
    { d: '2026-12-01', to: 'demo00000001' },
  ];
  const b = cheerBoard(room, c, '2026-12-17');
  assert.deepEqual(b.top.map((x) => x.name), ['뉴비샛별']);
  assert.equal(b.rows.find((x) => x.name === '꾸준토끼')?.count, 1);
});

test('잠수 현상금: 3일 잠수부터, 응원이 더해지고, 돌아온 날 귀환', () => {
  const idle = mk('idle', [['2026-12-12', 250, 10], ['2026-12-13', 250, 20], ['2026-12-14', 250, 20], ['2026-12-15', 250, 20], ['2026-12-16', 250, 20]]);
  const room = buildRoom({ members: [idle] });
  const now = bounties(room, [{ d: '2026-12-15', to: 'id-idle' }, { d: '2026-12-10', to: 'id-idle' }], '2026-12-16');
  assert.deepEqual(now.map((x) => [x.idleDays, x.cheers, x.bounty, x.returned]), [[3, 1, 4, false]]);
  const back = buildRoom({ members: [mk('idle', [...idle.series.map((p) => [p.d, p.lv, p.rate] as [string, number, number]), ['2026-12-17', 250, 30]])] });
  const r = bounties(back, [{ d: '2026-12-15', to: 'id-idle' }], '2026-12-17');
  assert.deepEqual(r.map((x) => [x.returned, x.bounty]), [[true, 4]]);
  assert.match(r[0].text, /귀환/);
  // 이틀 잠수는 현상금 없음
  assert.deepEqual(bounties(buildRoom({ members: [mk('x', [['2026-12-15', 250, 1], ['2026-12-16', 250, 1], ['2026-12-17', 250, 1]])] }), [], '2026-12-17'), []);
});

test('예측: 실제 증가 % 와의 평균 오차가 작은 순, 판정 2개 미만은 판에 없음', () => {
  const room = demoRoom();
  const t = room.tracks.find((x) => x.name === '꾸준토끼')!;
  const actual = actualPercent(t, '2026-12-16')!;
  assert.ok(actual > 20 && actual < 30);
  const preds = [
    { day: '2026-12-16', v: 'a', name: '정확', to: t.id, pct: actual },
    { day: '2026-12-15', v: 'a', name: '정확', to: t.id, pct: actualPercent(t, '2026-12-15')! + 1 },
    { day: '2026-12-16', v: 'b', name: '대충', to: t.id, pct: actual + 20 },
    { day: '2026-12-15', v: 'b', name: '대충', to: t.id, pct: 0 },
    { day: '2026-12-16', v: 'c', name: '한번', to: t.id, pct: actual },
    // 아직 기록이 없는 날은 판정 안 함
    { day: '2026-12-18', v: 'a', name: '정확', to: t.id, pct: 10 },
  ];
  const b = predictionBoard(room, preds, '2026-12-17');
  assert.deepEqual(b.board.map((x) => [x.name, x.n]), [['정확', 2], ['대충', 2]]);
  assert.equal(b.board[0].avgErr, 0.5);
  assert.ok(!b.recent.some((x) => x.day === '2026-12-18'));
});

test('개인 목표: 약속 선 위면 ahead, 아래면 behind, 닿으면 done, 기한 지나면 missed', () => {
  const room = demoRoom();
  const t = room.tracks.find((x) => x.name === '꾸준토끼')!;
  const start = totalExp(257, 0).toString();
  const g = (level: number, by: string) => goalView(room, { memberId: t.id, level, by, set: '2026-12-10', startT: start }, room.today)!;
  assert.equal(g(262, '2027-01-31').state, 'ahead');
  assert.equal(g(270, '2026-12-20').state, 'behind');
  assert.equal(g(258, '2026-12-20').state, 'done');
  assert.equal(g(270, '2026-12-16').state, 'missed');
  const ahead = g(262, '2027-01-31');
  assert.ok(ahead.progress > 0 && ahead.progress < 1);
  assert.ok(ahead.needText && ahead.paceText);
});

test('내기: 주간 증가는 주가 끝나야 판정, 진 쪽 이름, 비기면 비김', () => {
  const room = demoRoom();
  const bet = { id: 'x', a: 'demo00000002', b: 'demo00000001', metric: 'weekGain' as const, week: '2026-12-10', at: 0 };
  const done = judgeBet(room, bet, '2026-12-17')!;
  assert.deepEqual([done.state, done.winner, done.loserName], ['done', 'demo00000001', '주말전사']);
  const open = judgeBet(room, { ...bet, week: '2026-12-17' }, '2026-12-17')!;
  assert.equal(open.state, 'open');
  const tie = buildRoom({ members: [mk('a', [['2026-12-09', 250, 1], ['2026-12-10', 250, 2], ['2026-12-16', 250, 2]]), mk('b', [['2026-12-09', 250, 1], ['2026-12-10', 250, 2], ['2026-12-16', 250, 2]])] });
  const t = judgeBet(tie, { ...bet, a: 'id-a', b: 'id-b' }, '2026-12-17')!;
  assert.deepEqual([t.state, t.winner, t.text], ['done', null, '비김']);
});

test('내기: 핸디캡은 Lv200 필요 경험치를 하한으로, 레벨 도달은 먼저 닿은 쪽', () => {
  const lowA = mk('lowA', [['2026-12-09', 100, 0], ['2026-12-16', 120, 0]]);
  const hiB = mk('hiB', [['2026-12-09', 260, 0], ['2026-12-16', 260, 50]]);
  const room = buildRoom({ members: [lowA, hiB] });
  const h = judgeBet(room, { id: 'h', a: 'id-lowA', b: 'id-hiB', metric: 'handicap', week: '2026-12-10', at: 0 }, '2026-12-17')!;
  // Lv100~120 경험치는 Lv200 한 레벨보다 훨씬 적어서 하한이 걸리면 신규가 이기지 않음
  assert.equal(h.winner, 'id-hiB');
  const race = buildRoom({ members: [mk('a', [['2026-12-14', 254, 90], ['2026-12-15', 255, 1]]), mk('b', [['2026-12-14', 250, 0], ['2026-12-15', 250, 50]])] });
  const lv = judgeBet(race, { id: 'l', a: 'id-a', b: 'id-b', metric: 'level', level: 255, week: '2026-12-14', at: 0 }, '2026-12-15')!;
  assert.deepEqual([lv.state, lv.winner], ['done', 'id-a']);
  const notYet = judgeBet(race, { id: 'l', a: 'id-a', b: 'id-b', metric: 'level', level: 260, week: '2026-12-14', at: 0 }, '2026-12-15')!;
  assert.equal(notYet.state, 'open');
});

test('희귀도: 표본 30명 미만이면 집계 중, 3일 지난 방은 빼고, 비율만', () => {
  const e = (day: string, members: number, steady: number) => ({ day, members, holders: { steady } });
  assert.equal(rarityOf([e('2026-12-17', 12, 3)], '2026-12-17').pending, true);
  const r = rarityOf([e('2026-12-17', 20, 4), e('2026-12-16', 20, 6), e('2026-12-01', 50, 50)], '2026-12-17');
  assert.equal(r.pending, false);
  assert.equal(r.sample, 40);
  assert.equal(r.titles.find((x) => x.key === 'steady')?.pct, 25);
  assert.equal(SOCIAL_RULES.raritySample, 30);
  // 같은 사람이 같은 칭호를 두 번 받아도 한 명
  assert.deepEqual(holdersOf([{ key: 'steady', memberId: 'a' }, { key: 'steady', memberId: 'a' }, { key: 'mvp', memberId: 'b' }]), { steady: 1, mvp: 1 });
});

test('짝 퀘스트 실패 (fixtures/demo-pairs-fail.json): 가상 출발점 없이 실제 레벨업만, 주가 지나면 실패', async () => {
  const fs = await import('node:fs');
  const fx = JSON.parse(fs.readFileSync(new URL('../../fixtures/demo-pairs-fail.json', import.meta.url), 'utf8'));
  const room = buildRoom({ name: fx.name, members: fx.members }, { virtualStart: (m) => (m.created ?? '') >= fx.seasonStart });
  const r = judgePair(room, ['pairfail0001', 'pairfail0002'], '2026-12-10', fx.clockDay)!;
  assert.equal(r.state, 'fail');
  assert.deepEqual(r.members.map((m) => [m.name, m.grownDays, m.levelUps]), [['쉬는날', 3, 0], ['월드리프', 1, 1]]);
  assert.equal(r.levelSum, 1);
  assert.equal(r.text, '성장 1일, 레벨업 합 1. 이번엔 못 채움');
  // 주 안이면 진행 중
  assert.equal(judgePair(room, ['pairfail0001', 'pairfail0002'], '2026-12-10', '2026-12-16')!.state, 'running');
});