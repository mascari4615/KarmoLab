/**
 * Riot ID 검사: 서버와 화면이 같은 규칙 (신원 버그 3).
 * - 검사 전에 NFC 로 합치고 앞뒤 공백을 뗌 (조합형 한글이 글자 수에서 불어나거나, 합쳐진 뒤 짧아지는 어긋남 없음)
 * - 이름 3~16자 (글자, 숫자, _ . -, 낱말 사이 공백 하나), 태그 영문 숫자 3~5자. 화면과 서버가 같은 입력을 같은 쪽으로 판정
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHandler } from './app.ts';
import { MapleRoomStore, isValidRiotId } from './store.ts';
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

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const g = (await import(pathToFileURL(path.join(appRoot, 'public', 'js', 'games.js')).href)) as any;
const nfd = (s: string) => s.normalize('NFD');

describe('서버 Riot ID 검사: NFC 먼저', () => {
  it('조합형 (NFD) 한글 2자는 합치면 짧아서 거절, 3자는 통과', () => {
    assert.equal(isValidRiotId(nfd('가나') + '#KR1'), false);
    assert.equal(isValidRiotId(nfd('가나다') + '#KR1'), true);
  });

  it('조합형으로 16자 (글자 수 32) 도 통과, 17자는 거절', () => {
    assert.equal(isValidRiotId(nfd('힣'.repeat(16)) + '#KR1'), true);
    assert.equal(isValidRiotId(nfd('힣'.repeat(17)) + '#KR1'), false);
  });

  it('앞뒤 공백은 뗌, 태그는 글자와 숫자 (한글, 일본어 태그가 실제로 있음)', () => {
    assert.equal(isValidRiotId('  Kim#KR1  '), true);
    assert.equal(isValidRiotId('메까이#메까이'), true);
    assert.equal(isValidRiotId('영 웅#星詠み'), true);
    assert.equal(isValidRiotId('가나다#K_1'), false);
    assert.equal(isValidRiotId('가나다#KR'), false);
  });

  it('HTTP: 조합형 짧은 이름은 400 이고 Riot 를 부르지 않음', async () => {
    const fake = createFakeTftSource();
    let calls = 0;
    const source: TftSource = { ...fake, getPuuid: (...a) => (calls += 1, fake.getPuuid(...a)) };
    const nexon = new NexonMapleClient('k', (async () => ({ status: 404, json: async () => ({}) })) as Fetcher, 0);
    const store = new MapleRoomStore(nexon, path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-validate-')), 'state.json'), undefined, { createsPerDay: 1000, tft: { source, meter: new RiotMeter(1000), hasKey: true, fake: true } });
    const server = http.createServer(createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), { accessLog: null }));
    const base = await listen(server);
    try {
      const json = { 'Content-Type': 'application/json' };
      const room = (await (await fetch(`${base}/api/rooms`, { method: 'POST', headers: json, body: JSON.stringify({ name: 't', game: 'tft' }) })).json()) as { code: string; editKey: string };
      const add = (nickname: string) => fetch(`${base}/api/rooms/${room.code}/members`, { method: 'POST', headers: { ...json, 'X-Edit-Key': room.editKey }, body: JSON.stringify({ nickname }) });
      assert.equal((await add(nfd('가나') + '#KR1')).status, 400);
      assert.equal(calls, 0);
      // 조합형으로 보낸 정상 이름은 NFC 로 저장
      const ok = await add(nfd('가나다') + '#KR1');
      assert.equal(ok.status, 200);
      assert.equal(store.getRoom(room.code)!.members[0].riotId, '가나다#KR1');
      assert.equal(store.getRoom(room.code)!.members[0].name, '가나다');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('화면 Riot ID 검사 (games.js)', () => {
  it('조합형 한글은 합쳐서 판정하고, 나눈 결과도 합친 글자', () => {
    assert.equal(g.isRiotId(nfd('가나') + '#KR1'), false);
    assert.equal(g.isRiotId(nfd('가나다') + '#KR1'), true);
    assert.equal(g.isRiotId(nfd('힣'.repeat(16)) + '#KR1'), true);
    assert.deepEqual(g.splitRiotId(nfd('가나다') + '#KR1'), { name: '가나다', tag: 'KR1' });
    assert.deepEqual(g.parseRiotIds(nfd('가나다') + '#KR1'), ['가나다#KR1']);
  });

  it('한글, 일본어 태그를 받고 기호는 거절 (서버와 같음)', () => {
    assert.equal(g.isRiotId('메까이#메까이'), true);
    assert.equal(g.isRiotId('영 웅#星詠み'), true);
    assert.equal(g.isRiotId('가나다#K_1'), false);
    assert.equal(g.validName('tft', '가나다#한국1'), true);
  });

  it('롤토체스를 고르면 태그 없는 이름은 KR1 로 찾음', () => {
    assert.deepEqual(g.parseEntries('영 웅, 메까이#메까이', 'tft'), [{ name: '영 웅#KR1', game: 'tft' }, { name: '메까이#메까이', game: 'tft' }]);
    assert.deepEqual(g.parseEntries('꾸준토끼', 'maple'), [{ name: '꾸준토끼', game: 'maple' }]);
  });

  it('같은 입력은 서버와 화면이 같은 쪽으로 판정 (이름 글자 종류, 길이, 태그)', () => {
    const inputs = [
      'Hide on bush#KR1', '가나다#abc', '가나#KR1', '가'.repeat(16) + '#KR1', '가'.repeat(17) + '#KR1', 'ab!c#KR1', 'a  b#KR1', ' ab#KR1', '가나다#KR', '가나다#KR1234', '가나다#KR12345', '가나다#KR-1',
      '가나다#한국1', '가나다#ΑΒΓ', '가나다', '#KR1', 'a#b#KR1', 'Kim_1.x-y#EUW', nfd('가나') + '#KR1', nfd('가나다') + '#KR1', nfd('힣'.repeat(17)) + '#KR1', 'a\u0000bc#KR1', 'a\u200Fbc#KR1',
    ];
    for (const raw of inputs) assert.equal(g.isRiotId(raw), isValidRiotId(raw), JSON.stringify(raw));
  });
});
