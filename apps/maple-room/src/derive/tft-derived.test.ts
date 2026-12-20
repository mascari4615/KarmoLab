/**
 * TFT 방 파생 통합 시험: 진짜 어댑터 + 가짜 원본 + 저장소 + 파생 라우트 (손으로 만든 가짜 어댑터 없음).
 * - 저장소가 저장하는 점 모양 ({lv: 점수, rate: null, power: null, union: null, rankScore, tier, ...}) 그대로 이틀치를 기록
 * - 사고 재현: 어댑터 점은 rate 가 null 이라 트랙 정리가 전부 구멍으로 버려서 exp 가 비었음
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../app.ts';
import { NexonMapleClient } from '../collect/nexon.ts';
import { RiotMeter } from '../games/riot-meter.ts';
import { createFakeTftSource } from '../games/tft-fake-source.ts';
import { createTftAdapter, tftTierLabel, type TftPoint } from '../games/tft.ts';
import { buildRoom, buildTrack } from './exp.ts';
import { todayTitles } from './titles.ts';
import { buildProfile } from './profile.ts';
import { APEX_BASE, TIERS } from '../games/tft/rank-score.ts';
import { MapleRoomStore } from '../store.ts';
import { listen } from '../test-listen.ts';

delete process.env.RIOT_API_KEY;
process.env.TFT_FIXTURES = '1';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const publicDir = path.join(appRoot, 'public');
const demoPath = path.join(appRoot, 'fixtures', 'demo-room.json');
const TODAY = '2026-12-20';
const YESTERDAY = '2026-12-19';
const NOW = Date.parse(`${TODAY}T03:00:00Z`);
const DIV = ['IV', 'III', 'II', 'I'];

/** 점수 -> 저장소가 저장하는 TFT 점 (adapter.snapshot 과 같은 칸). null = 배치 전 */
function point(d: string, score: number | null): TftPoint {
  let tier: string | null = null;
  let rank: string | null = null;
  let lp: number | null = null;
  if (score != null) {
    if (score >= APEX_BASE) [tier, rank, lp] = ['MASTER', 'I', score - APEX_BASE];
    else [tier, rank, lp] = [TIERS[Math.floor(score / 400)], DIV[Math.floor((score % 400) / 100)], score % 100];
  }
  return { d, lv: score ?? 0, rate: null, power: null, union: null, rankScore: score, tier, rank, lp, wins: 10, losses: 10, games: 0, avgPlacement: null, top4Rate: null, tierLabel: tftTierLabel({ rankScore: score, tier, rank }) };
}

// 어제 -> 오늘: 하락 (-8LP), 상승 (+12LP), 단계 변경 (Gold I 90LP -> Platinum IV 4LP = +14), 어제 배치 전 -> 오늘 첫 점수 (증가 없음), 계속 배치 전
const PLAN: Array<[string, number | null, number | null]> = [
  ['Dropper', 1608, 1600],
  ['Climber', 1350, 1362],
  ['Promoted', 1590, 1604],
  ['Rookie', null, 900],
  ['FakeUnranked', null, null],
];

async function build(): Promise<{ base: string; code: string; close: () => Promise<void> }> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-tft-derived-'));
  const statePath = path.join(dir, 'state.json');
  const nexon = new NexonMapleClient('k', async () => ({ status: 404, json: async () => ({}) }), 0);
  const tft = { source: createFakeTftSource({ now: () => NOW }), meter: new RiotMeter(1000), hasKey: true, now: () => NOW, fake: true };
  const first = new MapleRoomStore(nexon, statePath, () => NOW, { createsPerDay: 1000, tft });
  const created = first.createRoom('t', '', 'tft');
  assert.ok(typeof created === 'object');
  const code = created.room.code;
  for (const [name] of PLAN) assert.equal((await first.addMember(code, `${name}#KR1`)).ok, true);
  first.persist();
  // 저장 파일에 이틀치를 직접 기록 (저장소가 저장하는 모양 그대로)
  const state = JSON.parse(fs.readFileSync(statePath, 'utf-8'));
  for (const m of state.rooms[code].members) {
    const [, from, to] = PLAN.find(([n]) => n === m.name)!;
    m.series = [point(YESTERDAY, from), point(TODAY, to)];
    // 어댑터 meta.created 는 추가한 날. 어제부터 있던 멤버로 맞춤
    m.created = YESTERDAY;
  }
  fs.writeFileSync(statePath, JSON.stringify(state));
  const store = new MapleRoomStore(nexon, statePath, () => NOW, { createsPerDay: 1000, tft });
  const server = http.createServer(createHandler(store, publicDir, demoPath, { accessLog: null }));
  const base = await listen(server);
  return { base, code, close: () => new Promise<void>((r) => server.close(() => r())) };
}

test('TFT 방 derived: 멤버마다 exp 항목, 점수 순위, 부호 있는 증가, 서버 글자, 배치 전은 꼴찌', async () => {
  const { base, code, close } = await build();
  try {
    const room = (await (await fetch(`${base}/api/rooms/${code}`)).json()) as { members: Array<{ id: string; name: string }> };
    const idOf = (name: string) => room.members.find((m) => m.name === name)!.id;
    const raw = await (await fetch(`${base}/api/rooms/${code}/derived`)).text();
    const d = JSON.parse(raw) as { exp: Record<string, { totalExp: string; todayGain: string | null; label?: string; todayGainLabel?: string | null; rank: number | null }> };
    assert.equal(Object.keys(d.exp).length, 5, '멤버마다 exp 항목');
    const e = (n: string) => d.exp[idOf(n)];
    // 순위: 점수 내림차순, 배치 전 꼴찌
    assert.deepEqual(['Promoted', 'Dropper', 'Climber', 'Rookie', 'FakeUnranked'].map((n) => e(n).rank), [1, 2, 3, 4, 5]);
    // 총 점수
    assert.equal(e('Promoted').totalExp, '1604');
    assert.equal(e('Dropper').totalExp, '1600');
    assert.equal(e('Climber').totalExp, '1362');
    // 오늘 증가: 부호 있음
    assert.equal(e('Dropper').todayGain, '-8');
    assert.equal(e('Climber').todayGain, '12');
    assert.equal(e('Promoted').todayGain, '14');
    assert.equal(e('Rookie').todayGain, null, '배치 전 -> 첫 점수는 증가가 아님');
    assert.equal(e('FakeUnranked').todayGain, null);
    // 서버 글자: 어댑터 단계 글자
    assert.equal(e('Dropper').label, 'Platinum IV 0LP');
    assert.equal(e('Climber').label, 'Gold III 62LP');
    assert.equal(e('Promoted').label, 'Platinum IV 4LP');
    assert.equal(e('Rookie').label, 'Silver III 0LP');
    assert.equal(e('FakeUnranked').label, '배치 전');
    assert.equal(e('Dropper').todayGainLabel, '-8LP');
    assert.equal(e('Climber').todayGainLabel, '+12LP');
    assert.equal(e('Promoted').todayGainLabel, '+14LP');
    assert.equal(e('FakeUnranked').todayGainLabel, null);
    // 같은 방의 두 번째 읽기는 같은 JSON
    assert.equal(await (await fetch(`${base}/api/rooms/${code}/derived`)).text(), raw);
  } finally {
    await close();
  }
});

test('TFT 방 derived: 소식과 칭호 글자에 LP 단위가 붙고 레벨 말 (새 캐릭터 출발 Lv.) 이 없음', async () => {
  const { base, code, close } = await build();
  try {
    const d = (await (await fetch(`${base}/api/rooms/${code}/derived`)).json()) as {
      titles: { awards: Array<{ key: string; value: string; text: string }> };
      news: Array<{ items: Array<{ text: string; kind: string }> }>;
    };
    const mvp = d.titles.awards.find((a) => a.key === 'mvp')!;
    assert.match(mvp.value, /^\+\d+LP$/);
    assert.match(mvp.text, /\+\d+LP$/);
    const chaser = d.titles.awards.find((a) => a.key === 'chaser');
    if (chaser) assert.match(chaser.value, /^\d+LP 좁힘$/);
    const texts = d.news.flatMap((g) => g.items.map((i) => i.text));
    assert.ok(texts.some((x) => /MVP/.test(x) && /LP/.test(x)), '소식에 MVP LP 줄');
    for (const x of texts) assert.doesNotMatch(x, /새 캐릭터|Lv\./, x);
    for (const x of texts.filter((x) => /좁힘/.test(x))) assert.match(x, /\d+LP 좁힘/, x);
  } finally {
    await close();
  }
});

test('트랙: 마스터 이상은 저장된 티어로 (점수만으로는 그랜드마스터와 챌린저가 모두 Master 가 됨)', () => {
  const adapter = createTftAdapter({ source: createFakeTftSource({ now: () => NOW }), meter: new RiotMeter(1000), hasKey: true, now: () => NOW });
  const profile = buildProfile('tft', adapter);
  for (const [tier, label] of [['MASTER', 'Master 135LP'], ['GRANDMASTER', 'Grandmaster 135LP'], ['CHALLENGER', 'Challenger 135LP']]) {
    const series = [point(YESTERDAY, 2900), { ...point(TODAY, 2935), tier }];
    const track = buildTrack({ id: 'a', name: 'a', series }, { profile, today: TODAY });
    assert.equal(profile.formatProgress(track.days.at(-1)!), label);
  }
});

test('칭호: 레벨이 없는 게임의 첫날은 「방 최고 티어」 와 티어 글자, 배치 전만 있으면 없음', () => {
  const profile = buildProfile('tft', createTftAdapter({ source: createFakeTftSource({ now: () => NOW }), meter: new RiotMeter(1000), hasKey: true, now: () => NOW }));
  const first = (scores: Array<[string, number | null]>) => todayTitles(buildRoom({ name: '방', members: scores.map(([name, s]) => ({ id: name, name, series: [point(TODAY, s)] })) } as never, { profile, today: TODAY })).awards.filter((a) => a.key === 'topLevel').map((a) => [a.name, a.label, a.value]);
  assert.deepEqual(first([['가', 1200], ['나', 900], ['다', null]]), [['가', '방 최고 티어', 'Gold IV 0LP']]);
  assert.deepEqual(first([['다', null]]), []);
});
