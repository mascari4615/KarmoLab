import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEquipment, parseOptionLine, fingerprintOf, type NormEquipment } from './items.ts';
import { addSnapshot, compactSnap, expandSnap, emptyLog, shiftDay, FULL_KEEP, NEWS_KEEP_DAYS } from './equipment-news.ts';

const fx = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'equipment');
const real = (t: string): NormEquipment => parseEquipment(JSON.parse(fs.readFileSync(path.join(fx, `${t}.json`), 'utf8')));
const edit = (e: NormEquipment, slot: string, fn: (it: NormEquipment['current'][string]) => void): NormEquipment => {
  const next = structuredClone(e);
  fn(next.current[slot]);
  next.current[slot].fingerprint = fingerprintOf(next.current[slot]);
  next.presets = {};
  return next;
};
const noPresets = (e: NormEquipment): NormEquipment => ({ ...structuredClone(e), presets: {} });

test('스냅샷 줄이기와 되살리기: 지문이 그대로, 프리셋끼리 같은 장비는 한 번만 저장', () => {
  const e = real('a');
  const s = compactSnap(e, '2026-12-17');
  const slotRefs = Object.keys(e.current).length + Object.values(e.presets).reduce((n, m) => n + Object.keys(m).length, 0);
  assert.ok(s.items.length < slotRefs / 2, `중복 제거 ${s.items.length} / ${slotRefs}`);
  const back = expandSnap(JSON.parse(JSON.stringify(s)));
  for (const [slot, it] of Object.entries(e.current)) assert.equal(back.current[slot].fingerprint, it.fingerprint, slot);
  assert.deepEqual(Object.keys(back.presets).sort(), Object.keys(e.presets).sort());
});

test('첫 스냅샷은 소식 없음, 카드만', () => {
  const log = addSnapshot(undefined, real('b'), '2026-12-16', '친구B');
  assert.equal(log.news.length, 0);
  assert.equal(log.full.length, 1);
  assert.equal(log.card?.d, '2026-12-16');
  assert.equal(log.card?.slots[0].slot, '무기', '카드는 무기부터');
  assert.ok(log.card!.slots.find((s) => s.slot === '모자')!.potLabels.includes('주스탯 12%'), '느슨한 에픽 12% 판정');
});

test('어제 대비 소식이 쌓이고 놀림이 붙는다, 전체 스냅샷은 이틀치만', () => {
  const d0 = noPresets(real('a'));
  let log = addSnapshot(emptyLog(), d0, '2026-12-14', '친구A');
  const d1 = edit(d0, '무기', (it) => { it.star = 22; });
  log = addSnapshot(log, d1, '2026-12-15', '친구A');
  assert.deepEqual(log.news.map((n) => [n.text, n.score, n.tease]), [['친구A 무기 22성', 100, '22성 이상']]);
  const d2 = edit(d1, '모자', (it) => { it.star = 3; it.pot = [parseOptionLine('INT +3%')!]; it.flame = { int: 10 }; });
  log = addSnapshot(log, d2, '2026-12-16', '친구A');
  const boom = log.news.find((n) => n.d === '2026-12-16')!;
  assert.equal(boom.kind, 'destroy_suspect');
  assert.match(boom.text, /파괴 추정/);
  assert.ok(boom.tease);
  assert.equal(log.full.length, FULL_KEEP);
  assert.deepEqual(log.full.map((s) => s.d), ['2026-12-15', '2026-12-16']);
  assert.equal(log.history.length, 3, '바뀐 날마다 요약');
});

test('같은 날을 다시 넣으면 그날 소식을 다시 계산 (중복 없음)', () => {
  const d0 = noPresets(real('c'));
  let log = addSnapshot(undefined, d0, '2026-12-14', 'C');
  const d1 = edit(d0, '장갑', (it) => { it.star = 18; });
  log = addSnapshot(log, d1, '2026-12-15', 'C');
  log = addSnapshot(log, d1, '2026-12-15', 'C');
  assert.equal(log.news.length, 1);
  assert.equal(log.news[0].text, 'C 장갑 18성');
});

test('변화 없는 날은 요약을 안 쌓고 소식도 없음', () => {
  const d0 = noPresets(real('c'));
  let log = addSnapshot(undefined, d0, '2026-12-10', 'C');
  log = addSnapshot(log, d0, '2026-12-11', 'C');
  log = addSnapshot(log, d0, '2026-12-12', 'C');
  assert.equal(log.history.length, 1);
  assert.equal(log.news.length, 0);
  assert.equal(log.card?.d, '2026-12-12');
});

test('옛 날짜가 늦게 들어오면 요약만 넣고 카드와 소식은 그대로', () => {
  const d0 = noPresets(real('c'));
  let log = addSnapshot(undefined, d0, '2026-12-15', 'C');
  log = addSnapshot(log, edit(d0, '신발', (it) => { it.star = 10; }), '2026-12-10', 'C');
  assert.equal(log.card?.d, '2026-12-15');
  assert.equal(log.full.length, 1);
  assert.deepEqual(log.history.map((h) => h.d), ['2026-12-10', '2026-12-15']);
});

test('오래된 소식은 30일 뒤 지움', () => {
  const d0 = noPresets(real('c'));
  let log = addSnapshot(undefined, d0, '2026-11-01', 'C');
  log = addSnapshot(log, edit(d0, '장갑', (it) => { it.star = 18; }), '2026-11-02', 'C');
  assert.equal(log.news.length, 1);
  log = addSnapshot(log, edit(d0, '장갑', (it) => { it.star = 18; }), shiftDay('2026-11-02', NEWS_KEEP_DAYS), 'C');
  assert.equal(log.news.length, 0);
});

test('shiftDay', () => {
  assert.equal(shiftDay('2026-12-01', -1), '2026-11-30');
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
});
