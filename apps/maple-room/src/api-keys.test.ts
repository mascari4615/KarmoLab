/**
 * Dash 환경 변수 칸의 키를 재시작 없이 읽기, 방 만들기 잠금 값. 키는 전부 시험용 가짜
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { MachineKeys, apiKey, forgetMachineKeys, keyVersion, readMachineKey, rejectKey, type KeyName, type MachineRead } from './api-keys.ts';
import { NexonMapleClient } from './collect/nexon.ts';
import { loadOwnerSecret, OWNER_SECRET_FILE } from './owner-secret.ts';
import { isAvailableGame } from './games/registry.ts';
import { TftClient } from './games/tft/client.ts';
import { MapleRoomStore } from './store.ts';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'api-keys-'));
const NAMES = ['NEXON_API_KEY', 'RIOT_API_KEY', 'TFT_FIXTURES'] as const;
let saved: Array<string | undefined> = [];
let dash: Partial<Record<KeyName, MachineRead>> = {};
let lines: string[] = [];
const keeper = () => new MachineKeys({ read: async (name) => dash[name] ?? { value: null }, log: (l) => lines.push(l) });

beforeEach(() => {
  saved = NAMES.map((n) => process.env[n]);
  for (const n of NAMES) delete process.env[n];
  dash = {};
  lines = [];
  forgetMachineKeys();
});
afterEach(() => {
  NAMES.forEach((n, i) => {
    if (saved[i] === undefined) delete process.env[n];
    else process.env[n] = saved[i];
  });
  forgetMachineKeys();
});

describe('Dash 환경 변수 칸의 키', () => {
  it('Riot: 넣고, 바꾸고, 지우면 재시작 없이 따라가고 로그에 값이 없다', async () => {
    const store = new MapleRoomStore(new NexonMapleClient(undefined), path.join(tmp(), 's.json'));
    const keys = keeper();
    await keys.check();
    assert.equal(isAvailableGame('tft'), false);
    assert.equal(store.hasKeyFor('tft'), false);

    const sent: string[] = [];
    const client = new TftClient({
      apiKey: () => apiKey('RIOT_API_KEY'),
      fetch: async (_url, init) => {
        sent.push(init.headers['X-Riot-Token']);
        return { status: 200, ok: true, headers: { get: () => null }, json: async () => ({ puuid: 'p' }) };
      },
    });
    dash.RIOT_API_KEY = { value: 'FAKE-RIOT-1' };
    assert.equal(await keys.check(), true);
    assert.equal(await keys.check(), false);
    assert.equal(isAvailableGame('tft'), true);
    assert.equal(store.hasKeyFor('tft'), true);
    await client.getPuuid('a', 'b');
    const version = keyVersion('RIOT_API_KEY');
    dash.RIOT_API_KEY = { value: 'FAKE-RIOT-2' };
    assert.equal(await keys.check(), true);
    assert.equal(keyVersion('RIOT_API_KEY'), version + 1);
    await client.getPuuid('a', 'b');
    assert.deepEqual(sent, ['FAKE-RIOT-1', 'FAKE-RIOT-2']);

    dash.RIOT_API_KEY = 'failed';
    assert.equal(await keys.check(), false, '못 읽은 것은 지운 것이 아님');
    assert.equal(store.hasKeyFor('tft'), true);
    delete dash.RIOT_API_KEY;
    assert.equal(await keys.check(), true);
    assert.equal(store.hasKeyFor('tft'), false, '이미 만든 어댑터도 키 없음으로');
    await assert.rejects(client.getPuuid('a', 'b'), /키 없음/);
    assert.equal(sent.length, 2, '키가 없으면 Riot 에 안 감');
    assert.doesNotMatch(lines.join('\n'), /FAKE/);
  });

  it('Riot: 재부팅으로 물려받은 환경 값이 있어도 Dash 에서 지우면 키 없음', async () => {
    process.env.RIOT_API_KEY = 'FAKE-INHERITED';
    const keys = keeper();
    await keys.check();
    assert.equal(apiKey('RIOT_API_KEY'), null);
  });

  it('넥슨: 옮기기 전에는 배포 값, 넣으면 Dash 값, 지우면 다시 배포 값. 한 순간도 키가 비지 않는다', async () => {
    process.env.NEXON_API_KEY = 'FAKE-DEPLOY';
    const sent: string[] = [];
    const client = new NexonMapleClient(
      () => apiKey('NEXON_API_KEY'),
      async (_url, headers) => {
        sent.push(headers['x-nxopen-api-key']);
        return { status: 200, json: async () => ({}) };
      },
      0,
    );
    const keys = keeper();
    const ask = async () => {
      await keys.check();
      assert.equal(client.hasKey, true);
      await client.get('/x', {});
    };
    await ask();
    dash.NEXON_API_KEY = { value: 'FAKE-DASH' };
    await ask();
    dash.NEXON_API_KEY = 'failed';
    await ask();
    dash.NEXON_API_KEY = { value: 'has space' };
    await ask();
    delete dash.NEXON_API_KEY;
    await ask();
    assert.deepEqual(sent, ['FAKE-DEPLOY', 'FAKE-DASH', 'FAKE-DASH', 'FAKE-DEPLOY', 'FAKE-DEPLOY']);
    assert.doesNotMatch(lines.join('\n'), /FAKE|has space/);
  });

  it('넥슨: 틀린 키를 Dash 에 넣으면 배포 값으로 다시 부르고, 새 키를 넣으면 그 키를 쓴다', async () => {
    process.env.NEXON_API_KEY = 'FAKE-DEPLOY';
    const sent: string[] = [];
    const client = new NexonMapleClient(
      () => apiKey('NEXON_API_KEY'),
      async (_url, headers) => {
        const key = headers['x-nxopen-api-key'];
        sent.push(key);
        return key === 'FAKE-WRONG' ? { status: 400, json: async () => ({ error: { name: 'OPENAPI00005' } }) } : { status: 200, json: async () => ({ ok: 1 }) };
      },
      0,
    );
    client.onBadKey = (key) => rejectKey('NEXON_API_KEY', key, (l) => lines.push(l));
    const keys = keeper();
    dash.NEXON_API_KEY = { value: 'FAKE-WRONG' };
    await keys.check();
    assert.deepEqual(await client.get('/x', {}, undefined, undefined, 1), { ok: 1 });
    await keys.check();
    await client.get('/x', {});
    assert.deepEqual(sent, ['FAKE-WRONG', 'FAKE-DEPLOY', 'FAKE-DEPLOY']);
    assert.match(lines.at(-1)!, /거절/);
    dash.NEXON_API_KEY = { value: 'FAKE-RIGHT' };
    await keys.check();
    await client.get('/x', {});
    assert.equal(sent.at(-1), 'FAKE-RIGHT');
    // 돌아갈 배포 값이 없으면 데이터 없음 (null) 이 아니라 no_key
    delete process.env.NEXON_API_KEY;
    dash.NEXON_API_KEY = { value: 'FAKE-WRONG' };
    forgetMachineKeys();
    await keys.check();
    await assert.rejects(client.get('/x', {}), /no_key/);
    assert.doesNotMatch(lines.join('\n'), /FAKE/);
  });

  it('지킴이를 안 켠 서버 (개발) 와 시험이 준 환경은 환경 값 그대로', async () => {
    process.env.RIOT_API_KEY = 'FAKE-ENV';
    assert.equal(apiKey('RIOT_API_KEY'), 'FAKE-ENV');
    dash.RIOT_API_KEY = { value: 'FAKE-DASH' };
    await keeper().check();
    assert.equal(apiKey('RIOT_API_KEY'), 'FAKE-DASH');
    assert.equal(apiKey('RIOT_API_KEY', {}), null);
    assert.equal(apiKey('RIOT_API_KEY', { RIOT_API_KEY: 'FAKE-OTHER' }), 'FAKE-OTHER');
  });

  it('진짜 레지스트리 읽기: 있음, 없음, 못 읽음을 가른다', { skip: process.platform !== 'win32' }, async () => {
    // 기계 범위는 안 건드리고 사용자 범위의 시험용 자리에 가짜 값
    const root = `HKCU\\Software\\karmogg-test-${process.pid}`;
    const reg = (...args: string[]) => execFileSync('reg.exe', args, { stdio: 'ignore' });
    reg('add', root, '/v', 'RIOT_API_KEY', '/t', 'REG_SZ', '/d', 'FAKE-REG-1', '/f');
    reg('add', root, '/v', 'RIOT_API_KEY_OLD', '/t', 'REG_SZ', '/d', 'FAKE-OTHER', '/f');
    try {
      assert.deepEqual(await readMachineKey('RIOT_API_KEY', root, 'RIOT_API_KEY_OLD'), { value: 'FAKE-REG-1' });
      assert.deepEqual(await readMachineKey('NEXON_API_KEY', root, 'RIOT_API_KEY_OLD'), { value: null });
      assert.equal(await readMachineKey('RIOT_API_KEY', root + '-none', 'RIOT_API_KEY_OLD'), 'failed');
    } finally {
      reg('delete', root, '/f');
    }
  });
});

describe('방 만들기 잠금 값', () => {
  it('운영에서만 스스로 만들고, 다시 켜도 같고, 깨진 파일은 새로 만든다', () => {
    const dir = tmp();
    assert.equal(loadOwnerSecret(dir, false), undefined);
    assert.equal(fs.existsSync(path.join(dir, OWNER_SECRET_FILE)), false);
    const first = loadOwnerSecret(dir, true);
    assert.match(first!, /^[0-9a-f]{64}$/);
    assert.equal(loadOwnerSecret(dir, true), first);
    fs.writeFileSync(path.join(dir, OWNER_SECRET_FILE), '');
    const next = loadOwnerSecret(dir, true);
    assert.match(next!, /^[0-9a-f]{64}$/);
    assert.notEqual(next, first);
  });

  it('파일을 못 써도 열리지 않는다', () => {
    const blocked = path.join(tmp(), 'file');
    fs.writeFileSync(blocked, '');
    const error = console.error;
    console.error = () => undefined;
    try {
      assert.match(loadOwnerSecret(blocked, true)!, /^[0-9a-f]{64}$/);
    } finally {
      console.error = error;
    }
  });
});
