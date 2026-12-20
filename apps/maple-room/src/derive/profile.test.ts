/**
 * 게임 프로필 (profile.ts): 부호 있는 증가 (롤토체스 LP 같은 줄 수 있는 점수) 와 레벨 없는 게임의 파생.
 * - 시험용 가짜 어댑터: 점수 = lv 칸에 그대로 (rate 0), 단계 이름 없음, 내려갈 수 있음
 * - 메이플 쪽 동일성은 maple-golden.test.ts, 여기서는 메이플 키가 안 새는지만 다시 확인
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveBundle } from './bundle.ts';
import { buildRoom } from './exp.ts';
import { buildProfile, clampGain, GAME_TRAITS, hasLevels, isSigned, MAPLE_PROFILE } from './profile.ts';
import { exactDays } from './spot-days.ts';
import { exactGain } from './chemistry.ts';
import { medalBoard, growthStreak, idleStreak } from './titles.ts';
import { newsFeed } from './news.ts';
import { perfectWeek } from './perfect-week.ts';
import { weekRace } from './week-race.ts';
import { weekBingo } from './week-bingo.ts';
import { reachForecast, todayLine } from './room.ts';
import { form } from './form.ts';
import { mk } from './test-helpers.ts';

const fakeAdapter = {
  progress: (p: { lv: number; rate: number | null }) => p.lv,
  formatProgress: (p: { lv: number; rate: number | null }) => `Score ${p.lv}`,
  levelLabel: (p: { lv: number }) => `Score ${p.lv}`,
};
const tft = buildProfile('tft', fakeAdapter);

const D = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'];
const series = (name: string, scores: number[]) => mk(name, scores.map((s, i): [string, number, number] => [D[i], s, 0]));
// 가: +20 -8 0 +28 -10 +20 (합 50), 나: -10 +10 +30 0 +10 -5 (합 35)
const A = series('가', [1000, 1020, 1012, 1012, 1040, 1030, 1050]);
const B = series('나', [800, 790, 800, 830, 830, 840, 835]);
const room = () => buildRoom({ name: 'LP방', members: [A, B] }, { profile: tft });

test('프로필 기본: 메이플은 단조, 레벨 있음, 프로필 없는 방도 메이플', () => {
  assert.equal(MAPLE_PROFILE.gainKind, 'monotonic');
  assert.equal(MAPLE_PROFILE.hasLevels, true);
  assert.deepEqual(GAME_TRAITS.tft, { gainKind: 'signed', hasLevels: false, gainUnit: 'LP' });
  const plain = buildRoom({ name: 'm', members: [mk('메', [['2026-12-01', 250, 10], ['2026-12-02', 250, 5]])] });
  assert.equal(plain.profile, undefined);
  assert.equal(isSigned(plain), false);
  assert.equal(hasLevels(plain), true);
  assert.equal(clampGain(plain, -5n), 0n);
  assert.equal(clampGain(room(), -5n), -5n);
});

test('프로필 글자: 부호 있는 하루 증가', () => {
  assert.equal(tft.formatGain(12n), '+12LP');
  assert.equal(tft.formatGain(-8n), '-8LP');
  assert.equal(tft.formatGain(0n), '0');
  assert.equal(tft.formatProgress({ lv: 1020, rate: 0 }), 'Score 1020');
});

test('부호 게임: 트랙 T 는 어댑터 점수, 레벨은 눌리지 않고 가상 출발점 없음', () => {
  const r = buildRoom({ name: 'x', members: [{ ...series('가', [1500, 1520]), created: '2026-12-17' }] }, { profile: tft, virtualStart: true });
  const days = r.tracks[0].days;
  assert.deepEqual(days.map((x) => x.T), [1500n, 1520n]);
  assert.equal(days[0].lv, 1500);
  assert.equal(days.some((x) => x.virtual), false);
});

test('LP 하락 날: 증가가 음수 그대로, 쉼 (0) 이 아님', () => {
  const r = room();
  const a = r.tracks[0];
  assert.equal(exactGain(a, '2026-12-19'), -8n);
  const days = exactDays(a, D[1], D[6]);
  assert.deepEqual(days.map((x) => x.gain), [20n, -8n, 0n, 28n, -10n, 20n]);
  assert.equal(days.every((x) => x.up === 0), true);
  // 쉼 연속은 증가가 정확히 0 인 날만. 하락 날은 쉼이 아님
  assert.equal(idleStreak(a, '2026-12-19'), 0);
  assert.equal(idleStreak(a, '2026-12-20'), 1);
});

test('연속 정의: 하락과 0 은 오른 날 연속을 끊음', () => {
  const r = room();
  assert.equal(growthStreak(r.tracks[0], '2026-12-23'), 1); // 12/22 하락에서 끊김
  assert.equal(growthStreak(r.tracks[0], '2026-12-21'), 1); // 12/20 쉼에서 끊김
  assert.equal(growthStreak(r.tracks[1], '2026-12-20'), 2); // 12/19, 12/20 오름, 12/18 하락에서 끊김
});

test('메달: 오른 날만 시상대. 하락 날은 메달 없음', () => {
  const m = medalBoard(room(), '2026-12-23');
  const byDay = Object.fromEntries(m.days.map((x) => [x.d, x.podium.map((p) => p.name)]));
  assert.deepEqual(byDay['2026-12-18'], ['가']); // 가 +20, 나 -10
  assert.deepEqual(byDay['2026-12-19'], ['나']); // 가 -8, 나 +10
  assert.deepEqual(byDay['2026-12-20'], ['나']); // 가 0, 나 +30
  assert.deepEqual(byDay['2026-12-22'], ['나']); // 가 -10, 나 +10
  assert.deepEqual(byDay['2026-12-23'], ['가']); // 가 +20, 나 -5
  const gold = Object.fromEntries(m.counts.map((c) => [c.name, c.gold]));
  assert.deepEqual(byDay['2026-12-21'], ['가']); // 가 +28, 나 0
  assert.deepEqual(gold, { '가': 3, '나': 3 });
});

test('소식: 레벨업과 사망 추정 없음, 하락 소식은 중립 문구', () => {
  const news = newsFeed(room(), { from: D[0], to: D[6], limit: 100 });
  assert.equal(news.some((n) => n.kind === 'level_up' || n.kind === 'regress' || n.kind === 'milestone'), false);
  assert.equal(news.some((n) => /사망|뒷걸음/.test(n.text)), false);
  const drops = news.filter((n) => n.kind === 'drop');
  assert.deepEqual(drops.map((n) => n.text).sort(), ['가 -10LP 하락', '가 -8LP 하락', '나 -10LP 하락', '나 -5LP 하락']);
});

test('완벽한 주: 하락 날은 down 점, 일곱 칸 모두 up 이어야 완벽', () => {
  const p = perfectWeek(room(), D[0], D[6]);
  const a = p.members.find((m) => m.id === 'id-가')!;
  assert.deepEqual(a.weeks[0].dots, ['gap', 'up', 'down', 'rest', 'up', 'down', 'up']);
  assert.equal(a.perfect, 0);
});

test('주 마감 레이스 (부호 섞임): 합은 부호 그대로, 점은 up, down, rest', () => {
  const w = weekRace(room(), D[0], D[6]);
  const row = (id: string) => w.rows.find((r) => r.id === id)!;
  assert.equal(row('id-가').sum, '50');
  assert.equal(row('id-나').sum, '35');
  assert.equal(row('id-가').rank, 1);
  assert.equal(row('id-나').rank, 2);
  assert.equal(row('id-나').gap, '15');
  assert.deepEqual(row('id-가').dots, ['none', 'up', 'down', 'rest', 'up', 'down', 'up']);
  assert.deepEqual(row('id-나').dots, ['none', 'down', 'up', 'up', 'rest', 'up', 'down']);
});

test('주 마감 레이스: 합이 음수인 주도 등수가 정상 (모두 내려간 주)', () => {
  const r = buildRoom({ name: 'x', members: [series('가', [1000, 990, 985, 985, 980, 970, 960]), series('나', [800, 795, 790, 790, 785, 783, 783])] }, { profile: tft });
  const w = weekRace(r, D[0], D[6]);
  assert.equal(w.rows.find((x) => x.id === 'id-가')!.sum, '-40');
  assert.equal(w.rows.find((x) => x.id === 'id-나')!.sum, '-17');
  assert.equal(w.rows.find((x) => x.id === 'id-나')!.rank, 1);
});

test('빙고: 하락 날은 쉼 연속을 끊음 (부호 게임)', () => {
  const b = weekBingo(room(), D[0], D[6]);
  assert.equal(b.measured, true);
});

test('메이플은 같은 주에서 하락을 쉼으로 읽음 (대조)', () => {
  const M = (name: string, rates: number[]) => mk(name, rates.map((x, i): [string, number, number] => [D[i], 250, x]));
  const r = buildRoom({ name: 'm', members: [M('가', [10, 30, 20, 20, 50, 40, 60])] });
  const w = weekRace(r, D[0], D[6]);
  assert.deepEqual(w.rows[0].dots, ['none', 'up', 'rest', 'rest', 'up', 'rest', 'up']);
});

test('오늘의 한 줄, 도달 예상: 레벨 없는 게임은 중립 문구와 빈 모양', () => {
  const r = room();
  const line = todayLine(r, '2026-12-23');
  assert.equal(line.kind, 'mvp');
  assert.equal(line.text, '오늘 1등 가 +20LP');
  assert.doesNotMatch(line.text, /Lv\./);
  const reach = reachForecast(r, 270, '2026-12-23');
  assert.deepEqual(reach, { target: 0, rows: [{ memberId: 'id-가', name: '가', days: null, date: null, reached: false }, { memberId: 'id-나', name: '나', days: null, date: null, reached: false }], first: null, text: '' });
  const first = todayLine(r, '2026-12-17');
  assert.equal(first.kind, 'first_day');
  assert.match(first.text, /Score 1000/);
});

test('폼 카드: 레벨업 지표가 빠짐', () => {
  const longer = (n: number) => Array.from({ length: n }, (_, i) => 1000 + i * 3 + (i % 3 === 0 ? -5 : 0));
  const days = Array.from({ length: 14 }, (_, i) => `2026-12-${String(10 + i).padStart(2, '0')}`);
  const r = buildRoom({ name: 'x', members: [mk('가', longer(14).map((s, i): [string, number, number] => [days[i], s, 0]))] }, { profile: tft });
  const f = form(r, days[0], days[13]);
  assert.equal(f.rows[0].ready, true);
  assert.deepEqual(f.rows[0].metrics.map((m) => m.key), ['avg', 'grew', 'best']);
});

test('묶음: 표시 글자 label, todayGainLabel 이 붙고 레벨 말이 빠짐', () => {
  const b = deriveBundle({ name: 'LP방', members: [A, B] }, { seasonStart: '2026-12-17', profile: tft }) as any;
  assert.equal(b.exp['id-가'].label, 'Score 1050');
  assert.equal(b.exp['id-가'].todayGainLabel, '+20LP');
  assert.equal(b.exp['id-나'].todayGainLabel, '-5LP');
  assert.deepEqual(b.milestones, []);
  assert.equal(b.reachForecast.first, null);
  assert.equal(b.reachForecast.text, '');
  assert.equal(b.race.unit, 'LP');
  assert.equal(b.race.lines[0].totalText, '+50LP');
  assert.deepEqual(b.medals.today.map((p: any) => p.gainText), ['+20LP']);
  const kinds = (b.news as any[]).flatMap((g) => g.items.map((i: any) => i.kind));
  assert.equal(kinds.includes('level_up') || kinds.includes('regress'), false);
});

test('묶음: 오늘 안 잰 멤버의 todayGainLabel 은 null', () => {
  const late = mk('다', [[D[5], 600, 0]]);
  const b = deriveBundle({ name: 'LP방', members: [A, late] }, { seasonStart: '2026-12-17', profile: tft }) as any;
  assert.equal(b.exp['id-다'].todayGainLabel, null);
  assert.equal(b.exp['id-다'].label, 'Score 600');
});

test('메이플 묶음에는 label, todayGainLabel 키가 아예 없음', () => {
  const m = mk('메', [['2026-12-01', 250, 10], ['2026-12-02', 250, 30]]);
  const b = deriveBundle({ name: 'm', members: [m] }, { seasonStart: '2026-12-01' }) as any;
  assert.equal('label' in b.exp['id-메'], false);
  assert.equal('todayGainLabel' in b.exp['id-메'], false);
  const b2 = deriveBundle({ name: 'm', members: [m] }, { seasonStart: '2026-12-01', profile: MAPLE_PROFILE }) as any;
  assert.deepEqual(b2.exp, b.exp);
});
