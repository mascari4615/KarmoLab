import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from './common.ts';
import { buildRoom } from './exp.ts';
import { ghost, grass, pairStreaks, restStreak, veteran } from './streaks.ts';
import { demoRoom, mk } from './test-helpers.ts';

/** from 부터 하루씩, steps[i] = 그날 오른 % (0 이면 그대로). Lv200 0% 출발 */
function run(name: string, from: string, steps: number[], lv = 200) {
  const rows: Array<[string, number, number]> = [[from, lv, 0]];
  let rate = 0;
  steps.forEach((s, i) => {
    rate += s;
    rows.push([addDays(from, i + 1), lv, rate]);
  });
  return mk(name, rows);
}

test('터줏대감: 성장일 수, 동률이면 합계 증가, 둘 다 같으면 공동', () => {
  const room = buildRoom({
    members: [
      run('적게', '2026-12-03', Array(14).fill(1)),
      run('많이', '2026-12-03', Array(14).fill(2)),
      run('하루쉼', '2026-12-03', [...Array(13).fill(5), 0]),
    ],
  });
  const v = veteran(room, '2026-12-17');
  assert.deepEqual(v.rows.map((r) => [r.name, r.days]), [['많이', 14], ['적게', 14], ['하루쉼', 13]]);
  // 횟수가 같으면 증가량과 무관하게 공동 (고레벨이 늘 이기지 않게)
  assert.deepEqual(v.winners, ['id-많이', 'id-적게']);
  // 14일이 같으면 기록 전체 성장일 수가 많은 쪽
  const longer = buildRoom({ members: [run('짧게', '2026-12-03', Array(14).fill(9)), run('길게', '2026-11-25', Array(22).fill(1))] });
  assert.deepEqual(veteran(longer, '2026-12-17').winners, ['id-길게']);
  const tie = buildRoom({ members: [run('가', '2026-12-03', Array(14).fill(2)), run('나', '2026-12-03', Array(14).fill(2))] });
  assert.deepEqual(veteran(tie, '2026-12-17').winners, ['id-가', 'id-나']);
});

test('휴식권: 주마다 한 장, 같은 주 두 번째 0일에 끊김', () => {
  // 12-02 출발. 12-03~05 성장, 12-06 0 (휴식권), 12-07 성장, 12-08 0 (같은 주 두 번째) -> 끊김, 12-09 성장
  const room = buildRoom({ members: [run('a', '2026-12-02', [1, 1, 1, 0, 1, 0, 1])] });
  const s = restStreak(room.tracks[0], '2026-12-09');
  assert.equal(s.streak, 1);
  assert.equal(s.best, 4);
  assert.equal(s.ticketLeft, false);
  assert.deepEqual(s.rests, []);
});

test('휴식권이 주 경계 (목요일) 에서 다시 생긴다', () => {
  // 12-03~05 성장, 12-06 0 (첫 주 휴식권), 12-07~09 성장, 12-10 (목) 0 (새 주 휴식권), 12-11~12 성장
  const room = buildRoom({ members: [run('a', '2026-12-02', [1, 1, 1, 0, 1, 1, 1, 0, 1, 1])] });
  const s = restStreak(room.tracks[0], '2026-12-12');
  assert.equal(s.streak, 8);
  assert.deepEqual(s.rests, ['2026-12-06', '2026-12-10']);
  assert.equal(s.ticketLeft, false);
  // 다음 주 목요일이면 다시 남음
  const room2 = buildRoom({ members: [run('a', '2026-12-02', [1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1])] });
  assert.equal(restStreak(room2.tracks[0], '2026-12-18').ticketLeft, true);
});

test('오늘 아직 0 이면 끊지 않고 대기', () => {
  const room = buildRoom({ members: [run('a', '2026-12-02', [1, 1, 0])] });
  const s = restStreak(room.tracks[0], '2026-12-05');
  assert.equal(s.streak, 2);
  assert.equal(s.todayPending, true);
  assert.deepEqual(s.rests, []);
});

test('단짝 연속: 둘 다 성장한 날만, 한쪽 0 이면 끊김', () => {
  const room = buildRoom({
    members: [run('a', '2026-12-02', [1, 1, 1, 1, 1, 1]), run('b', '2026-12-02', [1, 1, 1, 0, 1, 1]), run('c', '2026-12-02', [0, 0, 0, 0, 0, 0])],
  });
  const p = pairStreaks(room, '2026-12-08');
  const ab = p.find((x) => x.a === 'id-a' && x.b === 'id-b')!;
  assert.equal(ab.streak, 2);
  assert.equal(ab.best, 3);
  assert.equal(p[0], ab);
  assert.equal(p.find((x) => x.b === 'id-c')!.best, 0);
});

test('잔디: 본인 최대 대비 4단계, 기록 없는 칸은 null, 하루뿐이면 hasData 없음', () => {
  const room = buildRoom({ members: [run('a', '2026-12-10', [4, 1, 2, 3, 0]), mk('one', [['2026-12-15', 10, 1]])] });
  const g = grass(room.tracks[0], '2026-12-15', 2);
  assert.equal(g.from, '2026-12-03');
  const lv = (d: string) => g.cells.find((c) => c.d === d)!.level;
  assert.equal(lv('2026-12-05'), null);
  assert.equal(lv('2026-12-10'), null); // 첫 점은 전날 비교 없음
  assert.deepEqual(['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'].map(lv), [4, 1, 2, 3, 0]);
  assert.equal(g.grown, 4);
  assert.equal(grass(room.tracks[1], '2026-12-15').hasData, false);
});

test('고스트: 같은 날 번호로 7일 전의 나와 비교, 기록이 짧으면 null', () => {
  const room = buildRoom({ members: [run('a', '2026-12-01', [...Array(7).fill(1), ...Array(7).fill(2)]), run('b', '2026-12-10', [1, 1, 1, 1, 1])] });
  const g = ghost(room.tracks[0], '2026-12-15')!;
  assert.equal(g.ahead, 1);
  assert.equal(g.day, 7);
  assert.equal(g.now.length, 7);
  assert.ok(g.now[6]! > g.ghost[6]!);
  assert.equal(ghost(room.tracks[1], '2026-12-15'), null);
});

test('모의 방: 마지막 14일 모두 성장, 오늘 시작한 멤버는 1일', () => {
  const room = demoRoom();
  const v = veteran(room);
  // 주말전사의 평일 0.1% 는 자기 평균 1/4 미만이라 성장일이 아님. 나머지 넷이 14일
  assert.equal(v.rows.filter((r) => r.days === 14).length, 4);
  // 설계 의도: 꾸준토끼. 14일 동률을 기록 전체 성장일 수로 깸 (잠수함은 11월 잠수, 늦깎이와 뉴비샛별은 초반 느림)
  assert.deepEqual(v.winners, ['demo00000001']);
  assert.equal(v.rows.at(-1)!.name, '오늘시작');
  // 잠수함은 11월 중순 잠수로 끊겨 최장이 지금 연속보다 길지 않음
  const sub = room.tracks.find((t) => t.name === '잠수함')!;
  assert.ok(restStreak(sub, room.today).streak < restStreak(room.tracks[0], room.today).streak);
});
