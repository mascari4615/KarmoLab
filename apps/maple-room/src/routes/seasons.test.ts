/**
 * 시즌 끝내기 끝날 검증 시험 (점검 7차 하9). 저장소는 getRoom, canEdit, isBusy, endSeason 만 쓰는 가짜.
 * - 정해 둔 끝날 (seasonEnd) 보다 뒤 날짜는 400 after_season_end, 그날은 받음
 * - 화면 날짜 입력 max (endLimit) 와 기본 끝날이 정해 둔 끝날을 안 넘음
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapleRoomStore, Room } from '../store.ts';
import { seasonsRoute } from './seasons.ts';
import { checkSeasonEnd } from '../derive/season-archive.ts';
import { listen } from '../test-listen.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');
const CODE = 'abcdefghij';
let room: Room;
let ended: Array<{ nextStart: string }> = [];
let server: Server;
let base = '';

before(async () => {
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  // 모의 기록 10/19 ~ 12/17. 시즌 10/19 ~ 11/30 (끝날 지남)
  room = { ...demo, code: CODE, editKeyHash: 'x', settings: { seasonStart: '2026-10-19', seasonEnd: '2026-11-30' } } as Room;
  const store = {
    getRoom: (c: string) => (c === CODE ? room : null),
    canEdit: (_c: string, key: unknown) => key === 'edit',
    isBusy: () => false,
    endSeason: (_c: string, _list: unknown, nextStart: string) => (ended.push({ nextStart }), 'ok'),
  } as unknown as MapleRoomStore;
  const route = seasonsRoute(store, demoPath, { now: () => Date.parse('2026-12-18T03:00:00Z') });
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (!(await route(req, res, url, url.pathname.split('/').filter(Boolean)))) res.writeHead(404).end();
  });
  base = await listen(server);
});

after(() => new Promise<void>((r) => server.close(() => r())));

const endWith = async (end?: string) => {
  const res = await fetch(`${base}/api/rooms/${CODE}/seasons/end`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-edit-key': 'edit' },
    body: JSON.stringify(end ? { end } : {}),
  });
  return { status: res.status, body: (await res.json()) as any };
};

describe('시즌 끝내기 끝날 (점검 7차 하9)', () => {
  it('checkSeasonEnd: 정해 둔 끝날 뒤는 after_season_end, 없으면 예전 그대로', () => {
    assert.equal(checkSeasonEnd('2026-10-19', '2026-12-01', '2026-12-17', '2026-11-30'), 'after_season_end');
    assert.equal(checkSeasonEnd('2026-10-19', '2026-11-30', '2026-12-17', '2026-11-30'), null);
    assert.equal(checkSeasonEnd('2026-10-19', '2026-12-01', '2026-12-17'), null);
  });

  it('보기: 끝낼 수 있는 마지막 날과 기본 끝날이 정해 둔 끝날', async () => {
    const body = (await (await fetch(`${base}/api/rooms/${CODE}/seasons`, { headers: { 'x-edit-key': 'edit' } })).json()) as any;
    assert.equal(body.endLimit, '2026-11-30');
    assert.equal(body.defaultEnd, '2026-11-30');
  });

  it('정해 둔 끝날보다 뒤 날짜는 400 after_season_end, 아무것도 안 얼림', async () => {
    ended = [];
    const { status, body } = await endWith('2026-12-10');
    assert.equal(status, 400);
    assert.equal(body.error, 'after_season_end');
    assert.equal(ended.length, 0);
  });

  it('정해 둔 끝날 그날은 받고 새 시즌은 다음 날부터', async () => {
    ended = [];
    const { status } = await endWith('2026-11-30');
    assert.equal(status, 200);
    assert.deepEqual(ended, [{ nextStart: '2026-12-01' }]);
  });
});

describe('얼린 시즌과 겹치는 시즌 끝내기 (점검 8차 하1)', () => {
  it('checkSeasonEnd: 지금 시작일이 보관본 끝날 이하면 overlaps_archive', () => {
    assert.equal(checkSeasonEnd('2026-11-01', '2026-11-30', '2026-12-17', null, '2026-11-30'), 'overlaps_archive');
    assert.equal(checkSeasonEnd('2026-12-01', '2026-12-10', '2026-12-17', null, '2026-11-30'), null);
  });

  it('시작일이 보관본과 겹치면 409, 아무것도 안 얼림 (보관함 중복과 옛 보관본 밀림 막기)', async () => {
    ended = [];
    const keep = room.seasons;
    room.seasons = [{ no: 1, start: '2026-10-19', end: '2026-11-15' } as never];
    try {
      const { status, body } = await endWith('2026-11-30');
      assert.equal(status, 409);
      assert.equal(body.error, 'overlaps_archive');
      assert.equal(ended.length, 0);
    } finally {
      room.seasons = keep;
    }
  });
});
