import { it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CLAIM_CALLS_PER_DAY, CLAIM_TTL_MS, ClaimDesk } from './claims.ts';
import { NexonMapleClient } from './collect/nexon.ts';
import { createFakeTftSource } from './games/tft-fake-source.ts';
import { RiotMeter } from './games/riot-meter.ts';
import { MapleRoomStore } from './store.ts';

it('지정: 지금 아이콘은 안 고르고, 시간이 지나면 없음. 하루 상한은 날이 바뀌면 처음부터', () => {
  const desk = new ClaimDesk();
  const first = desk.start('k', [undefined], 0);
  assert.equal(desk.start('k', [first], CLAIM_TTL_MS - 1), first, '다시 눌러도 같은 것');
  assert.equal(desk.wanted('k', CLAIM_TTL_MS - 1), first);
  assert.equal(desk.wanted('k', CLAIM_TTL_MS), null);
  assert.equal(desk.start('k', [undefined], CLAIM_TTL_MS), first, '시간이 지나 다시 해도 새로 뽑지 않음');
  for (let n = 0; n < 60; n++) {
    const a = 1 + (n % 28), b = 1 + ((n * 5) % 28), icon = desk.start(`k${n}`, [a, b], 0);
    assert.ok(icon >= 1 && icon <= 28 && icon !== a && icon !== b);
  }
  for (let i = 0; i < CLAIM_CALLS_PER_DAY; i++) assert.ok(desk.spend('a', 'd1'));
  assert.equal(desk.spend('a', 'd1'), false);
  assert.ok(desk.spend('b', 'd1'));
  assert.ok(desk.spend('a', 'd2'));
});

it('본인 확인: 바꾸기 전에는 안 되고, 바꾸면 되고, 같은 사람의 두 계정은 묶임. 풀기는 본인만', async () => {
  const saved = process.env.TFT_FIXTURES;
  process.env.TFT_FIXTURES = '1';
  const icons = new Map<string, number>();
  const source = { ...createFakeTftSource(), getSummoner: async (puuid: string) => ({ profileIconId: icons.get(puuid) ?? 3 }) };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claim-'));
  const store = new MapleRoomStore(new NexonMapleClient('k', async () => ({ status: 400, json: async () => ({}) }), 0), path.join(dir, 's.json'), undefined, { tft: { source, meter: new RiotMeter(1000), hasKey: true, fake: true } });
  try {
    const made = store.createRoom('방');
    assert.ok(typeof made === 'object');
    const code = made.room.code, room = store.getRoom(code)!;
    for (const n of [1, 2]) room.members.push({ id: `p${n}`, pid: `p${n}`, puuid: `u${n}`, riotId: `친구${n}#KR1`, name: `친구${n}`, cls: '', world: '', guild: '', created: '2026-12-01', image: '', game: 'tft', series: [] });
    assert.equal(await store.claim(code, 'p1', 'me', 'check'), 'expired');
    for (const n of [1, 2]) {
      const task = await store.claim(code, `p${n}`, 'me', 'start');
      assert.ok(typeof task === 'object');
      assert.equal(await store.claim(code, `p${n}`, 'me', 'check'), 'not_yet');
      icons.set(`u${n}`, Number(/([0-9]+)[.]png$/.exec(task.image)![1]));
      assert.equal(await store.claim(code, `p${n}`, 'other', 'check'), 'expired', '남이 시작한 확인은 못 씀');
      assert.equal(await store.claim(code, `p${n}`, 'me', 'check'), 'ok');
    }
    assert.deepEqual(room.people?.map((p) => p.members), [['p1', 'p2']]);
    assert.equal(room.members[0]!.profileIconId, undefined, '확인용 아이콘은 프로필 사진으로 안 남음');
    assert.equal(await store.claim(code, 'p1', 'other', 'start'), 'taken');
    assert.equal(await store.claim(code, 'p1', 'other', 'release'), 'forbidden');
    assert.equal(await store.claim(code, 'p1', 'me', 'release'), 'ok');
    assert.equal(room.members[0]!.claim, undefined);
    assert.equal(room.people, undefined, '확인으로 묶인 것은 풀면 빠짐');
    assert.equal(await store.claim(code, 'p2', '', 'release', true), 'ok', '방 편집자');
    // 손으로 만든 묶음은 확인으로 깨지지 않고, 풀어도 남음
    room.people = [{ id: 'x', name: '철수', members: ['p2', 'p3'] }];
    icons.clear();
    for (const n of [1, 2]) {
      const task = await store.claim(code, `p${n}`, 'me', 'start');
      assert.ok(typeof task === 'object');
      icons.set(`u${n}`, Number(/([0-9]+)[.]png$/.exec(task.image)![1]));
      assert.equal(await store.claim(code, `p${n}`, 'me', 'check'), 'ok');
    }
    assert.deepEqual(room.people.map((p) => [p.name, [...p.members].sort()]), [['철수', ['p1', 'p2', 'p3']]]);
    await store.claim(code, 'p2', 'me', 'release');
    assert.deepEqual(room.people.map((p) => [...p.members].sort()), [['p1', 'p2', 'p3']]);
    await store.claim(code, 'p1', 'me', 'release');
    assert.deepEqual(room.people!.map((p) => [...p.members].sort()), [['p2', 'p3']]);
  } finally {
    if (saved === undefined) delete process.env.TFT_FIXTURES;
    else process.env.TFT_FIXTURES = saved;
    await store.shutdown();
  }
});
