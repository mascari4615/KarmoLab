/**
 * TFT 데이터 층 시험 (키 없이 가짜 fetch 로)
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  rankScore, formatRankScore, kstDay, dayWindow, kstDayStartSec, placementStats,
  buildDailySnapshot, TftClient, TftError, RateLimiter, RIOT_DISCLAIMER_KO, RIOT_DISCLAIMER_EN,
  type FetchLike, type FetchResponseLike, type TftMatchDto, type TftLeagueEntryDto,
} from './index.ts';

const fx = <T>(name: string): T => JSON.parse(fs.readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8'));
const KEY = 'RGAPI-secret-key-do-not-leak';
const PUUID = 'puuid-kr-demo-0001';

const res = (status: number, body: unknown = {}, headers: Record<string, string> = {}): FetchResponseLike => ({
  status, ok: status >= 200 && status < 300,
  headers: { get: (n) => headers[n.toLowerCase()] ?? null },
  json: async () => body,
});

function harness(responses: FetchResponseLike[]) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const sleeps: number[] = [];
  let t = 0;
  const fetch: FetchLike = async (url, init) => { calls.push({ url, headers: init.headers }); return responses.shift() ?? res(500); };
  const client = new TftClient({ fetch, apiKey: KEY, now: () => t, sleep: async (ms) => { sleeps.push(ms); t += ms; } });
  return { client, calls, sleeps };
}

describe('랭크 점수', () => {
  it('끝점과 마스터 이상', () => {
    assert.equal(rankScore('IRON', 'IV', 0), 0);
    assert.equal(rankScore('DIAMOND', 'I', 0), 2700);
    assert.equal(rankScore('MASTER', 'I', 0), 2800);
    assert.equal(rankScore('CHALLENGER', 'I', 900), 3700);
  });
  it('Diamond I 99LP < Master 0LP, 미배치와 모르는 티어는 null', () => {
    assert.ok(rankScore('DIAMOND', 'I', 99)! < rankScore('MASTER', 'I', 0)!);
    assert.equal(rankScore(null, null, null), null);
    assert.equal(rankScore('BLUE', 'I', 0), null);
    assert.equal(rankScore('GOLD', 'V', 0), null);
  });
  it('티어 x 단계 x LP 전부 단조 증가', () => {
    const tiers = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND'];
    let prev = -1;
    for (const t of tiers) for (const d of ['IV', 'III', 'II', 'I']) for (const lp of [0, 1, 50, 99]) {
      const s = rankScore(t, d, lp)!;
      assert.ok(s > prev, `${t} ${d} ${lp}`);
      prev = s;
    }
  });
  it('표시 문자열', () => {
    assert.equal(formatRankScore(rankScore('GOLD', 'II', 47)), 'Gold II 47LP');
    assert.equal(formatRankScore(0), 'Iron IV 0LP');
    assert.equal(formatRankScore(2920), 'Master 120LP');
    assert.equal(formatRankScore(null), '배치 전');
  });
});

describe('KST 날짜와 순위 통계', () => {
  it('자정 앞뒤 1초가 다른 날', () => {
    assert.equal(kstDay(Date.parse('2026-12-18T14:59:59Z')), '2026-12-18');
    assert.equal(kstDay(Date.parse('2026-12-18T15:00:00Z')), '2026-12-19');
  });
  it('7일 창은 시작일 자정부터 다음날 자정 직전까지', () => {
    const w = dayWindow('2026-12-18', 7);
    assert.equal(w.startTime, kstDayStartSec('2026-12-12'));
    assert.equal(w.endTime - w.startTime, 7 * 86400);
    assert.equal(kstDay(w.endTime * 1000), '2026-12-19');
  });
  it('평균 순위와 상위 4 비율, 빈 입력', () => {
    assert.deepEqual(placementStats([1, 4, 5, 8]), { games: 4, avgPlacement: 4.5, top4Rate: 0.5 });
    assert.deepEqual(placementStats([]), { games: 0, avgPlacement: null, top4Rate: null });
    assert.equal(placementStats([0, 9, 3]).games, 1);
  });
});

describe('클라이언트', () => {
  it('성공 경로와 URL, 헤더', async () => {
    const { client, calls } = harness([
      res(200, fx('account.json')), res(200, fx('league-gold2.json')), res(200, ['KR_1', 'KR_2']), res(200, fx<TftMatchDto[]>('matches.json')[0]),
    ]);
    assert.equal(await client.getPuuid('카모', 'KR1'), PUUID);
    const lg = await client.getLeague(PUUID);
    assert.equal(lg?.tier, 'GOLD');
    assert.deepEqual(await client.listMatchIds(PUUID, { startTime: 10, endTime: 20, count: 5 }), ['KR_1', 'KR_2']);
    assert.equal((await client.getMatch('KR_1')).info.queue_id, 1100);
    assert.ok(calls[0].url.startsWith('https://asia.api.riotgames.com/riot/account/v1/accounts/by-riot-id/'));
    assert.ok(calls[0].url.endsWith(`/${encodeURIComponent('카모')}/KR1`));
    assert.ok(calls[1].url.startsWith('https://kr.api.riotgames.com/tft/league/v1/by-puuid/'));
    assert.ok(calls[2].url.includes('/ids?count=5&startTime=10&endTime=20'));
    assert.ok(calls[3].url.startsWith('https://asia.api.riotgames.com/tft/match/v1/matches/KR_1'));
    assert.ok(calls.every((c) => c.headers['X-Riot-Token'] === KEY));
  });
  it('미배치는 null', async () => {
    const { client } = harness([res(200, fx('league-unranked.json'))]);
    assert.equal(await client.getLeague(PUUID), null);
  });
  it('401 bad_key, 403 bad_key, 404 not_found, 500 upstream', async () => {
    const { client } = harness([res(401), res(403), res(404), res(503)]);
    await assert.rejects(client.getPuuid('a', 'b'), (e: TftError) => e.kind === 'bad_key' && e.status === 401 && e.message.includes('24시간'));
    await assert.rejects(client.getLeague('p'), (e: TftError) => e.kind === 'bad_key');
    await assert.rejects(client.getMatch('x'), (e: TftError) => e.kind === 'not_found');
    await assert.rejects(client.getMatch('x'), (e: TftError) => e.kind === 'upstream' && e.status === 503);
  });
  it('429 는 Retry-After 만큼 기다린 뒤 한 번 재시도, 또 429 면 rate_limited', async () => {
    const a = harness([res(429, {}, { 'retry-after': '3' }), res(200, fx('account.json'))]);
    assert.equal(await a.client.getPuuid('a', 'b'), PUUID);
    assert.deepEqual(a.sleeps, [3000]);
    assert.equal(a.calls.length, 2);
    const b = harness([res(429, {}, { 'retry-after': '1' }), res(429)]);
    await assert.rejects(b.client.getMatch('x'), (e: TftError) => e.kind === 'rate_limited');
    assert.equal(b.calls.length, 2);
  });
  it('네트워크 오류는 upstream', async () => {
    const client = new TftClient({ fetch: async () => { throw new Error(`boom ${KEY}`); }, apiKey: KEY });
    await assert.rejects(client.getMatch('x'), (e: TftError) => e.kind === 'upstream' && !e.message.includes(KEY));
  });
  it('키가 URL, 오류 메시지, 던진 객체, 클라이언트 직렬화에 없음', async () => {
    const { client, calls } = harness([res(401), res(404), res(429), res(429), res(500), res(200, fx('account.json'))]);
    const errs: unknown[] = [];
    for (const f of [() => client.getPuuid('a', 'b'), () => client.getLeague('p'), () => client.getMatch('x'), () => client.getMatch('y')]) {
      try { await f(); } catch (e) { errs.push(e); }
    }
    await client.getPuuid('a', 'b').catch((e) => errs.push(e));
    assert.equal(errs.length, 4);
    for (const e of errs as Error[]) {
      assert.ok(!e.message.includes(KEY) && !String(e.stack).includes(KEY) && !JSON.stringify(e).includes(KEY));
    }
    assert.ok(calls.every((c) => !c.url.includes(KEY) && !c.url.includes('RGAPI')));
    assert.ok(!JSON.stringify(client).includes(KEY));
  });
  it('한도기: 초당 20 을 넘으면 다음 창까지 기다림', async () => {
    let t = 0;
    const sleeps: number[] = [];
    const lim = new RateLimiter([{ max: 20, windowMs: 1000 }, { max: 100, windowMs: 120_000 }], () => t, async (ms) => { sleeps.push(ms); t += ms; });
    for (let i = 0; i < 20; i++) await lim.acquire();
    assert.equal(sleeps.length, 0);
    await lim.acquire();
    assert.deepEqual(sleeps, [1000]);
    for (let i = 0; i < 79; i++) await lim.acquire();
    await lim.acquire(); // 101 번째는 2분 창에 걸림
    assert.ok(sleeps.some((s) => s > 1000));
  });
});

describe('일일 스냅샷', () => {
  const matches = fx<TftMatchDto[]>('matches.json');
  it('골드 2 와 그날 매치 (자정 앞뒤 제외)', () => {
    const league = fx<TftLeagueEntryDto[]>('league-gold2.json');
    const s = buildDailySnapshot('2026-12-18', league, matches, PUUID);
    assert.deepEqual(s, {
      day: '2026-12-18', tier: 'GOLD', rank: 'II', lp: 47, wins: 31, losses: 190, rankScore: 1447,
      games: 4, avgPlacement: 3.75, top4Rate: 0.75,
      placements: [2, 4, 8, 1], lastGameAt: 1797605999000,
    });
  });
  it('판별 등수는 입력 순서와 상관없이 시간순, 마지막 판 시각은 가장 늦은 판', () => {
    const league = fx<TftLeagueEntryDto[]>('league-gold2.json');
    const s = buildDailySnapshot('2026-12-18', league, [...matches].reverse(), PUUID);
    assert.deepEqual(s.placements, [2, 4, 8, 1]);
    assert.equal(s.lastGameAt, 1797605999000);
  });
  it('판 하나인 날 (경계)', () => {
    const one = matches.filter((m) => m.info.game_datetime === 1797567600000);
    const s = buildDailySnapshot('2026-12-18', null, one, PUUID);
    assert.deepEqual(s.placements, [4]);
    assert.equal(s.lastGameAt, 1797567600000);
    assert.equal(s.games, 1);
  });
  it('범위 밖 등수는 판 수와 같이 거름', () => {
    const bad: TftMatchDto = { info: { game_datetime: 1797567600000, queue_id: 1100, tft_set_number: 1, participants: [{ puuid: PUUID, placement: 9, level: 8 }] } };
    const s = buildDailySnapshot('2026-12-18', null, [bad], PUUID);
    assert.deepEqual(s.placements, []);
    assert.equal(s.games, 0);
    assert.ok(!('lastGameAt' in s));
  });
  it('마스터 120LP', () => {
    const s = buildDailySnapshot('2026-12-18', fx('league-master.json'), matches, PUUID);
    assert.equal(s.rankScore, 2920);
  });
  it('미배치와 매치 없는 날', () => {
    const s = buildDailySnapshot('2026-12-01', fx('league-unranked.json'), matches, PUUID);
    assert.deepEqual(s, { day: '2026-12-01', tier: null, rank: null, lp: null, wins: null, losses: null, rankScore: null, games: 0, avgPlacement: null, top4Rate: null, placements: [] });
  });
});

describe('고지 문구', () => {
  it('한국어와 영어 둘 다 있음', () => {
    assert.ok(RIOT_DISCLAIMER_KO.includes('Riot Games') && RIOT_DISCLAIMER_EN.startsWith("KarmoGG isn't endorsed by Riot Games"));
  });
});
