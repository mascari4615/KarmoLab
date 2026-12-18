/**
 * 멤버 꾸미기 (B9, B15, B21), 두 배 도전 (B26), 시즌 보관함 (B28) 순수 함수 시험
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { applyPrefs, checkShowcase, isPose, showcaseOf, showcaseOptions, spectatorIds, withoutSpectators, SHOWCASE_MAX } from './member-prefs.ts';
import { challengeBoard, challengeNews, challengeOpen, challengeRow, pruneChallenges, CHALLENGE_RULES } from './double-challenge.ts';
import { checkSeasonEnd, freezeSeason, publicSeasons, pushSeason, SEASON_ARCHIVE_RULES, type FrozenSeason } from './season-archive.ts';

const B = 1_000_000_000n;
// 2026-11-26 (목) 부터 14일 + 1점: 앞 주 매일 1억 (평소 = 1억), 둘째 주는 사람마다 다르게
const steady = grow('꾸준', '2026-11-25', 250, 10, [...Array(8).fill(B), ...Array(7).fill(B)]);
const double = grow('두배', '2026-11-25', 250, 10, [...Array(8).fill(B), ...Array(7).fill(3n * B)]);
const late = grow('늦게', '2026-11-25', 250, 10, [...Array(8).fill(B), 0n, 0n, 0n, 0n, 0n, 20n * B, 0n]);
const room = () => buildRoom({ members: [steady, double, late] });

describe('전시대 B9', () => {
  it('열쇠 형식: 칭호 갈래, 연속, 두 배. 최대 3개, 중복 거절', () => {
    assert.deepEqual(checkShowcase(['t:mvp', 'streak', 'x2']), ['t:mvp', 'streak', 'x2']);
    assert.equal(checkShowcase(['t:mvp', 'streak', 'x2', 't:steady']), null);
    assert.equal(checkShowcase(['t:mvp', 't:mvp']), null);
    assert.equal(checkShowcase(['t:nothing']), null);
    assert.equal(checkShowcase('t:mvp'), null);
    assert.deepEqual(checkShowcase([]), []);
    assert.equal(SHOWCASE_MAX, 3);
  });
  it('후보는 단계가 붙은 칭호와 연속, 두 배 횟수. 저장 열쇠 중 지금 받은 것만 보임', () => {
    const tier = { memberId: 'a', name: 'a', tiered: 1, items: [{ key: 'mvp', label: '오늘의 MVP', count: 6, tier: 'silver', tierLabel: '은', next: 20, left: 14 }, { key: 'idle', label: '잠수왕', count: 0, tier: null, tierLabel: null, next: 1, left: 1 }], streak: { best: 8, current: 2, tier: 'bronze', tierLabel: '동', next: 30, left: 22 } } as never;
    const opts = showcaseOptions(tier, 3);
    assert.deepEqual(opts.map((o) => [o.key, o.tier]), [['t:mvp', 'silver'], ['streak', 'bronze'], ['x2', 'silver']]);
    assert.deepEqual(showcaseOf(['x2', 't:idle', 't:mvp'], opts).map((o) => o.key), ['x2', 't:mvp']);
    assert.deepEqual(showcaseOptions(undefined, 0), []);
  });
});

describe('구경만 B15 와 포즈 B21', () => {
  it('구경만 멤버는 경쟁 입력에서 빠지고 날짜 기준은 그대로', () => {
    const r = room();
    const ids = spectatorIds({ 'id-두배': { spectator: true }, 'id-꾸준': { showcase: ['x2'] } });
    assert.deepEqual([...ids], ['id-두배']);
    const comp = withoutSpectators(r, ids);
    assert.deepEqual(comp.tracks.map((t) => t.name), ['꾸준', '늦게']);
    assert.equal(comp.today, r.today);
    assert.equal(withoutSpectators(r, new Set()), r);
  });
  it('포즈는 허용 목록만, 기본값은 지워 설정 없음 한 모양', () => {
    assert.ok(isPose({ a: 'A05', e: 'E13' }));
    assert.ok(isPose({ a: 'A02', e: '' }));
    assert.ok(!isPose({ a: 'A99', e: '' }));
    assert.ok(!isPose({ a: 'A02', e: 'E99' }));
    let map = applyPrefs({}, 'm', { spectator: true, pose: { a: 'A02', e: '' } });
    assert.deepEqual(map, { m: { spectator: true, pose: { a: 'A02', e: '' } } });
    map = applyPrefs(map, 'm', { spectator: false, pose: null });
    assert.deepEqual(map, {});
  });
});

describe('두 배 도전 B26', () => {
  it('선언 창은 목, 금 (KST 날짜)', () => {
    assert.equal(challengeOpen('2026-12-17'), true); // 목
    assert.equal(challengeOpen('2026-12-18'), true); // 금
    assert.equal(challengeOpen('2026-12-19'), false); // 토
    assert.equal(challengeOpen('2026-12-23'), false); // 수
  });
  it('목표 = 평소 x 7 x 2. 성공, 실패, 진행 중', () => {
    const r = room(); // 마지막 날 12-10 (목) = 둘째 주 12-03 ~ 12-09 가 끝남
    assert.equal(r.today, '2026-12-10');
    const week = '2026-12-03';
    const ok = challengeRow(r, { member: 'id-두배', week, at: 0 })!;
    assert.equal(ok.state, 'success');
    // 평소는 레벨% 반올림 때문에 1억에서 0.01% 안쪽으로 어긋남
    const want = B * 7n * CHALLENGE_RULES.factor;
    assert.ok(BigInt(ok.target!) - want < want / 1000n && want - BigInt(ok.target!) < want / 1000n);
    assert.equal(ok.pct, 135); // 12-03 은 첫 주 몫 1억, 그 뒤 3억 x 6
    const no = challengeRow(r, { member: 'id-꾸준', week, at: 0 })!;
    assert.equal(no.state, 'fail');
    assert.equal(no.pct, 50);
    const live = challengeRow(r, { member: 'id-꾸준', week: '2026-12-10', at: 0 })!;
    assert.equal(live.state, 'live');
    assert.equal(live.day, 1);
    assert.equal(challengeRow(r, { member: 'id-없음', week, at: 0 }), null);
  });
  it('금요일 선언은 목요일 증가를 안 셈 (점검 7차 하7: 목요일에 몰아친 뒤 선언)', () => {
    const r = room();
    const week = '2026-12-03';
    const kst = (d: string) => Date.parse(`${d}T12:00:00+09:00`);
    const thu = challengeRow(r, { member: 'id-두배', week, at: kst('2026-12-03') })!;
    const fri = challengeRow(r, { member: 'id-두배', week, at: kst('2026-12-04') })!;
    assert.equal(thu.pct, 135); // 목요일 선언 = 주 전체 (위 시험과 같음)
    assert.equal(fri.pct, 128); // 금 ~ 수 3억 x 6 = 18억, 목표 14억
    assert.ok(BigInt(fri.gain) < BigInt(thu.gain));
    assert.equal(fri.target, thu.target);
  });
  it('판정 소식: 성공은 목표를 넘은 날, 실패는 주 끝 다음 날. 성공 횟수는 칭호 열쇠', () => {
    const r = room();
    const list = [{ member: 'id-두배', week: '2026-12-03', at: 0 }, { member: 'id-꾸준', week: '2026-12-03', at: 0 }, { member: 'id-늦게', week: '2026-12-03', at: 0 }];
    const news = challengeNews(r, list);
    const by = Object.fromEntries(news.map((n) => [n.memberId, n]));
    // 두배: 1억 뒤 3억씩, 14억 목표 -> 여섯째 날 (12-08) 16억
    assert.equal(by['id-두배'].d, '2026-12-08');
    assert.equal(by['id-두배'].kind, 'challenge_success');
    assert.equal(by['id-꾸준'].d, '2026-12-10');
    assert.equal(by['id-꾸준'].kind, 'challenge_fail');
    // 늦게: 마지막 날 몰아쳐 21억으로 성공
    assert.equal(by['id-늦게'].d, '2026-12-09');
    const board = challengeBoard(r, list);
    assert.deepEqual(board.wins, { 'id-두배': 1, 'id-늦게': 1 });
    assert.equal(board.rows.length, 0);
    assert.equal(board.past.length, 3);
  });
  it('오래된 선언은 12주만 남김', () => {
    const kept = pruneChallenges([{ member: 'a', week: '2026-12-17', at: 3 }, { member: 'a', week: '2026-09-24', at: 1 }, { member: 'a', week: '2026-10-01', at: 2 }], '2026-12-18');
    assert.deepEqual(kept.map((c) => c.week), ['2026-10-01', '2026-12-17']);
  });
});

describe('시즌 보관함 B28', () => {
  it('끝날 검증: 7일 이상, 기록 마지막 날 이하', () => {
    assert.equal(checkSeasonEnd('2026-12-01', '2026-12-07', '2026-12-10'), null);
    assert.equal(checkSeasonEnd('2026-12-01', '2026-12-06', '2026-12-10'), 'too_short');
    assert.equal(checkSeasonEnd('2026-12-01', '2026-12-11', '2026-12-10'), 'end_future');
  });
  it('얼린 시즌은 글자와 수만, 순위는 끝날 총 경험치, 구경만은 순위 밖', () => {
    const r = room();
    const s = freezeSeason(r, '2026-11-26', '2026-12-09', 1, 123);
    assert.equal(s.rangeText, '11/26 ~ 12/9');
    assert.deepEqual(s.rows.map((x) => [x.rank, x.name]), [[1, '늦게'], [2, '두배'], [3, '꾸준']]);
    assert.doesNotThrow(() => JSON.stringify(s));
    assert.ok(JSON.stringify(s).length < SEASON_ARCHIVE_RULES.maxBytes);
    const w = freezeSeason(r, '2026-11-26', '2026-12-09', 1, 123, new Set(['id-두배']));
    assert.deepEqual(w.rows.map((x) => [x.rank, x.name]), [[1, '늦게'], [2, '꾸준'], [null, '두배']]);
  });
  it('보관 상한 8개, 넘으면 오래된 것부터. 보기 링크는 숨긴 멤버 id 를 빼고 최근 먼저', () => {
    let list: FrozenSeason[] = [];
    let dropped = 0;
    for (let i = 1; i <= 10; i++) ({ list, dropped } = pushSeason(list, { no: i, rows: [{ memberId: 'x' }] } as unknown as FrozenSeason));
    assert.equal(list.length, SEASON_ARCHIVE_RULES.maxSeasons);
    assert.equal(dropped, 1);
    assert.equal(list[0].no, 3);
    const pub = publicSeasons(list, new Set());
    assert.equal(pub[0].no, 10);
    assert.equal(pub[0].rows[0].memberId, '');
  });
});
