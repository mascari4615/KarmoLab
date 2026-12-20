/**
 * 친구가 Riot ID 를 바꿨을 때 (신원 버그 2). 신원은 puuid, 이름은 따라감.
 * - 갱신이 Account API (puuid 로 조회) 결과로 name 과 riotId 를 새로 씀 (하루 한 번만 물음)
 * - 새 이름으로 다시 추가하면 duplicate 이고, 기존 멤버를 같이 돌려줌 (화면이 '이미 이 이름으로 있음' 을 말할 수 있게)
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createHandler } from './app.ts';
import { MapleRoomStore } from './store.ts';
import { NexonMapleClient, type Fetcher } from './collect/nexon.ts';
import { RiotMeter } from './games/riot-meter.ts';
import { createFakeTftSource } from './games/tft-fake-source.ts';
import type { TftSource } from './games/tft-source.ts';
import { listen } from './test-listen.ts';

delete process.env.RIOT_API_KEY;
delete process.env.TFT_FIXTURES;
before(() => {
  process.env.TFT_FIXTURES = '1';
});

const HOUR = 3_600_000;
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nexonClient = () => new NexonMapleClient('k', (async () => ({ status: 404, json: async () => ({}) })) as Fetcher, 0);

/** 이름 바꾸기를 흉내내는 원본. renamed 에 puuid 를 넣으면 그 계정의 지금 이름이 바뀜 */
function renamingSource(now: () => number) {
  const fake = createFakeTftSource({ now });
  const renamed = new Map<string, { gameName: string; tagLine: string }>();
  const original = new Map<string, { gameName: string; tagLine: string }>();
  const lookups = { account: 0 };
  const source: TftSource = {
    ...fake,
    getPuuid: async (gameName, tagLine) => {
      for (const [puuid, a] of renamed) if (a.gameName.toLowerCase() === gameName.toLowerCase() && a.tagLine.toLowerCase() === tagLine.toLowerCase()) return puuid;
      const puuid = await fake.getPuuid(gameName, tagLine);
      original.set(puuid, { gameName, tagLine });
      return puuid;
    },
    getAccount: async (puuid) => {
      lookups.account += 1;
      return renamed.get(puuid) ?? original.get(puuid)!;
    },
  };
  return { source, renamed, lookups };
}

function setup() {
  const clock = { t: Date.parse('2026-12-20T03:00:00Z') };
  const now = () => clock.t;
  const rs = renamingSource(now);
  const store = new MapleRoomStore(nexonClient(), path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-rename-')), 'state.json'), now, { createsPerDay: 1000, tft: { source: rs.source, meter: new RiotMeter(100000, now), hasKey: true, now, fake: true } });
  const code = (store.createRoom('t', '', 'tft') as { room: { code: string } }).room.code;
  return { store, code, clock, ...rs };
}

describe('TFT 이름 바꾸기 따라가기', () => {
  it('갱신이 새 이름을 받아 name 과 riotId 를 고치고, 새 이름으로 다시 넣으면 기존 멤버를 돌려줌', async () => {
    const { store, code, clock, renamed } = setup();
    const added = await store.addMember(code, 'Kim#KR1');
    assert.equal(added.ok, true);
    const member = store.getRoom(code)!.members[0];
    renamed.set(member.puuid!, { gameName: 'Kimmy', tagLine: 'KR9' });
    clock.t += HOUR;
    assert.equal(store.refresh(code, 'tft').ok, true);
    await store.idle(code);
    assert.equal(member.name, 'Kimmy');
    assert.equal(member.riotId, 'Kimmy#KR9');
    // 새 이름으로 넣기 = 같은 puuid. 중복이고 현재 이름을 알려줌, 멤버는 늘지 않음
    const again = await store.addMember(code, 'Kimmy#KR9');
    assert.equal(again.ok, false);
    assert.equal((again as { error: string }).error, 'duplicate');
    assert.equal((again as unknown as { member: unknown }).member, member);
    assert.equal(store.getRoom(code)!.members.length, 1);
  });

  it('이름 확인은 하루 한 번만 (Riot 호출 몫 보호), 이름 그대로면 안 바뀜', async () => {
    const { store, code, clock, renamed, lookups } = setup();
    await store.addMember(code, 'Lee#KR1');
    const member = store.getRoom(code)!.members[0];
    clock.t += HOUR;
    store.refresh(code, 'tft');
    await store.idle(code);
    assert.equal(lookups.account, 1);
    assert.equal(member.riotId, 'Lee#KR1');
    // 하루 안 두 번째 갱신은 이름을 다시 안 물음 (Riot 호출 몫 보호)
    renamed.set(member.puuid!, { gameName: 'Leeee', tagLine: 'KR2' });
    clock.t += HOUR;
    store.refresh(code, 'tft');
    await store.idle(code);
    assert.equal(lookups.account, 1);
    assert.equal(member.riotId, 'Lee#KR1');
    // 하루 지나면 물음
    clock.t += 24 * HOUR;
    store.refresh(code, 'tft');
    await store.idle(code);
    assert.equal(lookups.account, 2);
    assert.equal(member.riotId, 'Leeee#KR2');
  });

  it('HTTP: 중복 409 본문에 기존 멤버의 현재 이름', async () => {
    const clock = { t: Date.parse('2026-12-20T03:00:00Z') };
    const now = () => clock.t;
    const { source, renamed } = renamingSource(now);
    const store = new MapleRoomStore(nexonClient(), path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-rename-')), 'state.json'), now, { createsPerDay: 1000, tft: { source, meter: new RiotMeter(100000, now), hasKey: true, now, fake: true } });
    const server = http.createServer(createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), { accessLog: null }));
    const base = await listen(server);
    try {
      const json = { 'Content-Type': 'application/json' };
      const room = (await (await fetch(`${base}/api/rooms`, { method: 'POST', headers: json, body: JSON.stringify({ name: 't', game: 'tft' }) })).json()) as { code: string; editKey: string };
      const add = (nickname: string) => fetch(`${base}/api/rooms/${room.code}/members`, { method: 'POST', headers: { ...json, 'X-Edit-Key': room.editKey }, body: JSON.stringify({ nickname }) });
      assert.equal((await add('Park#KR1')).status, 200);
      renamed.set(store.getRoom(room.code)!.members[0].puuid!, { gameName: 'Parkk', tagLine: 'KR7' });
      clock.t += HOUR;
      await fetch(`${base}/api/rooms/${room.code}/refresh`, { method: 'POST', headers: { ...json, 'X-Edit-Key': room.editKey }, body: '{"game":"tft"}' });
      await store.idle(room.code);
      const res = await add('Parkk#KR7');
      assert.equal(res.status, 409);
      assert.deepEqual(await res.json(), { error: 'duplicate', member: { name: 'Parkk', riotId: 'Parkk#KR7' } });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
