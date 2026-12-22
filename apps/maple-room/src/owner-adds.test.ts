/**
 * 라이엇 ID 추가는 소유자만 (사용자 2026-12-20 "본인만 추가하게 막기"). 서버가 거절하는지, 다른 길이 없는지, 나머지는 그대로인지
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';
import { createHandler } from './app.ts';
import { NexonMapleClient } from './collect/nexon.ts';
import { createFakeTftSource } from './games/tft-fake-source.ts';
import { RiotMeter } from './games/riot-meter.ts';
import type { TftSource } from './games/tft-source.ts';
import { MapleRoomStore } from './store.ts';
import { listen } from './test-listen.ts';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OWNER = 'fake-owner-value';
let asked: string[] = [];
let store: MapleRoomStore;
let server: http.Server;
let base = '';
let room: { code: string; editKey: string };
const saved = process.env.TFT_FIXTURES;

type View = { error?: string; members: Array<{ id: string; riotId?: string; hidden?: boolean }>; games: Array<{ id: string; ownerAdds?: boolean }> };
const call = async (url: string, body: unknown, head: Record<string, string> = {}) => {
  const res = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...head }, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as View };
};
const edit = () => ({ 'X-Edit-Key': room.editKey });
const add = (body: unknown, head: Record<string, string> = edit()) => call(`/api/rooms/${room.code}/members`, body, head);
const riotIds = () => store.getRoom(room.code)!.members.flatMap((m) => (m.riotId ? [m.riotId] : []));

before(async () => {
  process.env.TFT_FIXTURES = '1';
  const fake = createFakeTftSource();
  const source: TftSource = { ...fake, getPuuid: (...a) => (asked.push(a.join('#')), fake.getPuuid(...a)), getLeague: (...a) => fake.getLeague(...a), listMatchIds: (...a) => fake.listMatchIds(...a), getMatch: (...a) => fake.getMatch(...a) };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-adds-'));
  store = new MapleRoomStore(new NexonMapleClient('k', async () => ({ status: 400, json: async () => ({}) }), 0), path.join(dir, 's.json'), undefined, { tft: { source, meter: new RiotMeter(1000), hasKey: true, fake: true } });
  server = http.createServer(createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), { ownerSecret: OWNER, trustProxy: true }));
  base = await listen(server);
  const made = store.createRoom('시험방');
  assert.ok(typeof made === 'object');
  room = { code: made.room.code, editKey: made.editKey };
});
after(async () => {
  if (saved === undefined) delete process.env.TFT_FIXTURES;
  else process.env.TFT_FIXTURES = saved;
  await new Promise<void>((r) => server.close(() => r()));
  await store.shutdown();
});

describe('라이엇 ID 추가는 소유자만', () => {
  it('편집 링크로는 어떤 모양으로 보내도 안 들어가고 Riot 에도 안 감', async () => {
    const tries: Array<[unknown, Record<string, string>?]> = [
      [{ nickname: 'Friend#KR1', game: 'tft' }],
      [{ nickname: 'Friend#KR1' }],
      [{ nickname: 'Friend#KR1', game: 'maple' }],
      [{ nickname: 'Friend#KR1', game: 'TFT' }],
      [{ nickname: 'Friend＃KR1', game: 'tft' }],
      [{ nickname: 'Friend', game: 'tft' }],
      [{ nickname: ['Friend#KR1'], game: 'tft' }],
      [{ nickname: 'Friend#KR1', game: 'tft', ownerSecret: OWNER }],
      [{ nickname: 'Friend#KR1', game: 'tft' }, { ...edit(), 'X-Owner-Secret': 'wrong' }],
      [{ nickname: 'Friend#KR1', game: 'tft' }, {}],
    ];
    for (const [body, head] of tries) {
      const r = await add(body, head);
      assert.ok(r.status === 400 || r.status === 403, `${JSON.stringify(body)} -> ${r.status}`);
    }
    assert.equal((await add({ nickname: 'Friend#KR1' })).body.error, 'owner_only');
    // 멤버를 받을 법한 다른 길: 이름을 받는 페이서, 갱신, 숨김, 방 만들기
    for (const [url, body] of [
      [`/api/rooms/${room.code}/settings/pacer`, { nickname: 'Friend#KR1' }],
      [`/api/rooms/${room.code}/refresh`, { game: 'tft', members: [{ riotId: 'Friend#KR1' }] }],
      [`/api/rooms/${room.code}/members/Friend%23KR1/hidden`, { hidden: false }],
      ['/api/rooms', { name: 'x', game: 'tft', members: [{ riotId: 'Friend#KR1' }] }],
    ] as const) {
      await call(url, body, edit());
    }
    assert.deepEqual(riotIds(), []);
    assert.deepEqual(asked, []);
  });

  it('소유자는 편집 키 없이 넣고, 친구는 그 멤버를 숨기고 되돌릴 수 있다', async () => {
    const made = await add({ nickname: 'Friend#KR1', game: 'tft' }, { 'X-Owner-Secret': OWNER });
    assert.equal(made.status, 200);
    assert.deepEqual(riotIds(), ['Friend#KR1']);
    const id = made.body.members[0].id;
    const hide = (hidden: boolean) => call(`/api/rooms/${room.code}/members/${id}/hidden`, { hidden }, edit());
    assert.equal((await hide(true)).status, 200);
    assert.equal((await add({ nickname: 'Friend#KR1' })).body.error, 'owner_only', '숨긴 멤버를 다시 넣는 것도 추가');
    const back = await hide(false);
    assert.equal(back.status, 200);
    assert.equal(back.body.members[0].hidden, undefined);
    assert.deepEqual(riotIds(), ['Friend#KR1'], '이미 있는 멤버는 그대로');
  });

  it('소유자 값은 추가에만 쓰이고, 메이플 추가는 편집 링크 그대로', async () => {
    assert.equal((await call(`/api/rooms/${room.code}/refresh`, {}, { 'X-Owner-Secret': OWNER })).status, 403);
    // 가짜 넥슨이 없는 닉네임으로 답함 = 막히지 않고 넥슨까지 감
    assert.equal((await add({ nickname: '꾸준토끼' })).body.error, 'not_found');
  });

  it('화면이 이유를 보일 수 있게 방 응답이 라이엇 게임에만 ownerAdds 를 싣는다', async () => {
    const v = (await (await fetch(`${base}/api/rooms/${room.code}`, { headers: edit() })).json()) as View;
    assert.deepEqual(v.games.filter((g) => g.ownerAdds).map((g) => g.id), ['tft', 'lol']);
  });

  it('빈 롤토체스 방의 첫 화면: 닫혀 있으면 준비 중, 아니면 넣으라는 말', async () => {
    const { state } = await import('../public/js/core.js' as string);
    const { emptyHome } = await import('../public/js/home-view.js' as string);
    state.room = { canEdit: true, games: [{ id: 'tft', ownerAdds: true }] };
    assert.match(emptyHome('tft'), /준비 중/);
    state.room = { canEdit: true, games: [{ id: 'tft' }] };
    assert.match(emptyHome('tft'), /Riot ID를 넣으면/);
    state.room = null;
  });
});

describe('같이 한 사람', () => {
  const mates = (id: string, head: Record<string, string>) => call(`/api/rooms/${room.code}/members/${id}/mates`, {}, head);
  type Mates = { error?: string; mates?: Array<{ riotId: string; games: number }> };

  it('추가할 수 있는 사람에게만. 방에 있는 사람은 빠지고 저장 파일에 남의 식별값이 안 남음', async () => {
    assert.equal((await add({ nickname: 'Base#KR1', game: 'tft' }, { 'X-Owner-Secret': OWNER })).status, 200);
    const base = store.getRoom(room.code)!.members.find((m) => m.riotId === 'Base#KR1')!;

    assert.equal((await mates(base.pid!, edit())).status, 403);
    assert.equal((await mates(base.pid!, {})).status, 403);

    const got = await mates(base.pid!, { 'X-Owner-Secret': OWNER });
    assert.equal(got.status, 200);
    const list = (got.body as Mates).mates!;
    assert.ok(list.length > 0 && list.length <= 8);
    assert.ok(list.every((m) => m.games >= 2 && m.riotId.startsWith('FakeMate') && !('puuid' in m)));
    assert.ok(!list.some((m) => m.riotId === 'Base#KR1'));
    await store.idle(room.code);
    assert.ok(!JSON.stringify(store.getRoom(room.code)).includes('FakeMate'));
  });

  it('없는 멤버', async () => {
    assert.equal((await mates('0'.repeat(16), { 'X-Owner-Secret': OWNER })).status >= 400, true);
  });
});
