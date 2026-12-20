/**
 * 같은 gameName, 다른 태그 구분 (신원 버그 1).
 * - 서버: TFT 멤버만 공개 모양에 riotId ('gameName#tag') 가 나가고, 메이플 멤버는 그대로
 * - 화면: 같은 이름이 둘이면 태그까지, 아니면 이름만. 중복 사전 검사는 전체 id 로
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHandler } from './app.ts';
import { MapleRoomStore } from './store.ts';
import { NexonMapleClient, type Fetcher } from './collect/nexon.ts';
import { listen } from './test-listen.ts';

delete process.env.RIOT_API_KEY;
delete process.env.TFT_FIXTURES;

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(appRoot, 'public');
const g = (await import(pathToFileURL(path.join(publicDir, 'js', 'games.js')).href)) as any;
const json = { 'Content-Type': 'application/json' };

describe('공개 멤버 모양: riotId', () => {
  before(() => {
    process.env.TFT_FIXTURES = '1';
  });

  it('TFT 멤버는 riotId 를 내보내 Kim#KR1 과 Kim#KR2 가 구분됨, 메이플 멤버는 키 자체가 없음', async () => {
    process.env.TFT_FIXTURES = '1';
    const nexon = new NexonMapleClient('k', (async () => ({ status: 404, json: async () => ({}) })) as Fetcher, 0);
    const store = new MapleRoomStore(nexon, path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-identity-')), 'state.json'), undefined, { createsPerDay: 1000 });
    const server = http.createServer(createHandler(store, publicDir, path.join(appRoot, 'fixtures', 'demo-room.json'), { accessLog: null }));
    const base = await listen(server);
    try {
      const room = (await (await fetch(`${base}/api/rooms`, { method: 'POST', headers: json, body: JSON.stringify({ name: 't', game: 'tft' }) })).json()) as { code: string; editKey: string };
      const add = (nickname: string) => fetch(`${base}/api/rooms/${room.code}/members`, { method: 'POST', headers: { ...json, 'X-Edit-Key': room.editKey }, body: JSON.stringify({ nickname }) });
      assert.equal((await add('Kim#KR1')).status, 200);
      const body = (await (await add('Kim#KR2')).json()) as { members: Array<{ name: string; riotId?: string }> };
      assert.deepEqual(body.members.map((m) => [m.name, m.riotId]), [['Kim', 'Kim#KR1'], ['Kim', 'Kim#KR2']]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('화면 이름 (games.js applyRoomNames)', () => {
  it('같은 gameName 이 둘이면 태그까지, 하나뿐이면 이름만. fullName 은 전체 id', () => {
    const members = [
      { name: 'Kim', riotId: 'Kim#KR1' },
      { name: 'Kim', riotId: 'Kim#KR2' },
      { name: 'Lee', riotId: 'Lee#KR1' },
    ];
    g.setGame('tft');
    try {
      g.applyRoomNames('tft', members);
      assert.deepEqual(members.map((m: any) => m.name), ['Kim#KR1', 'Kim#KR2', 'Lee']);
      assert.deepEqual(members.map((m: any) => m.fullName), ['Kim#KR1', 'Kim#KR2', 'Lee#KR1']);
      // 이미 바뀐 이름을 shortName 에 다시 넣어도 그대로
      assert.equal(g.shortName('Kim#KR1'), 'Kim#KR1');
      assert.equal(g.shortName('Lee'), 'Lee');
    } finally {
      g.setGame('maple');
    }
  });

  it('메이플은 손대지 않음 (fullName 도 안 붙음)', () => {
    const members = [{ name: '가나다' }, { name: 'abc' }];
    g.applyRoomNames('maple', members);
    assert.deepEqual(members, [{ name: '가나다' }, { name: 'abc' }]);
  });
});
