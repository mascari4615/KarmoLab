/** 로스트아크: 추가와 갱신, 새벽 6시 하루, 이름이 넘어간 캐릭터, 점검과 끊긴 키, 1분 한도, 「우리」 합산 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { it } from 'node:test';
import { NexonMapleClient } from '../collect/nexon.ts';
import { crewOf } from '../crew.ts';
import { MapleRoomStore } from '../store.ts';
import { allowedImageUrl } from '../routes/img.ts';
import { imageKind } from '../routes/rooms.ts';
import { createLoaAdapter, loaNumber } from './loa.ts';
import { RiotMeter } from './riot-meter.ts';

const T0 = Date.parse('2026-12-20T12:00:00+09:00'), HOUR = 3600e3;
const IMAGE = `https://cdn-lostark.game.onstove.com/armory/7/${'A'.repeat(64)}.jpg?v=20261220040628`;

function world() {
  const w = { now: T0, status: 200, siblings: 200, mate: '부캐', urls: [] as string[], auth: '', waited: 0, chars: { '가나': ['1,700.00', 200], '다라': ['1,680.83', 150] } as Record<string, [string, number]> };
  const loa = createLoaAdapter({
    meter: new RiotMeter(10_000, () => w.now), now: () => w.now, apiKey: () => 'jwt',
    wait: async (ms) => { w.waited += 1; w.now += ms; },
    fetch: async (url, init) => {
      w.urls.push(url);
      w.auth = init.headers.authorization!;
      const [, name, what] = /characters\/([^/]+)\/(\w+)$/.exec(url)!, hit = w.chars[decodeURIComponent(name!)];
      const status = what === 'siblings' ? Math.max(w.status, w.siblings) : w.status;
      const body = !hit ? null : what === 'profiles'
        ? { CharacterName: decodeURIComponent(name!), CharacterClassName: '바드', ServerName: '루페온', GuildName: null, Title: null, ItemAvgLevel: hit[0], CombatPower: '2,345.67', ExpeditionLevel: hit[1], CharacterImage: IMAGE }
        : [{ ServerName: '루페온', CharacterName: w.mate, CharacterClassName: '창술사', ItemAvgLevel: '1,640.00' }, { ServerName: '루페온', CharacterName: decodeURIComponent(name!), CharacterClassName: '바드', ItemAvgLevel: hit[0] }, { ServerName: '아만', CharacterName: '옆섭', CharacterClassName: '바드', ItemAvgLevel: '1,750.00' }];
      return { status, json: async () => body };
    },
  });
  const store = new MapleRoomStore(new NexonMapleClient('k', async () => ({ status: 404, json: async () => ({}) }), 0), path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'loa-')), 's.json'), () => w.now, { plays: { loa } });
  const { code } = (store.createRoom('방') as { room: { code: string } }).room;
  const refresh = async () => { store.refresh(code, 'loa'); await store.idle(code); };
  return { w, store, code, loa, refresh, members: () => store.getRoom(code)!.members };
}

it('숫자 글자 읽기', () => {
  assert.deepEqual(['1,760.00', '0', 353, '', null, 'x'].map(loaNumber), [1760, 0, 353, null, null, null]);
});

it('추가: 이름, 그림, 같은 서버의 원정대만. 없는 이름과 이미 있는 이름', async () => {
  const { w, store, code, members } = world();
  assert.equal((await store.addMember(code, '가나', 'loa')).ok, true);
  const [m] = members();
  assert.deepEqual([m!.game, m!.name, m!.cls, m!.world, m!.guild, m!.image], ['loa', '가나', '바드', '루페온', '', IMAGE]);
  assert.deepEqual(m!.series, [{ d: '2026-12-20', lv: 1700, rate: null, power: 2345.67, union: null }]);
  assert.deepEqual([m!.loa!.exp, m!.loa!.roster.map((c) => [c.name, c.lv])], [200, [['가나', 1700], ['부캐', 1640]]]);
  assert.equal(allowedImageUrl(m!.image), IMAGE);
  assert.deepEqual(['바드', '도화가'].map((cls) => imageKind({ ...m!, cls })), ['pose', 'posek']);
  assert.equal(w.auth, 'bearer jwt');
  const error = async (name: string) => { const r = await store.addMember(code, name, 'loa'); return !r.ok && r.error; };
  assert.deepEqual([await error('가나'), await error('없음')], ['duplicate', 'not_found']);
  const calls = w.urls.length;
  assert.equal(await error('없음'), 'not_found');
  assert.equal(w.urls.length, calls, '없는 이름은 잠시 다시 안 물음');
});

it('갱신: 새벽 6시까지는 어제, 원정대를 못 받으면 다음에 다시', async () => {
  const { w, store, code, refresh, members } = world();
  await store.addMember(code, '가나', 'loa');
  w.now = Date.parse('2026-12-21T05:30:00+09:00');
  w.chars['가나'] = ['1,705.00', 200];
  w.siblings = 500;
  await refresh();
  assert.deepEqual(members()[0]!.series.map((p) => p.lv), [1700]);
  w.siblings = 200;
  w.now += HOUR / 4;
  await refresh();
  assert.deepEqual(members()[0]!.series.map((p) => [p.d, p.lv]), [['2026-12-20', 1705]]);
  assert.equal(members()[0]!.loa!.roster.length, 2);
  w.now += HOUR;
  w.chars['가나'] = ['1,710.00', 201];
  await refresh();
  assert.deepEqual(members()[0]!.series.map((p) => [p.d, p.lv]), [['2026-12-20', 1705], ['2026-12-21', 1710]]);
});

it('원정대 레벨이 줄면 다른 사람: 기록을 안 섞고, 뺐다 다시 넣으면 새로 시작', async () => {
  const { w, store, code, refresh, members } = world();
  await store.addMember(code, '가나', 'loa');
  w.now += 24 * HOUR;
  w.chars['가나'] = ['1,500.00', 40];
  await refresh();
  assert.deepEqual([members()[0]!.series.length, members()[0]!.series[0]!.lv, store.getRoom(code)!.runs!.loa!.lastRun!.failed], [1, 1700, 1]);
  members()[0]!.hidden = true;
  assert.equal((await store.addMember(code, '가나', 'loa')).ok, true);
  assert.deepEqual([members().length, members()[0]!.hidden, members()[0]!.series.map((p) => p.lv), members()[0]!.loa!.exp], [1, undefined, [1500], 40]);
});

it('원정대 레벨이 더 높아도 다른 캐릭터가 하나도 안 겹치면 다른 사람', async () => {
  const { w, store, code, refresh, members } = world();
  await store.addMember(code, '가나', 'loa');
  w.now += 24 * HOUR;
  w.chars['가나'] = ['1,500.00', 300];
  w.mate = '남의부캐';
  await refresh();
  assert.deepEqual([members()[0]!.series.map((p) => p.lv), store.getRoom(code)!.runs!.loa!.lastRun!.failed], [[1700], 1]);
});

it('갱신을 기다리는 사이 빼도 옛 기록을 안 지움', async () => {
  const { w, store, code, loa, members } = world();
  await store.addMember(code, '가나', 'loa');
  w.chars['가나'] = ['1,500.00', 40];
  const m = members()[0]!, pulling = loa.pull(m, '2026-12-21');
  m.hidden = true;
  assert.equal(await pulling, null);
  assert.deepEqual(m.series.map((p) => p.lv), [1700]);
});

it('점검 (503) 과 끊긴 키 (401) 는 기록을 안 건드림', async () => {
  const { w, store, code, refresh, members } = world();
  await store.addMember(code, '가나', 'loa');
  const before = JSON.stringify(members()[0]!.series);
  for (const status of [503, 429, 401]) {
    w.now += HOUR;
    w.status = status;
    await refresh();
    assert.equal(JSON.stringify(members()[0]!.series), before);
  }
  await assert.rejects(store.addMember(code, '다라', 'loa'), { message: 'no_key' });
});

it('몰아서 30번, 그 뒤는 1초에 하나: 1분에 90번까지', async () => {
  const { w, loa } = world();
  for (let i = 0; i < 30; i++) await loa.resolveId('가나');
  assert.equal(w.waited, 0);
  for (let i = 0; i < 60; i++) await loa.resolveId('가나');
  assert.deepEqual([w.waited, w.now], [60, T0 + 60_000]);
});

it('우리: 첫 화면과 같은 규칙으로 오른 레벨, 한 날로 셈', () => {
  const series = [['2026-12-16', 1690], ['2026-12-17', 1650], ['2026-12-18', 1695], ['2026-12-19', 1700.83], ['2026-12-20', 1700.83]].map(([d, lv]) => ({ d: d as string, lv: lv as number, rate: null }));
  const crew = crewOf([{ id: 'a', name: '가', game: 'loa', series }, { id: 'b', name: '나', game: 'steam', series: [] }], [], T0);
  const [a, b] = ['a', 'b'].map((id) => crew.people.find((p) => p.id === id)!);
  assert.deepEqual([a!.loa, a!.active, a!.days.filter((x) => x.loa).map((x) => x.d), b!.loa], [10.83, 2, ['2026-12-18', '2026-12-19'], null]);
});
