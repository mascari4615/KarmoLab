import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectEquipmentDaily, attachDemoEquipment, equipmentView, equipNewsInputs, nexonEquipmentSource, EQUIP_RESERVE_CALLS, type EquipmentSource } from './equipment.ts';
import { NexonMapleClient } from './nexon.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures');
const raw = JSON.parse(fs.readFileSync(path.join(root, 'equipment', 'b.json'), 'utf8'));
// 2026-12-18 10:00 KST
const NOW = Date.parse('2026-12-18T01:00:00Z');

function fakeSource(body: unknown, callsLeft = 900) {
  const calls: Array<[string, string]> = [];
  const source: EquipmentSource = {
    callsLeft,
    async itemEquipment(ocid, date) {
      calls.push([ocid, date]);
      return body;
    },
  };
  return { source, calls };
}

test('하루 1회: 그날 첫 갱신만 부르고 어제 날짜로 저장', async () => {
  const member: { name: string; equipment?: import('../derive/equipment-news.ts').EquipmentLog } = { name: '친구B' };
  const { source, calls } = fakeSource(raw);
  assert.equal(await collectEquipmentDaily(member, 'ocid1', NOW, source), 'saved');
  assert.equal(await collectEquipmentDaily(member, 'ocid1', NOW + 3 * 3600e3, source), 'already');
  assert.deepEqual(calls, [['ocid1', '2026-12-17']]);
  assert.equal(member.equipment?.fetchedOn, '2026-12-18');
  assert.equal(member.equipment?.full[0].d, '2026-12-17');
  // 다음 날 다시 부름
  assert.equal(await collectEquipmentDaily(member, 'ocid1', NOW + 86400e3, source), 'saved');
  assert.equal(calls.length, 2);
  assert.equal(member.equipment?.full.length, 2);
});

test('새벽 2시 전과 예산 부족은 안 부르고 표시도 안 남김', async () => {
  const member: { name: string; equipment?: import('../derive/equipment-news.ts').EquipmentLog } = { name: 'X' };
  const early = fakeSource(raw);
  // 01:30 KST
  assert.equal(await collectEquipmentDaily(member, 'o', Date.parse('2026-12-17T16:30:00Z'), early.source), 'too_early');
  const poor = fakeSource(raw, EQUIP_RESERVE_CALLS - 1);
  assert.equal(await collectEquipmentDaily(member, 'o', NOW, poor.source), 'low_budget');
  assert.equal(early.calls.length + poor.calls.length, 0);
  assert.equal(member.equipment, undefined);
});

test('빈 응답은 그날 3번까지 다시 시도, 그다음 포기. 예산 오류는 표시 안 남김', async () => {
  const member: { name: string; equipment?: import('../derive/equipment-news.ts').EquipmentLog } = { name: 'X' };
  const empty = fakeSource(null);
  assert.equal(await collectEquipmentDaily(member, 'o', NOW, empty.source), 'retry');
  assert.equal(await collectEquipmentDaily(member, 'o', NOW + 60e3, empty.source), 'retry');
  assert.equal(await collectEquipmentDaily(member, 'o', NOW + 120e3, empty.source), 'empty');
  assert.equal(await collectEquipmentDaily(member, 'o', NOW + 180e3, empty.source), 'already');
  assert.equal(empty.calls.length, 3);
  assert.equal(member.equipment?.fetchedOn, '2026-12-18');
  // 다음 날은 횟수 새로
  assert.equal(await collectEquipmentDaily(member, 'o', NOW + 86400e3, fakeSource(raw).source), 'saved');
  const other: typeof member = { name: 'Y' };
  const failing: EquipmentSource = { callsLeft: 900, itemEquipment: async () => { throw new Error('budget'); } };
  await assert.rejects(collectEquipmentDaily(other, 'o', NOW, failing), /budget/);
  assert.equal(other.equipment, undefined);
});

test('받은 응답을 못 읽으면 그날은 다시 부르지 않음', async () => {
  const member: { name: string; equipment?: import('../derive/equipment-news.ts').EquipmentLog } = { name: 'X' };
  const broken = fakeSource({ item_equipment: [null] });
  await assert.rejects(collectEquipmentDaily(member, 'o', NOW, broken.source));
  assert.equal(member.equipment?.fetchedOn, '2026-12-18');
  assert.equal(await collectEquipmentDaily(member, 'o', NOW + 60e3, broken.source), 'already');
});

test('방 응답용으로 줄인 장비 기록: 소식, 카드, 그마 세팅과 견준 값만', () => {
  const member: { name: string; equipment?: import('../derive/equipment-news.ts').EquipmentLog } = { name: 'X' };
  return collectEquipmentDaily(member, 'o', NOW, fakeSource(raw).source).then(() => {
    assert.deepEqual(Object.keys(equipmentView(member.equipment)!).sort(), ['card', 'goal', 'news']);
    // 저장본은 그대로 (goal 은 응답에만)
    assert.equal('goal' in member.equipment!, false);
    assert.equal(equipmentView(undefined), undefined);
  });
});

test('넥슨 어댑터: 클라이언트를 거쳐 하루 예산을 같이 씀', async () => {
  const urls: string[] = [];
  const client = new NexonMapleClient('test-key', async (url) => {
    urls.push(url);
    return { status: 200, json: async () => raw };
  }, 0, 10);
  const source = nexonEquipmentSource(client);
  assert.equal(source.callsLeft, 10);
  const body = await source.itemEquipment('ocid9', '2026-12-17');
  assert.ok(Array.isArray((body as { item_equipment: unknown[] }).item_equipment));
  assert.match(urls[0], /\/character\/item-equipment\?ocid=ocid9&date=2026-12-17$/);
  assert.equal(source.callsLeft, 9);
});

test('모의 방 장비: 파괴 추정, 22성, 레전드리, 추옵, 재설정 하락 소식이 있다', () => {
  const room = JSON.parse(fs.readFileSync(path.join(root, 'demo-room.json'), 'utf8')) as { members: Array<{ id: string; name: string; equipment?: Pick<import('../derive/equipment-news.ts').EquipmentLog, 'news' | 'card'> }> };
  attachDemoEquipment(room.members, path.join(root, 'demo-equipment.json'));
  const news = room.members.flatMap((m) => m.equipment?.news ?? []);
  const kinds = new Set(news.map((n) => n.kind));
  for (const k of ['destroy_suspect', 'star_up', 'pot_grade_up', 'flame_change', 'pot_reset', 'replace_up', 'add_grade_up']) assert.ok(kinds.has(k as never), k);
  assert.ok(news.some((n) => n.text.includes('22성')));
  assert.ok(news.some((n) => n.text.includes('레전드리 달성')));
  const byName = Object.fromEntries(room.members.map((m) => [m.name, m.equipment]));
  assert.equal(byName['잠수함']?.news.length, 0, '변화 없는 멤버');
  assert.equal(byName['오늘시작']?.news.length, 0, '한 장뿐');
  assert.ok(byName['오늘시작']?.card, '카드는 있음');
  for (const m of room.members) assert.ok(m.equipment, m.name);
});

test('모의 장비 파일이 없거나 깨져도 방은 그대로', () => {
  const members: Array<{ id: string; name: string; equipment?: unknown }> = [{ id: 'demo00000001', name: 'A' }];
  attachDemoEquipment(members, path.join(root, 'no-such-file.json'));
  assert.equal(members[0].equipment, undefined);
  const broken = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-eq-')), 'demo-equipment.json');
  fs.writeFileSync(broken, '{');
  attachDemoEquipment(members, broken);
  assert.equal(members[0].equipment, undefined);
});

test('방별 몫: 어댑터가 meter 를 쓰고, 몫이 다하면 장비를 건너뜀', async () => {
  let spent = 0;
  const client = new NexonMapleClient('test-key', async () => ({ status: 200, json: async () => raw }), 0, 900);
  const source = nexonEquipmentSource(client, { spend: () => { spent += 1; } }, () => 5 - spent);
  const member: { name: string; equipment?: import('../derive/equipment-news.ts').EquipmentLog } = { name: 'X' };
  assert.equal(source.roomLeft, 5);
  assert.equal(await collectEquipmentDaily(member, 'o', NOW, source), 'saved');
  assert.equal(spent, 1);
  const empty = nexonEquipmentSource(client, { spend: () => {} }, () => 0);
  assert.equal(await collectEquipmentDaily({ name: 'Y' }, 'o', NOW, empty), 'low_budget');
});

test('장비 소식을 방 소식 피드 입력으로 (숨긴 멤버 제외)', () => {
  const news = [{ d: '2026-12-17', text: 'A 무기 22성', score: 100, kind: 'star_up' as const, slot: '무기' }];
  const out = equipNewsInputs([{ id: 'a', equipment: { news } }, { id: 'b', hidden: true, equipment: { news } }, { id: 'c' }]);
  assert.deepEqual(out, [{ d: '2026-12-17', memberId: 'a', line: { text: 'A 무기 22성', score: 100, kind: 'star_up' } }]);
});
