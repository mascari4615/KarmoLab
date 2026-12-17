import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  attachDemoSnapshots,
  collectSnapshotDaily,
  snapshotCount,
  trimSnapshots,
  withSnapshots,
  SNAPSHOT_KEEP_DAYS,
  SNAPSHOT_RESERVE_CALLS,
  type DaySnapshot,
  type SnapshotLog,
  type SnapshotSource,
} from './snapshot.ts';
import { basicExtras } from './nexon.ts';
import { buildRoom } from '../derive/exp.ts';
import { thenNow } from '../derive/then-now.ts';
import { deriveBundle } from '../derive/bundle.ts';
import { DEMO_SEASON_START } from '../routes/derived.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures');
const symbolRaw = JSON.parse(fs.readFileSync(path.join(root, 'nexon', 'nongkkeun-symbol-equipment.json'), 'utf8'));
const hexaRaw = JSON.parse(fs.readFileSync(path.join(root, 'nexon', 'nongkkeun-hexamatrix.json'), 'utf8'));
// 2026-12-18 10:00 KST
const NOW = Date.parse('2026-12-18T01:00:00Z');

function fakeSource(bodies: { symbol: unknown; hexa: unknown }, callsLeft = 900, roomLeft?: number) {
  const calls: string[] = [];
  const source: SnapshotSource = {
    callsLeft,
    roomLeft,
    async symbolEquipment(ocid, date) {
      calls.push(`symbol ${ocid} ${date}`);
      return bodies.symbol;
    },
    async hexamatrix(ocid, date) {
      calls.push(`hexa ${ocid} ${date}`);
      return bodies.hexa;
    },
  };
  return { source, calls };
}

test('하루 1회: 어제 날짜로 심볼, 헥사 둘 다 부르고 정규화본만 저장', async () => {
  const member: { snapshots?: SnapshotLog } = {};
  const { source, calls } = fakeSource({ symbol: symbolRaw, hexa: hexaRaw });
  assert.equal(await collectSnapshotDaily(member, 'o', NOW, source), 'saved');
  assert.equal(await collectSnapshotDaily(member, 'o', NOW + 3 * 3600e3, source), 'already');
  assert.deepEqual(calls, ['symbol o 2026-12-17', 'hexa o 2026-12-17']);
  const snap = member.snapshots!.list[0];
  assert.equal(snap.d, '2026-12-17');
  assert.equal(snap.symbols!.regions.length, 8);
  assert.equal(snap.hexa!.levelSum, 7);
  // 원본 필드 (symbol_icon 등) 는 안 남음
  assert.ok(!JSON.stringify(member.snapshots).includes('symbol_icon'));
  assert.equal(await collectSnapshotDaily(member, 'o', NOW + 86400e3, source), 'saved');
  assert.equal(member.snapshots!.list.length, 2);
});

test('새벽 2시 전, 전역 예비 문턱 아래, 방 몫 2회 아래는 안 부르고 표시도 안 남김', async () => {
  const member: { snapshots?: SnapshotLog } = {};
  const early = fakeSource({ symbol: symbolRaw, hexa: hexaRaw });
  assert.equal(await collectSnapshotDaily(member, 'o', Date.parse('2026-12-17T16:30:00Z'), early.source), 'too_early');
  const poor = fakeSource({ symbol: symbolRaw, hexa: hexaRaw }, SNAPSHOT_RESERVE_CALLS - 1);
  assert.equal(await collectSnapshotDaily(member, 'o', NOW, poor.source), 'low_budget');
  const roomPoor = fakeSource({ symbol: symbolRaw, hexa: hexaRaw }, 900, 1);
  assert.equal(await collectSnapshotDaily(member, 'o', NOW, roomPoor.source), 'low_budget');
  assert.equal(early.calls.length + poor.calls.length + roomPoor.calls.length, 0);
  assert.equal(member.snapshots, undefined);
});

test('6차 전 캐릭터 (헥사 null) 도 심볼만 저장', async () => {
  const member: { snapshots?: SnapshotLog } = {};
  const { source } = fakeSource({ symbol: symbolRaw, hexa: { date: null, character_hexa_core_equipment: null } });
  assert.equal(await collectSnapshotDaily(member, 'o', NOW, source), 'saved');
  assert.deepEqual(member.snapshots!.list[0].hexa, { cores: [], levelSum: 0 });
});

test('둘 다 빈 응답은 그날 3번까지 다시, 그다음 포기. 일시 오류는 표시 없이 위로', async () => {
  const member: { snapshots?: SnapshotLog } = {};
  const empty = fakeSource({ symbol: null, hexa: null });
  assert.equal(await collectSnapshotDaily(member, 'o', NOW, empty.source), 'retry');
  assert.equal(await collectSnapshotDaily(member, 'o', NOW + 60e3, empty.source), 'retry');
  assert.equal(await collectSnapshotDaily(member, 'o', NOW + 120e3, empty.source), 'empty');
  assert.equal(await collectSnapshotDaily(member, 'o', NOW + 180e3, empty.source), 'already');
  assert.equal(empty.calls.length, 6);
  const other: { snapshots?: SnapshotLog } = {};
  const failing: SnapshotSource = {
    callsLeft: 900,
    symbolEquipment: async () => {
      throw new Error('transient');
    },
    hexamatrix: async () => null,
  };
  await assert.rejects(collectSnapshotDaily(other, 'o', NOW, failing), /transient/);
  assert.equal(other.snapshots, undefined);
});

test('형식이 바뀐 응답은 그날 다시 안 부름', async () => {
  // 헥사 키는 있는데 값이 배열도 null 도 아님 = 정규화 실패
  const bad = fakeSource({ symbol: null, hexa: { character_hexa_core_equipment: 'x' } });
  const m2: { snapshots?: SnapshotLog } = {};
  assert.equal(await collectSnapshotDaily(m2, 'o', NOW, bad.source), 'bad_shape');
  assert.equal(await collectSnapshotDaily(m2, 'o', NOW + 60e3, bad.source), 'already');
  assert.equal(bad.calls.length, 2);
});

test('보관: 최근 35일과 처음 받은 하나', () => {
  const list: DaySnapshot[] = [];
  for (let i = 0; i < 60; i += 1) list.push({ d: new Date(Date.parse('2026-10-01') + i * 86400e3).toISOString().slice(0, 10), symbols: null, hexa: null });
  const kept = trimSnapshots(list, '2026-11-30');
  assert.equal(kept[0].d, '2026-10-01');
  assert.equal(kept.length, 1 + SNAPSHOT_KEEP_DAYS);
  assert.equal(kept[1].d, '2026-10-26');
});

test('withSnapshots 는 같은 날 점에만 붙이고 원본은 안 바꿈', () => {
  const member = {
    id: 'a',
    series: [{ d: '2026-12-16' }, { d: '2026-12-17' }, { d: '2026-12-18' }],
    snapshots: { list: [{ d: '2026-12-17', symbols: { regions: [] }, hexa: { cores: [], levelSum: 3 } }, { d: '2026-12-01', symbols: null, hexa: null }] },
  };
  const [out] = withSnapshots([member]);
  assert.equal((out.series[1] as { hexa?: { levelSum: number } }).hexa?.levelSum, 3);
  assert.equal('hexa' in out.series[0], false);
  assert.equal('hexa' in member.series[1], false);
  assert.equal(snapshotCount([member, { snapshots: undefined }]), 2);
});

test('basic 계정 필드: 접속, 해방, 전직 차수, 길드. 없으면 안 넣음', () => {
  assert.deepEqual(basicExtras({ access_flag: 'true', liberation_quest_clear: '2', character_class_level: '6', character_guild_name: null }), { acc: true, lib: 2, clv: 6, guild: '' });
  assert.deepEqual(basicExtras({ access_flag: 'false', liberation_quest_clear_flag: 'true', character_guild_name: '길드' }), { acc: false, lib: 1, guild: '길드' });
  assert.deepEqual(basicExtras({}), {});
});

test('시즌 첫날 카드: 스냅샷은 어제 날짜라도 첫 스냅샷과 마지막 스냅샷으로 심볼, 헥사 차이', () => {
  const sym = (lv: number) => ({ regions: [{ region: 'r', kind: 'arcane', level: lv, growth: 0, require: 10, max: 20 }] });
  const room = buildRoom({
    members: [
      {
        id: 'a',
        name: 'A',
        created: '2020-01-01',
        series: [
          { d: '2026-12-17', lv: 260, rate: 1, power: 100, union: 8000 },
          { d: '2026-12-18', lv: 260, rate: 5, power: 100, union: 8000, symbols: sym(10), hexa: { cores: [{ name: 'A', type: 't', level: 5 }], levelSum: 5 } },
          { d: '2026-12-19', lv: 260, rate: 9, power: 100, union: 8000, symbols: sym(12), hexa: { cores: [{ name: 'A', type: 't', level: 8 }], levelSum: 8 } },
          { d: '2026-12-20', lv: 261, rate: 1, power: 100, union: 8000, live: true },
        ],
      },
    ],
  });
  const card = thenNow(room.tracks[0], '2026-12-17', '2026-12-20')!;
  assert.equal(card.from.d, '2026-12-17');
  assert.equal(card.symbolDiff, 2);
  assert.equal(card.hexaDiff, 3);
  assert.equal(card.to.hexaLv, 8);
});

test('모의 방: 스냅샷을 붙이면 육각형 심볼, 헥사 축이 채워짐 (뉴비샛별 헥사만 없음)', () => {
  const room = JSON.parse(fs.readFileSync(path.join(root, 'demo-room.json'), 'utf8')) as { name: string; members: Array<{ id: string; name: string; series: Array<{ d: string; lv: number; rate: number | null; power: number | null; union: number | null }>; snapshots?: SnapshotLog }> };
  attachDemoSnapshots(room.members, path.join(root, 'demo-snapshot.json'));
  const bundle = deriveBundle({ ...room, members: withSnapshots(room.members) }, { seasonStart: DEMO_SEASON_START }) as unknown as {
    hexagon: { members: Array<{ memberId: string; today: Record<string, number | null> }> };
  };
  const byId = Object.fromEntries(bundle.hexagon.members.map((m) => [m.memberId, m.today]));
  for (const id of ['demo00000001', 'demo00000002', 'demo00000003', 'demo00000004']) {
    assert.notEqual(byId[id].symbol, null, `${id} symbol`);
    assert.notEqual(byId[id].hexa, null, `${id} hexa`);
  }
  assert.notEqual(byId.demo00000005.symbol, null);
  assert.equal(byId.demo00000005.hexa, null);
});
