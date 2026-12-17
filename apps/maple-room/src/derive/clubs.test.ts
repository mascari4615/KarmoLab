import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from './common.ts';
import { buildRoom } from './exp.ts';
import { CLUB_RULES, seasonClubs } from './clubs.ts';
import { demoRoom, mk, SEASON_START } from './test-helpers.ts';

/** n 일 기록. rateOf(i) = 그날 경험치%, 레벨 고정 250 (구간 안에서 증가량 = % 차이) */
function rows(start: string, n: number, rateOf: (i: number) => number, powerOf: (i: number) => number = () => 1000): Array<[string, number, number, number]> {
  return Array.from({ length: n }, (_, i) => [addDays(start, i), 250, rateOf(i), powerOf(i)]);
}
const START = '2026-11-02'; // 월요일

describe('성향 클럽', () => {
  it('시즌 14일 전에는 숨김, 14일째부터 보임', () => {
    const at13 = buildRoom({ members: [mk('a', rows(START, 13, (i) => i))] });
    assert.equal(seasonClubs(at13, START).hidden, true);
    assert.equal(seasonClubs(at13, START).members.length, 0);
    const at14 = buildRoom({ members: [mk('a', rows(START, 14, (i) => i))] });
    const r = seasonClubs(at14, START);
    assert.equal(r.hidden, false);
    assert.equal(r.seasonDays, CLUB_RULES.minSeasonDays);
  });

  it('꾸준형 문턱 0.8 경계', () => {
    // 21일 기록 = 증가 20번. 16번 성장 (0.8) 이면 꾸준형, 15번 (0.75) 이면 아님
    const grow = (k: number) => (i: number) => Math.min(i, k); // k 일까지만 매일 +1
    const yes = seasonClubs(buildRoom({ members: [mk('a', rows(START, 21, grow(16)))] }), START).members[0];
    assert.equal(yes.stats.growthRatio, 0.8);
    assert.ok(yes.clubs.includes('steady'));
    const no = seasonClubs(buildRoom({ members: [mk('a', rows(START, 21, grow(15)))] }), START).members[0];
    assert.ok(!no.clubs.includes('steady'));
  });

  it('주말형은 토, 일 증가 비중 0.5 이상, 몰아치기형은 변동계수 1 이상', () => {
    // 주말에만 +5, 평일 0
    let acc = 0;
    const weekendOnly = rows(START, 28, (i) => {
      const dow = (i + 1) % 7; // START 월 = 1
      if (i > 0 && (dow === 0 || dow === 6)) acc += 5;
      return acc;
    });
    const m = seasonClubs(buildRoom({ members: [mk('w', weekendOnly)] }), START).members[0];
    assert.equal(m.stats.weekendShare, 1);
    assert.equal(m.club, 'weekend'); // 주말 비중 1/0.5 = 2 가 변동계수보다 큼
    assert.ok(m.clubs.includes('burst'));
  });

  it('증가 기록 7일 미만 멤버는 무소속', () => {
    const room = buildRoom({ members: [mk('old', rows(START, 20, (i) => i)), mk('new', rows(addDays(START, 14), 6, (i) => i))] });
    const r = seasonClubs(room, START);
    const late = r.members.find((x) => x.name === 'new')!;
    assert.equal(late.club, null);
    assert.equal(late.days, 5);
  });

  it('스펙형은 방 안 상대값: 전투력은 많이, 경험치는 적게 오른 사람', () => {
    const room = buildRoom({
      members: [
        mk('exp', rows(START, 20, (i) => i * 4, (i) => 1000 + i)),
        mk('mid', rows(START, 20, (i) => i * 2, (i) => 1000 + i * 5)),
        mk('gear', rows(START, 20, (i) => (i % 2 ? i : i - 1), (i) => 1000 + i * 50)),
      ],
    });
    const r = seasonClubs(room, START);
    assert.ok(r.members.find((x) => x.name === 'gear')!.clubs.includes('spec'));
    assert.ok(!r.members.find((x) => x.name === 'exp')!.clubs.includes('spec'));
  });

  it('모의 방: 꾸준토끼 꾸준형, 주말전사 주말형, 오늘시작 무소속', () => {
    const r = seasonClubs(demoRoom(), SEASON_START);
    const by = (n: string) => r.members.find((m) => m.name === n)!;
    assert.equal(by('꾸준토끼').club, 'steady');
    assert.equal(by('주말전사').club, 'weekend');
    assert.equal(by('오늘시작').club, null);
    assert.equal(r.clubs.length, 4);
    assert.deepEqual(r.clubs.find((c) => c.key === 'weekend')!.memberIds, [by('주말전사').memberId]);
  });
});
