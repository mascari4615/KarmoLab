import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dayDiff, forecastDate, formatExp, kstDate, weekday, weekStart } from './common.ts';
import {
  buildRoom, buildTrack, compareSentence, dailyGain, daysToLevel, EXP_TABLE, gainPercent, levelFromTotal, overtakeDays, pace, totalExp,
} from './exp.ts';
import { demoRoom, mk } from './test-helpers.ts';

const t = EXP_TABLE;

test('날짜: KST 문자열 산술은 시간대를 타지 않음', () => {
  assert.equal(kstDate(Date.UTC(2026, 11, 16, 14, 59)), '2026-12-16');
  assert.equal(kstDate(Date.UTC(2026, 11, 16, 15, 0)), '2026-12-17');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(dayDiff('2026-10-19', '2026-12-17'), 59);
  assert.equal(weekday('2026-12-17'), 4); // 목요일
  assert.equal(weekStart('2026-12-17'), '2026-12-17');
  assert.equal(weekStart('2026-12-16'), '2026-12-10');
  assert.equal(weekStart('2026-12-23'), '2026-12-17');
});

test('경험치 표: BigInt 로 읽고 총 경험치 계산', () => {
  assert.equal(t.maxLevel, 350);
  assert.equal(totalExp(1, 0), 0n);
  assert.equal(totalExp(260, 0), t.total[260]);
  assert.equal(totalExp(266, 50), t.total[266] + t.need[266] / 2n);
  assert.equal(t.need[260], 1731919984062n);
  assert.equal(totalExp(350, 0), t.total[350]);
  assert.ok(totalExp(340, 12.345) > 2n ** 53n); // Number 정밀도 밖도 정확
});

test('levelFromTotal 은 totalExp 의 역', () => {
  for (const [lv, rate] of [[1, 0], [140, 42.952], [259, 99.999], [260, 7.178], [299, 0.001]] as const) {
    const back = levelFromTotal(totalExp(lv, rate));
    assert.equal(back.lv, lv);
    assert.ok(Math.abs(back.rate - rate) < 0.002, `${lv} ${rate} -> ${back.rate}`);
  }
});

test('하루 증가량: 레벨업을 끼면 두 레벨의 필요 경험치로 나눠 계산', () => {
  const g = dailyGain({ lv: 259, rate: 77.009 }, { lv: 260, rate: 7.178 })!;
  const want = t.need[259] - (t.need[259] * 77009n) / 100000n + (t.need[260] * 7178n) / 100000n;
  assert.ok(g - want <= 1n && want - g <= 1n);
  assert.equal(dailyGain(null, { lv: 1, rate: 0 }), null);
  assert.equal(dailyGain({ lv: 10, rate: null }, { lv: 10, rate: 5 }), null);
  assert.ok(Math.abs(gainPercent({ lv: 266, rate: 50 }, { lv: 267, rate: 10 }) - 60) < 1e-9);
});

test('트랙: 생성일 이전 버림, rate null 은 구멍, 같은 날은 뒤 것, 구멍은 보간', () => {
  const m = mk('구멍', [
    ['2026-11-30', 200, 10],
    ['2026-12-01', 200, 20],
    ['2026-12-01', 200, 30],
    ['2026-12-02', 200, null],
    ['2026-12-04', 200, 60],
  ], { created: '2026-12-01' });
  const tr = buildTrack(m);
  assert.deepEqual(tr.days.map((x) => x.d), ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
  assert.equal(tr.days[0].rate, 30);
  assert.equal(tr.days[0].gain, null);
  assert.deepEqual(tr.days.map((x) => x.filled), [false, true, true, false]);
  const sum = tr.days.slice(1).reduce((a, x) => a + x.gain!, 0n);
  assert.equal(sum, totalExp(200, 60) - totalExp(200, 30));
  assert.ok(Math.abs(tr.days[1].rate - 40) < 0.01 && Math.abs(tr.days[2].rate - 50) < 0.01);
});

test('트랙: 시즌 캐릭터 가상 출발점 (생성 전날 Lv1 0%)', () => {
  const m = mk('새싹', [['2026-12-17', 10, 40, 120000]], { created: '2026-12-17' });
  const plain = buildTrack(m);
  assert.equal(plain.days.length, 1);
  assert.equal(plain.days[0].gain, null);
  const v = buildTrack(m, { virtualStart: true });
  assert.equal(v.days.length, 2);
  assert.equal(v.days[0].d, '2026-12-16');
  assert.ok(v.days[0].virtual);
  // 첫 실제 점은 증가 없음 (Lv1 부터의 전부를 하루 증가로 보지 않음)
  assert.equal(v.days[1].gain, null);
  assert.equal(v.days[1].T, totalExp(10, 40));
  // 생성 이틀 뒤 첫 점이어도 가상 점과 첫 점 사이는 메우지 않음 (가짜 레벨업, 고지 도착 방지)
  const late = buildTrack(mk('늦게', [['2026-12-19', 30, 0], ['2026-12-20', 31, 0]], { created: '2026-12-17' }), { virtualStart: true });
  assert.deepEqual(late.days.map((x) => [x.d, x.virtual, x.filled, x.gain == null]), [
    ['2026-12-16', true, false, true], ['2026-12-19', false, false, true], ['2026-12-20', false, false, false],
  ]);
});

test('방 만들기: 오늘은 가장 늦은 기록, 숨긴 멤버 제외, 오늘 뒤 기록 버림', () => {
  const room = buildRoom({ members: [mk('a', [['2026-12-16', 200, 1]]), mk('b', [['2026-12-17', 200, 1]]), mk('c', [['2026-12-17', 200, 1]], { hidden: true })] });
  assert.equal(room.today, '2026-12-17');
  assert.deepEqual(room.tracks.map((x) => x.name), ['a', 'b']);
  const cut = buildRoom({ members: [mk('a', [['2026-12-16', 200, 1], ['2026-12-18', 200, 5]])] }, { today: '2026-12-17' });
  assert.equal(cut.tracks[0].days.length, 1);
});

test('모의 방: 총 경험치와 7일 페이스', () => {
  const room = demoRoom();
  assert.equal(room.today, '2026-12-17');
  const [rabbit, , sub] = room.tracks;
  assert.equal(rabbit.days.at(-1)!.T, totalExp(260, 7.178));
  assert.equal(sub.days.length, 60);
  // 잠수함은 Lv.266 이라 하루 2~4% 뿐, 몰아치는 늦깎이가 7일 페이스 1등
  const late = room.tracks.find((x) => x.name === '늦깎이')!;
  assert.ok(pace(late, room.today)! > pace(rabbit, room.today)!);
  assert.ok(pace(rabbit, room.today)! > pace(sub, room.today)!);
  const newbie = room.tracks.find((x) => x.name === '뉴비샛별')!;
  assert.ok(newbie.days[0].virtual && newbie.days[0].d === '2026-10-28');
});

test('비교 문장: 레벨 n 차이, 총 경험치 x배, 한 레벨 무게 y배', () => {
  const c = compareSentence({ name: '꾸준토끼', lv: 260, rate: 7.178 }, { name: '잠수함', lv: 266, rate: 79.233 });
  assert.equal(c.text, '잠수함과 꾸준토끼, 레벨 6 차이, 총 경험치 3.7배, 한 레벨 무게 1.4배');
  assert.equal(c.higher, '잠수함');
  const one = compareSentence({ name: '갑', lv: 260, rate: 1 }, { name: '을', lv: 259, rate: 99 });
  assert.equal(one.levelDiff, 1);
  assert.match(one.text, /레벨 1 차이, 총 경험치 1\.0\d배, 한 레벨 무게 7\.1배$/);
  const same = compareSentence({ name: '갑', lv: 250, rate: 10 }, { name: '을', lv: 250, rate: 60 });
  assert.match(same.text, /^을과 갑, 같은 Lv\.250 지만 총 경험치 .+ 차이$/);
});

test('추월까지 n일 (7일 페이스 유지)', () => {
  const room = demoRoom();
  const by = (n: string) => room.tracks.find((x) => x.name === n)!;
  // 늦깎이는 12/17 주말전사를 넘었고 다음은 꾸준토끼
  const late = overtakeDays(by('늦깎이'), by('꾸준토끼'), room.today)!;
  assert.equal(late.days, 1);
  assert.equal(late.date, '2026-12-18');
  assert.equal(overtakeDays(by('늦깎이'), by('주말전사'), room.today)!.days, 0);
  // 쉬는 주말전사는 몰아치는 늦깎이를 못 따라잡음
  const never = overtakeDays(by('주말전사'), by('늦깎이'), room.today)!;
  assert.equal(never.days, null);
  assert.match(never.text, /못 따라잡음/);
  assert.equal(overtakeDays(by('잠수함'), by('꾸준토끼'), room.today)!.days, 0);
  const tiny = overtakeDays(by('오늘시작'), by('뉴비샛별'), room.today)!;
  assert.equal(tiny.days, null);
  // 정확한 값: 격차 100, 하루 30 좁힘 -> 4일
  const small = buildRoom({
    members: [
      mk('앞', [['2026-12-01', 1, 0], ['2026-12-02', 1, 0]]),
      mk('뒤', [['2026-12-01', 1, 0], ['2026-12-02', 1, 0]]),
    ],
  });
  small.tracks[0].days[1].T = 100n;
  small.tracks[0].days[1].gain = 10n;
  small.tracks[1].days[1].gain = 40n;
  assert.equal(overtakeDays(small.tracks[1], small.tracks[0], '2026-12-02')!.days, 4);
});

test('목표 레벨까지 n일, 아득하면 null', () => {
  const room = demoRoom();
  const sub = room.tracks.find((x) => x.name === '잠수함')!;
  // Lv.266 은 하루 2~4% 라 270 이 멀고, 몰아치는 늦깎이가 더 빠름
  assert.equal(daysToLevel(sub, 270, room.today), 115);
  assert.equal(daysToLevel(room.tracks.find((x) => x.name === '늦깎이')!, 270, room.today), 66);
  assert.equal(daysToLevel(sub, 250, room.today), 0);
  assert.equal(daysToLevel(room.tracks.find((x) => x.name === '오늘시작')!, 270, room.today), null);
});

test('큰 수 표기: 1만 미만 쉼표, 만과 억은 정수, 조는 유효 숫자 셋 (화면 format.js eok 와 같은 단위)', () => {
  assert.equal(formatExp(309801874567n), '3,098억');
  assert.equal(formatExp(4283037000000n), '4.28조');
  assert.equal(formatExp(42830370000000n), '42.8조');
  assert.equal(formatExp(428303700000000n), '428조');
  assert.equal(formatExp(12345n), '1만');
  assert.equal(formatExp(45054321n), '4,505만');
  assert.equal(formatExp(250000000n), '3억');
  assert.equal(formatExp(8228n), '8,228');
  assert.equal(formatExp(999n), '999');
  assert.equal(formatExp(0n), '0');
  assert.equal(formatExp(-45054321n), '-4,505만');
  // 반올림이 단위를 넘으면 위 단위로 (「10,000만」, 「10,000억」 금지)
  assert.equal(formatExp(999_960_000n), '10억');
  assert.equal(formatExp(99_999_600_000_000n / 100n), '1조');
});

test('같은 열의 값은 한 규칙: 억 아래 단위 소수 없음, 조만 소수', async () => {
  const file = new URL('../../public/js/format.js', import.meta.url).href;
  const { eok } = (await import(file)) as { eok: (v: number) => string };
  // 1만 이상은 화면 eok 와 글자까지 같음
  for (const v of [12_345n, 45_054_321n, 309_801_874_567n, 4_283_037_000_000n, 42_830_370_000_000n, 428_303_700_000_000n]) {
    assert.equal(formatExp(v), eok(Number(v) / 1e8), String(v));
  }
});

test('예상 날짜: 올해면 M/D, 다른 해면 YY.MM.DD', () => {
  assert.equal(forecastDate('2026-12-30', '2026-12-17'), '12/30');
  assert.equal(forecastDate('2027-01-13', '2026-12-17'), '27.01.13');
  assert.equal(forecastDate('2027-12-18', '2026-12-18'), '27.12.18');
});
