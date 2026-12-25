/**
 * 멤버 꾸미기, 두 배 도전 (routes/member-prefs.ts), 시즌 보관함 (routes/seasons.ts) 경로 시험. 넥슨은 가짜, 기록은 시험이 직접 심음
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../app.ts';
import { MapleRoomStore } from '../store.ts';
import { NexonMapleClient, type Fetcher } from '../collect/nexon.ts';
import { grow } from '../derive/contest-test-helpers.ts';
import { PREFS_MAX_BYTES } from './member-prefs.ts';
import { listen } from '../test-listen.ts';

/** KST 2026-12-17 (목) 12:00 */
const THU = Date.parse('2026-12-17T03:00:00Z');
/** KST 2026-12-19 (토) 12:00 */
const SAT = Date.parse('2026-12-19T03:00:00Z');
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const B = 1_000_000_000n;

const fakeNexon: Fetcher = async (url) => {
  const u = new URL(url);
  const ok = (body: unknown) => ({ status: 200, json: async () => body });
  const name = u.searchParams.get('character_name');
  if (u.pathname.endsWith('/id')) return ok({ ocid: `ocid-${name}-0000000000` });
  const ocid = u.searchParams.get('ocid') ?? '';
  if (u.pathname.endsWith('/character/basic'))
    return ok({ character_name: ocid.split('-')[1], character_class: '메카닉', world_name: '챌린저스', character_guild_name: '', character_level: 250, character_exp_rate: '10.5', character_date_create: '2020-01-01T00:00+09:00' });
  if (u.pathname.endsWith('/character/stat')) return ok({ final_stat: [] });
  return ok({ union_level: null });
};

let server: Server;
let base: string;
let store: MapleRoomStore;
let clock = THU;
let ip = 0;

beforeEach(async () => {
  clock = THU;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-prefs-'));
  store = new MapleRoomStore(new NexonMapleClient('k', fakeNexon, 0), path.join(dir, 'state.json'), () => clock, { createsPerDay: 1000 });
  server = http.createServer(createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), { trustProxy: true, accessLog: null, now: () => clock }));
  base = await listen(server);
});

afterEach(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

const post = (p: string, body: unknown, key = '', type = 'application/json') =>
  fetch(base + p, { method: 'POST', headers: { 'Content-Type': type, ...(key ? { 'X-Edit-Key': key } : {}) }, body: JSON.stringify(body) });
const getJson = async (p: string, key = '') => (await fetch(base + p, { headers: key ? { 'X-Edit-Key': key } : {} })).json() as Promise<any>;

/** 넷 방. 기록은 11-25 부터 12-17 까지 (평소 1억, 12-10 주부터 사람마다 1~4배) 으로 바꿔 심음. 시즌 시작 11-26 */
async function room(): Promise<{ code: string; key: string; ids: string[] }> {
  const res = await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `10.2.0.${++ip}` }, body: '{}' });
  const r = (await res.json()) as { code: string; editKey: string };
  const names = ['가나', '다라', '마바', '사아'];
  for (const n of names) {
    assert.equal((await post(`/api/rooms/${r.code}/members`, { nickname: n }, r.editKey)).status, 200);
    await store.idle(r.code);
  }
  const stored = store.getRoom(r.code)!;
  stored.members.forEach((m, i) => {
    m.series = grow(m.name, '2026-11-25', 250 - i * 3, 10, [...Array(14).fill(B), ...Array(8).fill(BigInt(i + 1) * B)]).series;
    m.liveAt = clock;
  });
  stored.refreshedAt = clock;
  store.setSeason(r.code, '2026-11-26', null);
  const view = await getJson(`/api/rooms/${r.code}`, r.editKey);
  return { code: r.code, key: r.editKey, ids: view.members.map((m: { id: string }) => m.id) };
}

describe('멤버 꾸미기 쓰기 권한과 검증', () => {
  it('보기 링크 (키 없음), 틀린 키는 403. JSON 아니면 415. 모의 방 쓰기 403', async () => {
    const r = await room();
    assert.equal((await post(`/api/rooms/${r.code}/prefs/member`, { member: r.ids[0], spectator: true })).status, 403);
    assert.equal((await post(`/api/rooms/${r.code}/prefs/member`, { member: r.ids[0], spectator: true }, 'f'.repeat(32))).status, 403);
    assert.equal((await post(`/api/rooms/${r.code}/prefs/challenge`, { member: r.ids[0], on: true })).status, 403);
    assert.equal((await post(`/api/rooms/${r.code}/seasons/end`, {})).status, 403);
    assert.equal((await post(`/api/rooms/${r.code}/prefs/member`, { member: r.ids[0], spectator: true }, r.key, 'text/plain')).status, 415);
    assert.equal((await post('/api/demo/prefs', {})).status, 403);
    assert.equal((await post('/api/demo/seasons', {})).status, 403);
    const view = await getJson(`/api/rooms/${r.code}/prefs`);
    assert.equal(view.canEdit, false);
    assert.equal(view.members.length, 4);
    assert.ok(!JSON.stringify(view).includes('ocid'));
  });

  it('전시대: 형식 밖 400, 받지 않은 칭호 409, 받은 것만 저장', async () => {
    const r = await room();
    const view = await getJson(`/api/rooms/${r.code}/prefs`, r.key);
    const m = view.members[0];
    assert.ok(m.options.length > 0, '연속 성장 같은 후보가 있어야');
    assert.equal((await post(`/api/rooms/${r.code}/prefs/member`, { member: m.id, showcase: ['a', 'b', 'c', 'd'] }, r.key)).status, 400);
    assert.equal((await post(`/api/rooms/${r.code}/prefs/member`, { member: m.id, showcase: ['t:topPower'] }, r.key)).status, 409);
    const res = await post(`/api/rooms/${r.code}/prefs/member`, { member: m.id, showcase: [m.options[0].key] }, r.key);
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.changed, true);
    assert.deepEqual(body.members[0].showcase.map((s: { key: string }) => s.key), [m.options[0].key]);
    assert.equal((await post(`/api/rooms/${r.code}/prefs/member`, { member: 'nobody', spectator: true }, r.key)).status, 404);
    assert.equal((await post(`/api/rooms/${r.code}/prefs/member`, { member: m.id, pose: { a: 'A99', e: '' } }, r.key)).status, 400);
    assert.equal((await post(`/api/rooms/${r.code}/prefs/member`, { member: m.id }, r.key)).status, 400);
  });

  it('실제로 바뀔 때만 방 활동과 rev. 같은 값은 changed false', async () => {
    const r = await room();
    const before = store.getRoom(r.code)!;
    const rev0 = before.settings?.rev ?? 0;
    clock += 1000;
    const a = (await (await post(`/api/rooms/${r.code}/prefs/member`, { member: r.ids[1], pose: { a: 'A05', e: 'E13' } }, r.key)).json()) as any;
    assert.equal(a.changed, true);
    const edited = store.getRoom(r.code)!.editedAt;
    assert.equal(edited, clock);
    assert.equal(store.getRoom(r.code)!.settings!.rev, rev0 + 1);
    clock += 1000;
    const b = (await (await post(`/api/rooms/${r.code}/prefs/member`, { member: r.ids[1], pose: { a: 'A05', e: 'E13' } }, r.key)).json()) as any;
    assert.equal(b.changed, false);
    assert.equal(store.getRoom(r.code)!.editedAt, edited);
    assert.equal(store.getRoom(r.code)!.settings!.rev, rev0 + 1);
    // 되돌리면 설정에서 지워짐
    await post(`/api/rooms/${r.code}/prefs/member`, { member: r.ids[1], pose: null }, r.key);
    assert.equal(store.getRoom(r.code)!.settings!.prefs, undefined);
  });

  it('저장 크기 상한을 넘으면 413 이고 저장은 그대로', async () => {
    const r = await room();
    const big = Array.from({ length: 400 }, (_, i) => ({ member: r.ids[0], week: '2026-12-17', at: i, pad: 'x'.repeat(40) }));
    store.getRoom(r.code)!.settings = { challenges: big as never };
    assert.ok(JSON.stringify(big).length > PREFS_MAX_BYTES);
    const res = await post(`/api/rooms/${r.code}/prefs/member`, { member: r.ids[0], spectator: true }, r.key);
    assert.equal(res.status, 413);
    assert.equal(store.getRoom(r.code)!.settings!.prefs, undefined);
  });
});

describe('구경만 B15 은 경쟁 판에서 빠짐', () => {
  it('결투 짝, 리그 인원에서 빠지고 소식과 방 기록에는 남음', async () => {
    const r = await room();
    const c0 = await getJson(`/api/rooms/${r.code}/contests`);
    const inDuel = (c: any, id: string) => c.duel.pairs.some((p: { a: string; b: string }) => p.a === id || p.b === id) || (c.duel.bye ?? []).includes?.(id);
    assert.ok(inDuel(c0, r.ids[0]));
    assert.equal((await post(`/api/rooms/${r.code}/prefs/member`, { member: r.ids[0], spectator: true }, r.key)).status, 200);
    const c1 = await getJson(`/api/rooms/${r.code}/contests`);
    assert.ok(!JSON.stringify(c1.duel).includes(r.ids[0]), '결투에 없음');
    assert.ok(!JSON.stringify(c1.tournament).includes(r.ids[0]), '토너먼트에 없음');
    assert.ok(!JSON.stringify(c1.league).includes(r.ids[0]), '리그에 없음');
    const d = await getJson(`/api/rooms/${r.code}/derived`);
    assert.ok(d.exp[r.ids[0]], '기록 (총 경험치) 은 남음');
    const p = await getJson(`/api/rooms/${r.code}/prefs`);
    assert.equal(p.members.find((m: { id: string }) => m.id === r.ids[0]).spectator, true);
    // 다른 게임의 첫 화면은 방 응답의 이 표시로 맨 아래에 둠
    assert.deepEqual((await getJson(`/api/rooms/${r.code}`)).members.map((m: { watch?: boolean }) => m.watch), [true, undefined, undefined, undefined]);
  });
});

describe('구경만 B15: 결산, 시즌 보관함, MVP 맞히기도 메달판과 같은 판 (7차 점검 상1)', () => {
  const medalsOf = (rows: any[]) => Object.fromEntries(rows.map((m) => [m.memberId, [m.gold ?? m.medals.gold, m.silver ?? m.medals.silver, m.bronze ?? m.medals.bronze]]));

  it('실제 방: 가장 많이 오르는 멤버를 구경만으로 두면 결산 메달 = 메달판, MVP, 투표 1등, 보관 메달에 없음', async () => {
    const r = await room();
    const star = r.ids[3]; // 12-10 주부터 4배
    assert.equal((await post(`/api/rooms/${r.code}/prefs/member`, { member: star, spectator: true }, r.key)).status, 200);
    const d = await getJson(`/api/rooms/${r.code}/derived`);
    const board = medalsOf(d.medals.counts);
    assert.equal(board[star], undefined, '메달판에 없음');
    const season = await getJson(`/api/rooms/${r.code}/recap?kind=season`);
    const recapMedals = medalsOf(season.members);
    for (const id of r.ids.filter((x) => x !== star)) assert.deepEqual(recapMedals[id], board[id], id);
    assert.deepEqual(recapMedals[star], [0, 0, 0]);
    for (const kind of ['season', 'week', 'lastWeek']) {
      const rc = await getJson(`/api/rooms/${r.code}/recap?kind=${kind}`);
      const sm = rc.members.find((m: any) => m.memberId === star);
      assert.ok(sm, `${kind}: 구경만도 결산 줄은 남음`);
      for (const t of ['MVP', '메달 수집가', '잠수왕']) assert.ok(!sm.titles.includes(t), `${kind} ${t}`);
      assert.ok(rc.members.some((m: any) => m.titles.includes('MVP')), `${kind}: MVP 는 다음 멤버에게`);
    }
    const v = await getJson(`/api/rooms/${r.code}/votes`);
    assert.ok(!v.members.some((m: any) => m.id === star), '투표 후보에 없음');
    assert.ok(v.current.leader.length && v.current.leader.every((m: any) => m.memberId !== star), '지금까지 1등도 다음 멤버');
    const token = 'a'.repeat(32);
    const vote = (pick: string) => fetch(base + `/api/rooms/${r.code}/votes`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Voter-Token': token, 'CF-Connecting-IP': `10.3.0.${++ip}` }, body: JSON.stringify({ name: '투표자', pick }) });
    assert.equal((await vote(star)).status, 409, '구경만은 고를 수 없음');
    assert.equal((await vote(r.ids[0])).status, 200);
    const end = (await (await post(`/api/rooms/${r.code}/seasons/end`, { end: '2026-12-16' }, r.key)).json()) as any;
    const frozen = end.seasons.at(-1).rows;
    const fs0 = frozen.find((x: any) => x.memberId === star);
    assert.equal(fs0.rank, null);
    assert.deepEqual(fs0.medals, { gold: 0, silver: 0, bronze: 0 });
    assert.ok(!fs0.titles.some((t: string) => ['MVP', '메달 수집가', '잠수왕'].includes(t)));
  });

  it('끝낸 시즌은 기간 화면과 상세에서 그 기간으로 열리고, 대표 포즈는 방과 기간 응답에 실림', async () => {
    const r = await room();
    assert.equal((await post(`/api/rooms/${r.code}/seasons/end`, { end: '2026-12-14' }, r.key)).status, 200);
    assert.equal((await post(`/api/rooms/${r.code}/prefs/member`, { member: r.ids[0], pose: { a: 'A05', e: 'E09' } }, r.key)).status, 200);
    const old = await getJson(`/api/rooms/${r.code}/crew?g=maple&p=s1`), now = await getJson(`/api/rooms/${r.code}/crew?g=maple&p=s`);
    assert.deepEqual([old.from, old.to, old.when.no, old.when.past], ['2026-11-26', '2026-12-14', 1, [1]]);
    assert.equal(old.last.rows.length, 4);
    assert.deepEqual([now.from, now.to, now.when.no, now.last], ['2026-12-15', '2026-12-17', undefined, undefined]);
    assert.deepEqual(old.members[r.ids[0]].pose, { a: 'A05', e: 'E09' });
    const deep = await getJson(`/api/rooms/${r.code}/crew/deep?g=maple&id=${r.ids[0]}&t=s1`);
    assert.equal(deep.ask.t, 's1');
    assert.deepEqual([deep.days[0].d, deep.days.at(-1).d], ['2026-11-26', '2026-12-14']);
    const view = await getJson(`/api/rooms/${r.code}?game=maple`);
    assert.deepEqual(view.members.map((m: any) => Boolean(m.pose)), [true, false, false, false]);
    // 시즌을 어제로 끝낸 날: 이번 시즌이 아직 없으면 마지막 시즌을 보임
    const b = await room();
    assert.equal((await post(`/api/rooms/${b.code}/seasons/end`, { end: '2026-12-16' }, b.key)).status, 200);
    const same = await getJson(`/api/rooms/${b.code}/crew?g=maple&p=s`), week = await getJson(`/api/rooms/${b.code}/crew?g=maple&p=week`);
    assert.deepEqual([same.when.no, same.when.rest, week.when.seasons], [1, true, true]);
    // 정해 둔 끝날이 지난 시즌은 끝날까지만
    const c = await room();
    assert.equal((await post(`/api/rooms/${c.code}/settings/season`, { start: '2026-11-26', end: '2026-12-10' }, c.key)).status, 200);
    assert.equal((await getJson(`/api/rooms/${c.code}/crew?g=maple&p=s`)).to, '2026-12-10');
    // 없는 시즌 번호는 오류 없이 다른 기간으로
    assert.equal((await getJson(`/api/rooms/${r.code}/crew?g=maple&p=s9`)).when.no, undefined);
  });

  it('모의 방 (#demo): 메달판과 시즌 결산 메달이 모든 멤버에서 같고, 구경꾼은 MVP 맞히기 1등이 아님', async () => {
    const d = await getJson('/api/demo/derived');
    const board = medalsOf(d.medals.counts);
    const season = await getJson('/api/demo/recap?kind=season');
    const recapMedals = medalsOf(season.members);
    assert.ok(season.members.length >= 7);
    for (const m of season.members) assert.deepEqual(recapMedals[m.memberId], board[m.memberId] ?? [0, 0, 0], m.name);
    const watcher = 'demo00000007';
    assert.equal(board[watcher], undefined);
    for (const kind of ['season', 'week', 'lastWeek']) {
      const rc = await getJson(`/api/demo/recap?kind=${kind}`);
      assert.ok(!rc.members.find((m: any) => m.memberId === watcher).titles.includes('MVP'), kind);
    }
    const v = await getJson('/api/demo/votes');
    assert.ok(!v.members.some((m: any) => m.id === watcher));
    assert.ok(!v.current.leader.some((m: any) => m.memberId === watcher));
    assert.ok(!v.current.text.includes('구경꾼'));
    const s = await getJson('/api/demo/seasons');
    const w = s.seasons[0].rows.find((x: any) => x.name === '구경꾼');
    assert.ok(w, '모의 지난 시즌에 구경꾼 줄');
    assert.equal(w.rank, null);
    assert.deepEqual(w.medals, { gold: 0, silver: 0, bronze: 0 });
    assert.ok(!w.titles.includes('잠수왕') && !w.titles.includes('MVP'));
  });
});

describe('두 배 도전 B26', () => {
  it('목, 금만 선언과 취소. 토요일은 409. 같은 선언은 changed false', async () => {
    const r = await room();
    const on = (await (await post(`/api/rooms/${r.code}/prefs/challenge`, { member: r.ids[2], on: true }, r.key)).json()) as any;
    assert.equal(on.changed, true);
    assert.equal(on.challenge.rows.length, 1);
    assert.equal(on.challenge.rows[0].memberId, r.ids[2]);
    const again = (await (await post(`/api/rooms/${r.code}/prefs/challenge`, { member: r.ids[2], on: true }, r.key)).json()) as any;
    assert.equal(again.changed, false);
    clock = SAT;
    assert.equal((await post(`/api/rooms/${r.code}/prefs/challenge`, { member: r.ids[2], on: false }, r.key)).status, 409);
    assert.equal((await post(`/api/rooms/${r.code}/prefs/challenge`, { member: r.ids[3], on: true }, r.key)).status, 409);
    assert.equal((await post(`/api/rooms/${r.code}/prefs/challenge`, { member: r.ids[2], on: 'yes' }, r.key)).status, 400);
  });
  it('지난 주 선언은 기록으로 판정, 성공은 소식 한 줄과 전시 후보 「두 배 달성」', async () => {
    const r = await room();
    // 12-10 주: 사아 (평소의 4배) 는 성공, 가나 (평소 그대로) 는 실패
    store.getRoom(r.code)!.settings = { challenges: [{ member: r.ids[3], week: '2026-12-10', at: 1 }, { member: r.ids[0], week: '2026-12-10', at: 1 }] };
    const p = await getJson(`/api/rooms/${r.code}/prefs`);
    const states = Object.fromEntries(p.challenge.past.map((x: { memberId: string; state: string }) => [x.memberId, x.state]));
    assert.equal(states[r.ids[3]], 'success');
    assert.equal(states[r.ids[0]], 'fail');
    assert.ok(p.members[3].options.some((o: { key: string }) => o.key === 'x2'));
    const d = await getJson(`/api/rooms/${r.code}/derived`);
    const lines = JSON.stringify(d.news);
    assert.ok(lines.includes('두 배 도전 성공'));
    assert.ok(lines.includes('두 배 도전 아쉽게 실패'));
  });
});

describe('시즌 보관함 B28', () => {
  it('7일 안 된 시즌은 400, 끝내면 얼려 보관하고 새 시즌 시작일은 다음 날', async () => {
    const r = await room();
    assert.equal((await post(`/api/rooms/${r.code}/settings/season`, { start: '2026-11-26', end: null }, r.key)).status, 200);
    assert.equal((await post(`/api/rooms/${r.code}/seasons/end`, { end: '2026-11-30' }, r.key)).status, 400);
    assert.equal((await post(`/api/rooms/${r.code}/seasons/end`, { end: '2026-12-20' }, r.key)).status, 409);
    assert.equal((await post(`/api/rooms/${r.code}/seasons/end`, { end: '2026-13-01' }, r.key)).status, 400);
    const res = await post(`/api/rooms/${r.code}/seasons/end`, { end: '2026-12-09' }, r.key);
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.seasons.length, 1);
    assert.equal(body.current.start, '2026-12-10');
    assert.equal(body.seasons[0].end, '2026-12-09');
    assert.equal(body.seasons[0].rows.length, 4);
    const settings = await getJson(`/api/rooms/${r.code}/settings`);
    assert.equal(settings.seasonStart, '2026-12-10');
  });

  it('얼린 시즌은 이후 기록 변화 (과거 고침, 새 점, 숨김) 에 안 흔들림', async () => {
    const r = await room();
    await post(`/api/rooms/${r.code}/settings/season`, { start: '2026-11-26', end: null }, r.key);
    await post(`/api/rooms/${r.code}/seasons/end`, { end: '2026-12-09' }, r.key);
    const before = JSON.stringify((await getJson(`/api/rooms/${r.code}/seasons`, r.key)).seasons);
    const stored = store.getRoom(r.code)!;
    // 꼴찌를 시즌 안 날짜에서 크게 올리고, 새 점을 더하고, 한 명을 숨김
    stored.members[3].series = grow('사아', '2026-11-25', 280, 10, Array(22).fill(50n * B)).series;
    stored.members[0].series.push({ d: '2026-12-17', lv: 260, rate: 1, power: null, union: null });
    stored.members[1].hidden = true;
    stored.refreshedAt = clock + 1;
    const after = JSON.stringify((await getJson(`/api/rooms/${r.code}/seasons`, r.key)).seasons);
    assert.equal(after, before);
    // 보기 링크에는 숨긴 멤버의 공개 id 를 안 냄 (얼린 이름은 그대로)
    const pub = await getJson(`/api/rooms/${r.code}/seasons`);
    const row = pub.seasons[0].rows.find((x: { name: string }) => x.name === stored.members[1].name);
    assert.equal(row.memberId, '');
  });

  it('모의 방 보관함은 읽기만', async () => {
    const d = await getJson('/api/demo/seasons');
    assert.equal(d.demo, true);
    assert.equal(d.seasons.length, 1);
    assert.deepEqual(d.seasons[0].rows.map((x: { rank: number }) => x.rank), [1, 2, 3, 4, 5, null]); // 구경만 멤버 (구경꾼) 는 번호 없이 맨 뒤
    const e = await getJson('/api/demo/seasons?v=day1');
    assert.equal(e.seasons.length, 0);
    assert.equal(e.ghost, null, '첫날 변형은 지난 시즌이 없어 고스트 없음');
  });

  it('지난 시즌의 나 (고스트): 얼릴 때 누적선을 같이, 지금 시즌 선은 같은 간격', async () => {
    const r = await room();
    await post(`/api/rooms/${r.code}/settings/season`, { start: '2026-11-26', end: null }, r.key);
    await post(`/api/rooms/${r.code}/seasons/end`, { end: '2026-12-09' }, r.key);
    const saved = store.getRoom(r.code)!.seasons![0];
    assert.equal(saved.ghost!.days, 14);
    assert.equal(saved.ghost!.step, 1);
    assert.equal(saved.ghost!.lines.length, 4);
    assert.ok(saved.ghost!.lines.every((l) => l.values.length === 14 && l.values[0] === 0));
    const d = await getJson(`/api/rooms/${r.code}/seasons`, r.key);
    assert.equal(d.ghost.no, 1);
    assert.equal(d.ghost.last.lines.length, 4);
    assert.equal(d.ghost.now.start, '2026-12-10');
    assert.ok(d.ghost.now.lines.length > 0);
    assert.ok(d.ghost.now.lines.every((l: { values: unknown[] }) => l.values.length === d.ghost.now.days));
    assert.equal(d.seasons[0].ghost, undefined, '목록에는 선을 안 실음');
  });

  it('고스트: 숨긴 멤버 선은 보기 링크에서 빠지고, 고스트 전에 얼린 보관본은 지금 기록으로 다시 그림', async () => {
    const r = await room();
    await post(`/api/rooms/${r.code}/settings/season`, { start: '2026-11-26', end: null }, r.key);
    await post(`/api/rooms/${r.code}/seasons/end`, { end: '2026-12-09' }, r.key);
    const stored = store.getRoom(r.code)!;
    const hiddenId = (await getJson(`/api/rooms/${r.code}/seasons`, r.key)).ghost.last.lines[1].memberId;
    stored.members[1].hidden = true;
    const pub = await getJson(`/api/rooms/${r.code}/seasons`);
    assert.ok(!pub.ghost.last.lines.some((l: { memberId: string }) => l.memberId === hiddenId));
    assert.ok(!pub.ghost.now.lines.some((l: { memberId: string }) => l.memberId === hiddenId));
    assert.equal((await getJson(`/api/rooms/${r.code}/seasons`, r.key)).ghost.last.lines.length, 4, '편집 링크는 얼린 선 그대로');
    delete stored.seasons![0].ghost;
    const again = await getJson(`/api/rooms/${r.code}/seasons`, r.key);
    assert.equal(again.ghost.last.days, 14);
    assert.equal(again.ghost.last.lines.length, 3, '다시 그릴 때는 지금 보이는 멤버만');
  });

  it('모의 방 고스트: 앞 4주가 지난 시즌, 나머지가 지금 시즌', async () => {
    const d = await getJson('/api/demo/seasons');
    assert.equal(d.ghost.last.days, 28);
    assert.equal(d.ghost.now.start, '2026-11-16');
    assert.equal(d.ghost.now.days, 32);
    assert.ok(d.ghost.last.lines.length >= 5);
    assert.ok(d.ghost.now.lines.some((l: { memberId: string }) => l.memberId === 'demo00000001'));
  });
});
