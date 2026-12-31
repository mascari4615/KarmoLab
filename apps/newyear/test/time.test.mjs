import test from 'node:test';
import assert from 'node:assert/strict';
import { targetFor, leadSeconds, departAt, expectedPos, parts, clockOffset, bestOffset, byDeparture, spanText, countText, CELEBRATE_MS, slotAt, slotMoment, sceneIndex, BEAT_MS, BEAT_AFTER_MS, showSlot, faceText, nearestNewYear, SHOW_MS, FINALE_MS, utcText } from '../src/lib/time.mjs';
import { SCENES } from '../src/scenes.mjs';

const at = (...args) => new Date(...args).getTime();

test('연말에는 다음 해 1월 1일 0시를 가리킨다', () => {
  const t = targetFor(at(2026, 11, 24, 15, 0, 0));
  assert.equal(t.year, 2027);
  assert.equal(t.at, at(2027, 0, 1));
});

test('자정 뒤 한 시간은 방금 지난 자정을, 그 뒤에는 다음 해를 가리킨다', () => {
  const midnight = at(2027, 0, 1);
  assert.equal(targetFor(midnight).at, midnight);
  assert.equal(targetFor(midnight + CELEBRATE_MS - 1).year, 2027);
  assert.equal(targetFor(midnight + CELEBRATE_MS).year, 2028);
  assert.equal(targetFor(midnight - 1).year, 2027);
});

test('출발 시각에 틀면 자정에 hit 이 온다', () => {
  const target = at(2027, 0, 1);
  const scene = { hit: 73.5, from: 10 };
  const depart = departAt(target, scene);
  assert.equal(target - depart, 63500);
  assert.equal(expectedPos(target, depart, scene), 10);
  assert.equal(expectedPos(target, target, scene), 73.5);
});

test('일찍으로 옮기면 출발과 자정의 자리가 같이 당겨진다', () => {
  const target = at(2027, 0, 1);
  const scene = { hit: 20 };
  assert.equal(departAt(target, scene, 0.3), target - 20300);
  assert.ok(Math.abs(expectedPos(target, target, scene, 0.3) - 20.3) < 1e-9);
});

test('남은 시간을 나눈다', () => {
  assert.deepEqual(parts(((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000 + 678), { days: 2, hours: 3, minutes: 4, seconds: 5, tenths: 6, totalSeconds: 183845 });
  assert.equal(parts(-5).totalSeconds, 0);
  assert.equal(spanText(77), '1:17');
});

test('시계 차는 왕복이 가장 짧은 표본에서 고른다', () => {
  assert.equal(clockOffset(1000, 1600, 1200), 500);
  const best = bestOffset([
    { sent: 0, received: 400, server: 1200 },
    { sent: 1000, received: 1040, server: 2020 },
  ]);
  assert.equal(best.trip, 40);
  assert.equal(best.offset, 1000);
  assert.equal(bestOffset([]), null);
});

test('시각표는 일찍 떠나는 장면부터', () => {
  const sorted = byDeparture([{ id: 'a', hit: 10 }, { id: 'b', hit: 200, from: 100 }, { id: 'c', hit: 150 }]);
  assert.deepEqual(sorted.map((s) => s.id), ['c', 'b', 'a']);
});

test('남은 시간은 짧아지다가 자정 직전 1 로 끝난다', () => {
  assert.equal(countText(181 * 3600e3 + 14 * 60e3 + 40e3), '181:14:40');
  assert.equal(countText(5 * 60e3 + 7e3), '5:07');
  assert.equal(countText(59.2e3), '1:00');
  assert.equal(countText(10e3), '10');
  assert.equal(countText(1), '1');
});

test('장면 목록의 모양', () => {
  const ids = new Set();
  for (const s of SCENES) {
    assert.match(s.id, /^[a-z0-9-]+$/, s.id);
    assert.ok(!ids.has(s.id), `겹치는 id ${s.id}`);
    ids.add(s.id);
    assert.match(s.videoId, /^[\w-]{11}$/, s.id);
    assert.ok(s.channel, `${s.id} 올린 채널`);
    assert.doesNotMatch(s.title + (s.work || ''), /[가-힣]/, `${s.id} 이름은 영어`);
    assert.ok(s.title && s.moment, `${s.id} 글`);
    assert.ok(Number.isFinite(s.hit) && s.hit > 0, `${s.id} hit`);
    assert.ok((s.from || 0) < s.hit, `${s.id} from 은 hit 보다 앞`);
    assert.ok(['frame', 'audio', 'caption', 'lyric', 'user'].includes(s.measured), `${s.id} 잰 방법`);
    for (const text of [s.title, s.moment, s.work || '']) assert.doesNotMatch(text, /[\u2014\u00b7\u201c\u201d\u300e\u300f]/, `${s.id} 문장부호`);
  }
});

const NEW_YEAR = at(2027, 0, 1); // 이 기기 시간대의 0시

test('어느 시간대든 자기 자정에 첫 장면이 나온다', () => {
  const before = Intl.DateTimeFormat().resolvedOptions().timeZone;
  for (const zone of ['Asia/Seoul', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Kathmandu', 'Pacific/Kiritimati']) {
    process.env.TZ = zone;
    const midnight = new Date(2027, 0, 1).getTime();
    assert.equal(nearestNewYear(midnight - 60000), midnight, zone);
    assert.equal(nearestNewYear(midnight + 60000), midnight, zone);
    assert.equal(slotMoment(showSlot(midnight)), midnight, zone);
    assert.equal(sceneIndex(showSlot(midnight), SCENES.length), 0, zone);
    assert.equal(showSlot(midnight - SHOW_MS - 20000), null, zone);
  }
  process.env.TZ = before;
});

test('새해 자정에 첫 장면의 순간이 온다', () => {
  const slot = slotAt(NEW_YEAR);
  assert.equal(slotMoment(slot), NEW_YEAR);
  assert.equal(sceneIndex(slot, SCENES.length), 0);
  assert.equal(slotAt(NEW_YEAR - BEAT_MS + BEAT_AFTER_MS + 1), slot);
  assert.equal(slotAt(NEW_YEAR + BEAT_AFTER_MS), slot);
  assert.equal(slotAt(NEW_YEAR + BEAT_AFTER_MS + 1), slot + 1);
});

test('장면이 돌아가며 다 나오고 이어서 같은 것이 나오지 않는다', () => {
  const seen = new Set();
  const from = slotAt(NEW_YEAR) - 500;
  for (let i = 0; i < SCENES.length; i += 1) {
    seen.add(sceneIndex(from + i, SCENES.length));
    assert.notEqual(sceneIndex(from + i, SCENES.length), sceneIndex(from + i + 1, SCENES.length));
  }
  assert.equal(seen.size, SCENES.length - 1);
});

test('자정 장면은 자정에만 나온다', () => {
  const last = slotAt(NEW_YEAR);
  for (const skip of [() => false, (i) => i === 8, (i) => i > 1]) {
    for (let i = 1; i <= SHOW_MS / BEAT_MS; i += 1) assert.notEqual(sceneIndex(last - i, SCENES.length, skip), 0, String(i));
    assert.equal(sceneIndex(last, SCENES.length, skip), 0);
  }
});

test('못 트는 장면은 다른 장면이 대신한다', () => {
  const slot = slotAt(NEW_YEAR) - 3;
  assert.equal(sceneIndex(slot, 10), 3);
  assert.equal(sceneIndex(slot, 10, (i) => i === 3), 8);
  assert.equal(sceneIndex(slot, 10, () => true), 3);
});

test('차례가 오면 모든 장면이 기다림 없이 돈다', () => {
  const last = slotAt(NEW_YEAR);
  const leadOf = (slot) => leadSeconds(SCENES[sceneIndex(slot, SCENES.length)]);
  let shown = null;
  for (let t = NEW_YEAR - SHOW_MS; t < NEW_YEAR; t += 100) {
    const slot = showSlot(t, leadSeconds(SCENES[0]), leadOf);
    assert.ok(shown === null || slot === shown || slot === shown + 1);
    shown = slot;
    // 보이는 장면은 이미 시작한 것
    assert.ok(t >= slotMoment(slot) - leadOf(slot) * 1000 - 1e-6, String(slot));
  }
  assert.equal(shown, last);
  // 앞이 5초뿐인 장면은 5초 전에 들어옴
  const short = (slot) => (slot === last - 3 ? 5 : 40);
  assert.equal(showSlot(slotMoment(last - 3) - 5001, 20, short), last - 4);
  assert.equal(showSlot(slotMoment(last - 3) - 5000, 20, short), last - 3);
});

test('평소에는 멈춰 있고 자정 30분 전부터 이어지다 자정 장면에서 멈춘다', () => {
  const last = slotAt(NEW_YEAR);
  assert.equal(showSlot(NEW_YEAR - 7 * 86400e3), null);
  assert.equal(showSlot(NEW_YEAR - SHOW_MS - 20000), null);
  assert.equal(showSlot(NEW_YEAR - SHOW_MS), last - 60);
  assert.equal(showSlot(NEW_YEAR), last);
  assert.equal(showSlot(NEW_YEAR + FINALE_MS - 1), last);
  assert.equal(showSlot(NEW_YEAR + FINALE_MS), null);
});

test('자정 장면은 처음부터 나오고, 앞 장면의 순간을 자르지 않는다', () => {
  const last = slotAt(NEW_YEAR);
  assert.equal(showSlot(NEW_YEAR - 20000, 20.55), last);
  assert.equal(showSlot(NEW_YEAR - 21000, 20.55), last - 1);
  assert.equal(showSlot(NEW_YEAR - 200000, 200), last);
  for (const s of SCENES) {
    const lead = s.hit - (s.from || 0);
    const before = showSlot(NEW_YEAR - lead * 1000 - 1, lead);
    assert.ok(before < last && slotMoment(before) + 3000 <= NEW_YEAR - lead * 1000, s.id);
  }
});

test('숫자는 고른 대로, 마지막 1분은 초를 센다', () => {
  const target = { done: '2027', at: at(2027, 0, 1) };
  const noon = at(2026, 11, 24, 12, 5, 9);
  assert.equal(faceText('clock', noon, target), '12:05:09');
  assert.equal(faceText('left', noon, target), '179:54:51');
  for (const mode of ['left', 'clock']) {
    assert.equal(faceText(mode, target.at - 10000, target), '10');
    assert.equal(faceText(mode, target.at, target), '2027');
  }
  assert.equal(faceText('clock', target.at + 61000, target), '00:01:01');
});

test('시간대를 UTC 와의 차이로 적는다', () => {
  for (const [offset, text] of [[-540, 'UTC+9'], [300, 'UTC-5'], [0, 'UTC+0'], [-330, 'UTC+5:30'], [210, 'UTC-3:30']]) assert.equal(utcText(offset), text);
});
