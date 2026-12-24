/** 디스코드 게임 기록의 설정과 합 (discord-plays.ts), API (routes/discord.ts), 우리 화면 공개 (routes/crew.ts) */
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DiscordPlays, sumPlays } from './discord-plays.ts';

const MIN = 60_000, H = 60 * MIN;
const NOW = Date.parse('2026-12-24T12:00:00Z'); // KST 21시
const dirs: string[] = [];
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'kgg-discord-')); dirs.push(d); return d; };
const settingsOf = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')) as { accounts: Record<string, { mode: string; at: number }> };
const writeBook = (dir: string, accounts: unknown, at = NOW, on = true) => fs.writeFileSync(path.join(dir, 'plays.json'), JSON.stringify({ version: 1, at, on, accounts }));
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

describe('sumPlays', () => {
  it('겹친 시간은 합에서 한 번만, 게임마다는 각각', () => {
    const s = sumPlays([{ g: 'A', from: NOW, to: NOW + 4 * H }, { g: 'B', from: NOW + H, to: NOW + 2 * H }, { g: 'A', from: NOW + 24 * H, to: NOW + 25 * H }])!;
    assert.equal(s.min, 300);
    assert.deepEqual(s.top, [{ g: 'A', min: 300 }, { g: 'B', min: 60 }]);
    assert.equal(s.days, 2, 'KST 자정을 넘김');
    assert.equal(s.hour, 21);
  });
  it('기간 앞은 자르고, 짧으면 시각을 말하지 않음', () => {
    const s = sumPlays([{ g: 'A', from: NOW - 2 * H, to: NOW + H }], NOW)!;
    assert.equal(s.min, 60);
    assert.equal(s.hour, undefined);
    assert.equal(sumPlays([{ g: 'A', from: NOW - 2 * H, to: NOW - H }], NOW), null);
  });
});

describe('DiscordPlays', () => {
  it('기본은 끔이고, 나만과 공개를 오가도 켠 시각은 그대로, 끄면 설정에서 사라짐', () => {
    const dir = temp();
    let clock = NOW;
    const p = new DiscordPlays(dir, () => clock);
    assert.deepEqual(p.view('a'), { mode: 'off' });
    assert.equal(p.set('a', 'me'), true);
    clock += H;
    p.set('a', 'friends');
    assert.deepEqual(settingsOf(dir).accounts, { a: { mode: 'friends', at: NOW } });
    assert.equal(new DiscordPlays(dir, () => clock).modeOf('a'), 'friends');
    p.set('a', 'off');
    assert.deepEqual(settingsOf(dir).accounts, {});
    p.set('a', 'me');
    assert.equal(settingsOf(dir).accounts.a!.at, clock);
  });

  it('끄고 다시 켜면 아직 안 지워진 옛 기록이 안 보임', () => {
    const dir = temp(), p = new DiscordPlays(dir, () => NOW);
    p.set('a', 'friends');
    writeBook(dir, { a: { since: NOW - 1, member: true, done: [{ g: 'A', from: NOW - 2 * H, to: NOW - H }] } });
    assert.equal(p.view('a').state, 'wait');
    assert.equal(p.view('a').all, null);
    assert.deepEqual(p.shared(), []);
  });

  it('나만 보기는 본인에게만, 공개만 shared 에', () => {
    const dir = temp(), p = new DiscordPlays(dir, () => NOW);
    p.set('a', 'me');
    p.set('b', 'friends');
    const one = { since: NOW, member: true, done: [{ g: 'A', from: NOW - 2 * H, to: NOW - H }] };
    writeBook(dir, { a: one, b: one });
    assert.equal(p.view('a').state, 'ok');
    assert.equal(p.view('a').week?.min, 60);
    assert.deepEqual(p.shared().map((x) => x.accountId), ['b']);
  });

  it('상태: 봇이 멈춤, 권한 없음, 서버에 없음', () => {
    const dir = temp(), p = new DiscordPlays(dir, () => NOW);
    p.set('a', 'me');
    assert.equal(p.view('a').state, 'down');
    const row = { since: NOW, member: true, done: [] };
    writeBook(dir, { a: row }, NOW - H);
    assert.equal(p.view('a').state, 'down');
    fs.rmSync(path.join(dir, 'plays.json'));
    writeBook(dir, { a: { ...row, member: false } }, NOW - 1, false);
    const q = new DiscordPlays(dir, () => NOW);
    assert.equal(q.view('a').state, 'away');
    writeBook(dir, { a: row }, NOW - 1, false);
    assert.equal(new DiscordPlays(dir, () => NOW).view('a').state, 'down');
  });

  it('깨진 설정은 덮어쓰지 않음', () => {
    const dir = temp(), file = path.join(dir, 'settings.json');
    fs.writeFileSync(file, '{');
    const p = new DiscordPlays(dir, () => NOW);
    assert.equal(p.set('a', 'me'), false);
    p.move('x', null);
    assert.equal(fs.readFileSync(file, 'utf8'), '{');
    assert.equal(p.readable, false);
    fs.writeFileSync(file, JSON.stringify({ version: 1, accounts: { a: { mode: 'me', at: 1 } } }));
    assert.equal(p.readable, true, '고쳐지면 재시작 없이 다시 읽음');
    assert.equal(p.modeOf('a'), 'me');
  });

  it('지운 계정은 끄고 합친 계정은 켠 시각째 옮김', () => {
    const p = new DiscordPlays(null, () => NOW);
    p.set('a', 'friends');
    p.move('a', 'b');
    assert.deepEqual([p.modeOf('a'), p.modeOf('b')], ['off', 'friends']);
    p.move('b', null);
    assert.equal(p.modeOf('b'), 'off');
  });

  it('사본에 없는 계정은 끄고, 저장을 못 하면 던져서 다시 하게 함', () => {
    const dir = temp(), p = new DiscordPlays(dir, () => NOW);
    p.set('a', 'friends');
    p.set('b', 'me');
    p.keep(['b', 'c']);
    assert.deepEqual(Object.keys(settingsOf(dir).accounts), ['b']);
    fs.rmSync(path.join(dir, 'settings.json'));
    fs.mkdirSync(path.join(dir, 'settings.json', 'x'), { recursive: true });
    assert.throws(() => p.move('b', null));
    assert.equal(p.modeOf('b'), 'me');
  });
});
