import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom, totalExp } from './exp.ts';
import {
  growthStreak, idleStreak, steadyFloor, medalBoard, milestoneOrder, overtakes, personalBest, personalBestText, rankSeries, segmentRecords, todayTitles,
} from './titles.ts';
import { bumpHexa, bumpSymbols, demoInput, demoRoom, fixture, member, mk, seasonOpts } from './test-helpers.ts';

const holders = (r: ReturnType<typeof todayTitles>, key: string) => r.awards.filter((a) => a.key === key).map((a) => a.name);

test('모의 방 오늘 (12/17) 칭호', () => {
  const r = todayTitles(demoRoom());
  assert.equal(r.firstDay, false);
  // 마지막 날 꾸준토끼가 260 을 넘으며 1등 (늦깎이는 주말전사만 넘고 멈춤, 구경꾼은 이 6명 원본 밖)
  assert.deepEqual(holders(r, 'mvp'), ['꾸준토끼']);
  assert.equal(r.awards.find((a) => a.key === 'mvp')!.value, '+1,896억');
  // 주말전사 (평일 +4% 씩) 와 늦깎이 (초반 느림) 는 자기 평균 1/4 미만인 날에서 끊겨 꾸준토끼 혼자
  assert.deepEqual(holders(r, 'steady'), ['꾸준토끼']);
  assert.equal(r.awards.find((a) => a.key === 'steady')!.value, '59일');
  assert.deepEqual(holders(r, 'ironWall'), ['잠수함']);
  assert.equal(r.awards.find((a) => a.key === 'ironWall')!.text, '잠수함 60일째 1위 수성');
  assert.deepEqual(holders(r, 'specUp'), ['늦깎이']);
  assert.deepEqual(holders(r, 'chaser'), ['늦깎이']);
  assert.match(r.awards.find((a) => a.key === 'chaser')!.text, /^늦깎이, 주말전사와의 격차 .+ 좁힘$/);
  // 칩 값은 좁힌 양 (양수). 「-2,117억」 처럼 줄어든 값으로 안 보이게
  assert.equal(r.awards.find((a) => a.key === 'chaser')!.value, '1,788억 좁힘');
  assert.deepEqual(holders(r, 'cram'), ['꾸준토끼']); // 260 레벨 필요 경험치가 7배로 뛰어 같은 % 라도 경험치는 2.3배
  // 주말전사는 12/14 부터 잠수 (모의 원본의 최근 잠수 멤버, 잠수 현상금과 짝 퀘스트 실패 확인용)
  assert.deepEqual(holders(r, 'idle'), ['주말전사']);
  assert.equal(r.awards.find((a) => a.key === 'idle')!.value, '4일');
  assert.deepEqual(r.locked, []);
});

test('잠수왕은 3일째부터, 전투력 빈 날을 건너뛰고 계속 셈', () => {
  const room = demoRoom();
  const sub = room.tracks.find((t) => t.name === '잠수함')!;
  assert.equal(idleStreak(sub, '2026-11-09'), 2);
  assert.deepEqual(holders(todayTitles(room, '2026-11-09'), 'idle'), []);
  assert.deepEqual(holders(todayTitles(room, '2026-11-10'), 'idle'), ['잠수함']);
  const at17 = todayTitles(room, '2026-11-17'); // 전투력 null 인 날
  assert.equal(at17.awards.find((a) => a.key === 'idle')!.value, '10일');
  assert.equal(growthStreak(sub, '2026-11-17'), 0);
  // 전투력 null 다음 날 비교는 null 앞의 값과
  assert.ok(!holders(todayTitles(room, '2026-11-18'), 'specUp').includes('잠수함'));
});

test('벼락치기왕, 늦깎이, 레벨업 임박 (과거 날짜)', () => {
  const room = demoRoom();
  assert.deepEqual(holders(todayTitles(room, '2026-11-15'), 'cram'), ['주말전사']); // 일요일 몰아치기
  assert.deepEqual(holders(todayTitles(room, '2026-12-05'), 'lateBloomer'), ['늦깎이']);
  assert.deepEqual(holders(todayTitles(room, '2026-12-17'), 'lateBloomer'), []); // 가속이 2주 넘게 이어져 이제 평소 속도
  const near = todayTitles(room, '2026-11-11').awards.find((a) => a.key === 'nearLevel')!;
  assert.equal(near.text, '늦깎이 Lv.224 임박 (96.4%)');
});

test('99% 지옥, 레벨업 임박, 접속만 함', () => {
  const room = buildRoom({
    members: [
      mk('지옥', [['2026-12-01', 250, 99.1], ['2026-12-02', 250, 99.2], ['2026-12-03', 250, 99.3]]),
      mk('임박', [['2026-12-01', 250, 90], ['2026-12-02', 250, 93], ['2026-12-03', 250, 96]]),
      mk('접속', [['2026-12-01', 260, 50], ['2026-12-02', 260, 50], ['2026-12-03', 260, 50.005]]),
    ],
  });
  const r = todayTitles(room);
  assert.equal(r.awards.find((a) => a.key === 'hell99')!.text, '지옥 Lv.250 99%에서 3일째');
  assert.deepEqual(holders(r, 'nearLevel'), ['임박']);
  assert.deepEqual(holders(r, 'loginOnly'), ['접속']);
  assert.equal(r.awards.find((a) => a.key === 'loginOnly')!.value, '+0.005%');
  // 하루짜리 99% 는 지옥 아님
  assert.deepEqual(holders(todayTitles(room, '2026-12-01'), 'hell99'), []);
});

test('첫날: 한 점으로 정하는 칭호만, 나머지는 잠금', () => {
  const room = buildRoom({ members: [mk('가', [['2026-12-17', 266, 10, 1e8]]), mk('나', [['2026-12-17', 260, 90, 2e8]])] });
  const r = todayTitles(room);
  assert.equal(r.firstDay, true);
  assert.deepEqual(r.awards.map((a) => [a.key, a.name]), [['topLevel', '가'], ['topPower', '나']]);
  assert.ok(r.locked.some((l) => l.key === 'mvp' && l.reason === '내일부터 열림'));
  assert.ok(r.locked.some((l) => l.key === 'steady'));
  // 전투력 칭호는 전투력 단위 (점검 7차 중5: 경험치 단위로 억 정수 반올림해 「1억」 대 화면 「1.02억」)
  const p = todayTitles(buildRoom({ members: [mk('가', [['2026-12-17', 266, 10, 102345678]])] }));
  assert.equal(p.awards.find((a) => a.key === 'topPower')!.value, '1.02억');
  // 시즌 캐릭터 가상 출발점이 있어도 기록 1점이면 MVP 후보가 아님 (Lv1 부터의 전부를 하루 증가로 보지 않음)
  const season = buildRoom({ members: [mk('새', [['2026-12-17', 30, 1]], { created: '2026-12-17' }), mk('헌', [['2026-12-17', 250, 1]])] }, { virtualStart: (m) => m.created === '2026-12-17' });
  const st = todayTitles(season);
  assert.deepEqual(holders(st, 'mvp'), []);
  assert.ok(st.locked.some((l) => l.key === 'mvp' && l.reason === '내일부터 열림'));
});

test('심볼 장인과 헥사 투자자 (실제 응답을 하루 차이로 넣음)', () => {
  const input = demoInput();
  const rabbit = member(input, '꾸준토끼');
  const sub = member(input, '잠수함');
  const sym = fixture('nongkkeun-symbol-equipment.json');
  const hexa = fixture('nongkkeun-hexamatrix.json');
  rabbit.series.at(-2)!.symbols = sym;
  rabbit.series.at(-1)!.symbols = bumpSymbols(sym, { '세르니움': { growth: 45 }, '아르크스': { growth: 11 }, '모라스': { growth: 88 } });
  rabbit.series.at(-2)!.hexa = hexa;
  rabbit.series.at(-1)!.hexa = bumpHexa(hexa, { '크림슨 팩텀': 2 });
  sub.series.at(-2)!.symbols = sym;
  sub.series.at(-1)!.symbols = bumpSymbols(sym, { '세르니움': { growth: 45 } });
  sub.series.at(-2)!.hexa = hexa;
  sub.series.at(-1)!.hexa = bumpHexa(hexa, { '크림슨 팩텀': 3, '데스 VI': 2 });
  const r = todayTitles(buildRoom(input, seasonOpts));
  assert.equal(r.awards.find((a) => a.key === 'symbol')!.text, '꾸준토끼 심볼 숙제 3지역 (추정)');
  assert.equal(r.awards.find((a) => a.key === 'hexa')!.text, '잠수함 헥사 코어 +3 레벨');
});

test('메달판: 날마다 1, 2, 3등 누적', () => {
  const { counts, days } = medalBoard(demoRoom());
  const by = (n: string) => counts.find((c) => c.name === n)!;
  assert.equal(days.length, 59);
  // 금이 넷에게 나뉨: 평일은 꾸준토끼와 잠수함 (Lv.266 이라 하루 2~4% 로도 비슷한 경험치), 주말은 주말전사, 후반은 늦깎이
  assert.deepEqual(counts.map((c) => [c.name, c.gold, c.silver, c.bronze]), [
    ['꾸준토끼', 17, 23, 16],
    ['잠수함', 17, 10, 7],
    ['주말전사', 13, 19, 13],
    ['늦깎이', 12, 5, 22],
    ['뉴비샛별', 0, 2, 1],
    ['오늘시작', 0, 0, 0],
  ]);
  assert.equal(counts.reduce((s, c) => s + c.gold, 0), 59);
  // 잠수함이 쉰 날에는 다른 사람이 금
  assert.notEqual(days.find((d) => d.d === '2026-11-12')!.podium[0].name, '잠수함');
});

test('순위 시계열과 추월', () => {
  const room = demoRoom();
  const series = rankSeries(room);
  assert.equal(series.length, 60);
  assert.ok(series.every((p) => p.ranks['demo00000003'] === 1));
  assert.equal(series.at(-1)!.ranks['demo00000006'], 6);
  // 주말마다 주말전사가 꾸준토끼를 넘고 주 중반에 도로 밀림, 늦깎이가 12/17 쉬는 주말전사를 넘음
  const passes = overtakes(room).map((o) => [o.d, o.passer, o.passed]);
  assert.equal(passes.length, 17);
  assert.deepEqual(passes.slice(0, 2), [['2026-10-25', '주말전사', '꾸준토끼'], ['2026-10-26', '꾸준토끼', '주말전사']]);
  assert.deepEqual(passes.slice(-3), [['2026-12-13', '주말전사', '꾸준토끼'], ['2026-12-15', '꾸준토끼', '주말전사'], ['2026-12-17', '늦깎이', '주말전사']]);
  assert.deepEqual([series.at(-2)!.ranks['demo00000004'], series.at(-1)!.ranks['demo00000004']], [4, 3]);
  assert.deepEqual([series.at(-2)!.ranks['demo00000002'], series.at(-1)!.ranks['demo00000002']], [3, 4]);
  // 12/18 쉬던 주말전사가 돌아와 늦깎이를 다시 넘는 점을 더함
  const input = demoInput();
  member(input, '늦깎이').series.push({ d: '2026-12-18', lv: 259, rate: 70, power: 46000000, union: 5310 });
  member(input, '주말전사').series.push({ d: '2026-12-18', lv: 259, rate: 80, power: 48560000, union: 6550 });
  const next = buildRoom(input, seasonOpts);
  assert.deepEqual(overtakes(next).filter((o) => o.d === '2026-12-18').map((o) => [o.d, o.passer, o.passed]), [['2026-12-18', '주말전사', '늦깎이']]);
});

test('레벨 고지 도착 순서 (시즌 전 도착은 회색, 앞자리를 차지)', () => {
  const boards = milestoneOrder(demoRoom());
  const at = (lv: number) => boards.find((b) => b.level === lv)!.arrivals.map((a) => [a.name, a.d, a.order, a.pre]);
  assert.deepEqual(at(250), [
    ['잠수함', null, null, true],
    ['주말전사', '2026-11-15', 2, false],
    ['꾸준토끼', '2026-11-16', 3, false],
    ['늦깎이', '2026-12-11', 4, false],
  ]);
  assert.deepEqual(at(260), [['잠수함', null, null, true], ['꾸준토끼', '2026-12-17', 2, false]]);
  // 200 은 기록 전에 넘은 넷 뒤 5착
  assert.deepEqual(at(200).find((a) => a[0] === '뉴비샛별'), ['뉴비샛별', '2026-11-30', 5, false]);
  assert.ok(!boards.some((b) => b.level === 270));
});

test('같은 날 도착하면 그날 총 경험치 큰 쪽이 먼저', () => {
  const room = buildRoom({
    members: [
      mk('느린', [['2026-12-01', 269, 90], ['2026-12-02', 270, 1]]),
      mk('빠른', [['2026-12-01', 269, 80], ['2026-12-02', 270, 30]]),
    ],
  });
  const b = milestoneOrder(room, room.today, [270])[0];
  assert.deepEqual(b.arrivals.map((a) => [a.name, a.order]), [['빠른', 1], ['느린', 2]]);
});

test('레벨 구간 기록 (보간한 도착 시각으로)', () => {
  const recs = segmentRecords(demoRoom());
  const r = recs.find((x) => x.from === 240)!;
  assert.equal(r.best!.name, '늦깎이');
  assert.deepEqual(r.runs.map((x) => x.name), ['늦깎이']); // 나머지는 240 을 기록 전에 넘음
  assert.equal(r.text, `240 -> 250 구간 기록 늦깎이 ${r.best!.days}일`);
  const room = buildRoom({
    members: [
      mk('토끼', [['2026-12-01', 259, 99.9], ['2026-12-05', 265, 0]]),
      mk('거북', [['2026-12-01', 259, 99], ['2026-12-11', 265, 50]]),
    ],
  });
  const seg = segmentRecords(room).find((x) => x.from === 260)!;
  assert.equal(seg.best!.name, '토끼');
  assert.equal(seg.best!.estimated, true); // 사이 날이 보간
  assert.ok(seg.best!.days <= 4);
  assert.ok(seg.text.startsWith('260 -> 265 구간 기록 토끼'));
});

test('내 최고 하루', () => {
  const room = demoRoom();
  const sub = personalBest(room.tracks.find((t) => t.name === '잠수함')!, room.today);
  assert.equal(sub.best!.d, '2026-11-28'); // 3주 잠수 뒤 컴백한 날
  assert.equal(sub.newToday, false);
  const rabbit = personalBest(room.tracks.find((t) => t.name === '꾸준토끼')!, room.today);
  assert.equal(rabbit.newToday, true);
  assert.equal(personalBestText(rabbit), `꾸준토끼 최고 하루 12/17 +${'1,896억'} (오늘 경신)`);
  const one = buildRoom({ members: [mk('한점', [['2026-12-17', 200, 1]])] });
  assert.equal(personalBestText(personalBest(one.tracks[0], '2026-12-17')), '한점 최고 하루는 기록 이틀째부터');
  assert.equal(totalExp(1, 0), 0n);
});

test('꾸준왕: 보간한 구멍 날은 성장한 날로 세지 않음', () => {
  // 12/01 ~ 12/03 매일 기록, 12/04 ~ 12/08 구멍 (보간), 12/09 ~ 12/10 기록
  const a = mk('구멍', [['2026-12-01', 250, 10], ['2026-12-02', 250, 30], ['2026-12-03', 250, 50], ['2026-12-09', 251, 50], ['2026-12-10', 251, 70]]);
  const b = mk('매일', Array.from({ length: 10 }, (_, i) => [`2026-12-${String(i + 1).padStart(2, '0')}`, 240, i * 5] as [string, number, number]));
  const room = buildRoom({ members: [a, b] });
  const ta = room.tracks.find((t) => t.name === '구멍')!;
  assert.ok(ta.days.filter((x) => x.filled).length === 5);
  // 실제 관측 성장일은 12/02, 12/03, 12/09, 12/10 넷. 보간 5일까지 세면 9
  assert.equal(growthStreak(ta, '2026-12-10'), 4);
  // 고친 전에는 둘 다 9일로 공동 수상
  assert.deepEqual(holders(todayTitles(room), 'steady'), ['매일']);
});

test('꾸준왕: 자기 평균 1/4 미만인 날은 성장으로 안 셈', () => {
  // 주말 (12/05, 12/06) 에 크게, 평일엔 0.5% 씩
  const rows: Array<[string, number, number]> = [];
  let lv = 250, rate = 0;
  for (let i = 1; i <= 10; i++) {
    const d = `2026-12-${String(i).padStart(2, '0')}`;
    rate += i === 6 || i === 7 ? 60 : 0.5;
    while (rate >= 100) { lv++; rate -= 100; }
    rows.push([d, lv, Math.round(rate * 1000) / 1000]);
  }
  const room = buildRoom({ members: [mk('주말', rows)] });
  const t = room.tracks[0];
  assert.equal(growthStreak(t, '2026-12-10'), 9);
  assert.equal(growthStreak(t, '2026-12-10', steadyFloor(t, '2026-12-10')), 0);
});

test('기록 전 도착은 그 사람이 들어온 뒤의 도착에만 앞자리', () => {
  const room = buildRoom({ members: [
    mk('a', [['2026-12-01', 264, 90], ['2026-12-03', 265, 5], ['2026-12-16', 266, 1]]),
    mk('b', [['2026-12-15', 266, 50], ['2026-12-16', 266, 60]]),
  ] });
  const at = (lv: number) => milestoneOrder(room, room.today, [lv])[0].arrivals.map((x) => [x.name, x.order, x.pre]);
  // a 는 12/03 에 265, b 는 12/15 에 들어올 때 이미 266: a 의 265 는 여전히 1착
  assert.deepEqual(at(265), [['b', null, true], ['a', 1, false]]);
  // a 의 266 (12/16) 은 b 가 들어온 뒤라 2착
  assert.deepEqual(at(266), [['b', null, true], ['a', 2, false]]);
});