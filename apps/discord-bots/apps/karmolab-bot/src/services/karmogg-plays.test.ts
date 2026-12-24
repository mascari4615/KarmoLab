import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { GAP_MS, gamesIn, loadBook, PlayRecorder, readSettings, saveBook } from './karmogg-plays';
import { Client, Status } from 'discord.js';
import { PresenceBoard, receiving, SIDE_OPTIONS } from './karmogg-plays-link';

const MIN = 60_000;
const T = 1_800_000_000_000;
const settings = (accounts: Record<string, number>) => ({ version: 1 as const, accounts: Object.fromEntries(Object.entries(accounts).map(([id, at]) => [id, { at }])) });
const dirs: string[] = [];
const temp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'kgg-plays-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('gamesIn', () => {
  it('keeps games only: no music, custom status, streams or work tools', () => {
    expect(gamesIn([
      { type: 0, name: 'MapleStory', timestamps: { start: T } }, { type: 0, name: 'MapleStory' }, { type: 2, name: 'Spotify' }, { type: 4, name: 'Custom Status', state: 'secret' },
      { type: 1, name: 'Twitch' }, { type: 0, name: 'Visual Studio Code' }, { type: 0, name: '  ' }, null,
    ])).toEqual([{ g: 'MapleStory', start: T }]);
    expect(gamesIn(undefined)).toEqual([]);
  });
});

describe('PlayRecorder', () => {
  it('writes nothing for someone who has not turned it on', () => {
    const r = new PlayRecorder();
    r.sync(settings({}));
    r.see('a', [{ g: 'X' }], T);
    expect(r.book.accounts).toEqual({});
  });

  it('joins short gaps, closes after a long one and drops blips', () => {
    const r = new PlayRecorder();
    r.sync(settings({ a: T }));
    for (let i = 0; i <= 10; i++) r.see('a', i === 5 ? [] : [{ g: 'X' }], T + i * MIN);
    for (let i = 11; i <= 15; i++) r.see('a', [], T + i * MIN);
    expect(r.book.accounts.a).toMatchObject({ done: [{ g: 'X', from: T, to: T + 10 * MIN }], open: [] });
    r.see('a', [{ g: 'Y' }], T + 20 * MIN);
    r.see('a', [], T + 30 * MIN);
    expect(r.book.accounts.a!.done).toHaveLength(1);
  });

  it('never counts time from before it first saw the game', () => {
    const r = new PlayRecorder();
    r.sync(settings({ a: T }));
    r.see('a', [{ g: 'X', start: T - 600 * MIN }], T + MIN);
    expect(r.book.accounts.a!.open).toEqual([{ g: 'X', from: T + MIN, to: T + MIN }]);
  });

  it('bridges a bot restart only when it is provably the same run', () => {
    for (const [start, joined] of [[T, true], [T + 50 * MIN, false], [undefined, false]] as const) {
      const r = new PlayRecorder();
      r.sync(settings({ a: T }));
      r.see('a', [{ g: 'X' }], T);
      r.see('a', [{ g: 'X' }], T + GAP_MS);
      r.see('a', [start === undefined ? { g: 'X' } : { g: 'X', start }], T + 60 * MIN);
      expect(r.book.accounts.a!.open[0]!.from).toBe(joined ? T : T + 60 * MIN);
      expect(r.book.accounts.a!.done).toHaveLength(joined ? 0 : 1);
    }
  });

  it('does nothing while the state is unknown', () => {
    const r = new PlayRecorder();
    r.sync(settings({ a: T }));
    r.see('a', [{ g: 'X' }], T);
    r.see('a', null, T + 60 * MIN);
    expect(r.book.accounts.a!.open).toEqual([{ g: 'X', from: T, to: T }]);
  });

  it('erases on off and on off-then-on, and follows a merged account', () => {
    const r = new PlayRecorder();
    r.sync(settings({ a: 1, b: 2, c: 3 }));
    for (const id of ['a', 'b', 'c']) r.book.accounts[id]!.done.push({ g: id, from: 0, to: 1 });
    expect(r.sync(settings({ a: 1, b: 2, c: 3 }))).toBe(false);
    expect(r.sync(settings({ b: 9, z: 3 }))).toBe(true);
    expect(Object.keys(r.book.accounts).sort()).toEqual(['b', 'z']);
    expect(r.book.accounts.b!.done).toEqual([]);
    expect(r.book.accounts.z!.done).toEqual([{ g: 'c', from: 0, to: 1 }]);
  });
});

describe('files', () => {
  it('treats missing or broken settings as unknown, not as everyone off', () => {
    const f = path.join(temp(), 'settings.json');
    expect(readSettings(f)).toBeNull();
    for (const bad of ['{', '{}', '{"version":1,"accounts":{"a":{}}}', '{"version":2,"accounts":{}}']) {
      fs.writeFileSync(f, bad);
      expect(readSettings(f)).toBeNull();
    }
    fs.writeFileSync(f, JSON.stringify(settings({ a: 1 })));
    expect(readSettings(f)?.accounts).toEqual({ a: { at: 1 } });
  });

  it('saves and loads, and leaves no copy of a broken book behind', () => {
    const dir = path.join(temp(), 'sub');
    const f = path.join(dir, 'plays.json');
    const r = new PlayRecorder();
    r.sync(settings({ a: 1 }));
    expect(saveBook(f, r.book)).toBe(true);
    expect(loadBook(f)).toEqual(r.book);
    fs.writeFileSync(f, 'nope');
    expect(loadBook(f)?.accounts).toEqual({});
    expect(fs.readdirSync(dir)).toEqual(['plays.json']);
  });
});

describe('loadBook', () => {
  it('says unreadable instead of empty, so nothing is overwritten', () => {
    expect(loadBook(temp())).toBeNull();
  });
});

describe('second connection', () => {
  it('counts as receiving only while every shard is ready', () => {
    const shards = new Map([[0, { status: Status.Ready }]]);
    const every = (f: (s: { status: Status }) => boolean) => [...shards.values()].every(f);
    const side = { isReady: () => true, ws: { shards: { get size() { return shards.size; }, every } } } as unknown as Client;
    expect(receiving(side)).toBe(true);
    shards.get(0)!.status = Status.Disconnected;
    expect(receiving(side)).toBe(false);
    shards.clear();
    expect(receiving(side)).toBe(false);
    expect(receiving(null)).toBe(false);
  });

  it('keeps no members, users or presences of the server in memory', () => {
    const client = new Client(SIDE_OPTIONS);
    const add = client.guilds as unknown as { _add(data: unknown): import('discord.js').Guild };
    const guild = add._add({ id: '1', name: 'g', members: [{ user: { id: '9', username: 'x' }, roles: [] }], presences: [{ user: { id: '9' }, status: 'online', activities: [{ type: 0, name: 'Z' }] }], channels: [], roles: [], emojis: [], stickers: [] });
    expect([guild.members.cache.size, guild.presences.cache.size, client.users.cache.size]).toEqual([0, 0, 0]);
  });
});

describe('PresenceBoard', () => {
  const on = (id: string, name: string) => ({ user: { id }, activities: [{ type: 0, name }] });

  it('keeps only people who turned it on and forgets on a fresh connection', () => {
    const b = new PresenceBoard();
    b.want(['1', '2']);
    b.take({ t: 'GUILD_CREATE', d: { presences: [on('1', 'X'), on('9', 'Z')] } });
    b.take({ t: 'GUILD_MEMBERS_CHUNK', d: { presences: [on('2', 'Y')] } });
    expect([b.of('1'), b.of('2'), b.of('9')]).toEqual([[{ g: 'X' }], [{ g: 'Y' }], []]);
    b.take({ t: 'PRESENCE_UPDATE', d: { user: { id: '1' }, status: 'offline', activities: [] } });
    expect(b.of('1')).toEqual([]);
    b.want(['1']);
    expect(b.of('2')).toEqual([]);
    b.take({ t: 'PRESENCE_UPDATE', d: on('1', 'X') });
    b.take({ t: 'READY' });
    expect(b.of('1')).toEqual([]);
  });
});
