import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom, EXP_TABLE, isSeasonCharacter } from './exp.ts';
import { climb, handicap, handicapBoards, handicapUnit, HANDICAP_FLOOR_LV } from './handicap.ts';
import { demoRoom, mk, SEASON_START } from './test-helpers.ts';

const seasonOpt = { virtualStart: (m: Parameters<typeof isSeasonCharacter>[0]) => isSeasonCharacter(m, '2026-12-01') };

test('핸디캡 단위는 출발 레벨 필요 경험치, Lv200 아래는 Lv200 으로 하한', () => {
  const room = buildRoom({ members: [] });
  assert.equal(handicapUnit(250, room), EXP_TABLE.need[250]);
  assert.equal(handicapUnit(30, room), EXP_TABLE.need[HANDICAP_FLOOR_LV]);
});

test('핸디캡: 고레벨 1레벨과 저레벨 1레벨이 같은 점수, 시즌 캐릭터는 하한 적용', () => {
  const room = buildRoom(
    {
      members: [
        mk('고렙', [['2026-12-01', 260, 0], ['2026-12-05', 261, 0]]),
        mk('중렙', [['2026-12-01', 220, 0], ['2026-12-05', 221, 0]]),
        mk('신규', [['2026-12-02', 120, 0], ['2026-12-05', 150, 0]], { created: '2026-12-02' }),
      ],
    },
    seasonOpt,
  );
  const rows = handicap(room, '2026-12-01', '2026-12-05');
  const by = (n: string) => rows.find((r) => r.name === n)!;
  assert.equal(by('고렙').score, 1);
  assert.equal(by('중렙').score, 1);
  assert.equal(by('고렙').rank, by('중렙').rank);
  // 시즌 캐릭터도 첫 실제 점 (Lv120) 에서 출발 (시즌 첫날의 나와 같은 출발 레벨)
  assert.equal(by('신규').fromVirtual, false);
  assert.equal(by('신규').fromLv, 120);
  assert.equal(by('신규').floored, true);
  // 하한 단위 = Lv200 필요 경험치. Lv120 -> 150 증가를 그걸로 나눈 값
  assert.ok(by('신규').score < 1, `신규 ${by('신규').score}`);
  // 그냥 증가량 순위는 고렙이 1등
  assert.equal(by('고렙').plainRank, 1);
});

test('핸디캡: 실제 점이 하루뿐인 시즌 캐릭터는 판에 없음', () => {
  const room = buildRoom({ members: [mk('a', [['2026-12-01', 250, 0], ['2026-12-05', 250, 50]]), mk('오늘', [['2026-12-05', 10, 0]], { created: '2026-12-05' })] }, seasonOpt);
  assert.deepEqual(handicap(room, '2026-12-01', '2026-12-05').map((r) => r.name), ['a']);
});

test('모의 방 핸디캡과 등반', () => {
  const room = demoRoom();
  const b = handicapBoards(room, SEASON_START);
  assert.equal(b.season.rows.length, 5);
  assert.ok(!b.season.rows.some((r) => r.name === '오늘시작'));
  // 증가량 1등 (늦깎이, 후반 몰아치기) 이 핸디캡에서는 뒤로, 증가량 꼴찌 뉴비샛별 (낮은 레벨) 이 앞으로
  const late = b.season.rows.find((r) => r.name === '늦깎이')!;
  assert.equal(late.plainRank, 1);
  assert.ok(late.rank > 1);
  const newbie = b.season.rows.find((r) => r.name === '뉴비샛별')!;
  assert.deepEqual([newbie.plainRank, newbie.rank], [5, 1]);
  const c = climb(room);
  assert.equal(c.dates.length, 30);
  assert.equal(c.targets[0].lv, 270);
  assert.ok(c.lines.every((l) => l.values.at(-1) == null || l.values.at(-1)! < c.targets[0].T));
});
