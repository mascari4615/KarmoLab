import test from 'node:test';
import assert from 'node:assert/strict';
import { targetFor, departAt, expectedPos, parts, clockOffset, bestOffset, byDeparture, spanText, countText, CELEBRATE_MS } from '../src/lib/time.mjs';
import { parseVideoId, parseMoment, sceneFromHash, hashForScene } from '../src/lib/custom.mjs';
import { SCENES, KIND_LABEL } from '../src/scenes.mjs';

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

test('유튜브 주소에서 영상을 뽑는다', () => {
  assert.equal(parseVideoId('https://www.youtube.com/watch?v=WKGs20VchQs&t=3s'), 'WKGs20VchQs');
  assert.equal(parseVideoId('https://youtu.be/WKGs20VchQs?si=abc'), 'WKGs20VchQs');
  assert.equal(parseVideoId('https://www.youtube.com/shorts/WKGs20VchQs'), 'WKGs20VchQs');
  assert.equal(parseVideoId('WKGs20VchQs'), 'WKGs20VchQs');
  assert.equal(parseVideoId('https://example.com/'), null);
});

test('순간을 초로 읽는다', () => {
  assert.equal(parseMoment('1:17'), 77);
  assert.equal(parseMoment('1:17.5'), 77.5);
  assert.equal(parseMoment('77.5'), 77.5);
  assert.equal(parseMoment('1:02:03'), 3723);
  assert.equal(parseMoment('abc'), null);
  assert.equal(parseMoment(''), null);
});

test('유튜브가 아닌 주소와 60 넘는 초 자리는 받지 않는다', () => {
  assert.equal(parseVideoId('https://example.com/?v=12345678901'), null);
  assert.equal(parseVideoId('youtube.com/watch?v=WKGs20VchQs'), 'WKGs20VchQs');
  assert.equal(parseVideoId('https://www.youtube.com/v/WKGs20VchQs'), 'WKGs20VchQs');
  assert.equal(parseMoment('1:75'), null);
  assert.equal(parseMoment('1:17'), 77);
});

test('@ 가 %40 으로 바뀐 공유 주소도 같은 장면으로 열린다', () => {
  assert.equal(sceneFromHash('#v=WKGs20VchQs%4020.5').hit, 20.5);
  assert.equal(sceneFromHash('#v=WKGs20VchQs@20.5').id, sceneFromHash('#v=WKGs20VchQs%4020.5').id);
});

test('내 영상은 주소 조각으로 오가도 같은 장면', () => {
  const scene = sceneFromHash('#v=WKGs20VchQs@77.5');
  assert.equal(scene.videoId, 'WKGs20VchQs');
  assert.equal(scene.hit, 77.5);
  assert.equal(scene.kind, 'mine');
  assert.equal(hashForScene(scene), '#v=WKGs20VchQs@77.5');
  assert.equal(sceneFromHash('#arrivederci'), null);
  assert.equal(hashForScene({ id: 'arrivederci', kind: 'anime' }), '#arrivederci');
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
    assert.ok(KIND_LABEL[s.kind] && s.kind !== 'mine', `${s.id} 갈래`);
    assert.ok(s.title && s.moment, `${s.id} 글`);
    assert.ok(Number.isFinite(s.hit) && s.hit > 0, `${s.id} hit`);
    assert.ok((s.from || 0) < s.hit, `${s.id} from 은 hit 보다 앞`);
    assert.ok(['frame', 'audio', 'caption', 'lyric'].includes(s.measured), `${s.id} 잰 방법`);
    for (const text of [s.title, s.moment, s.work || '']) assert.doesNotMatch(text, /[\u2014\u00b7\u201c\u201d\u300e\u300f]/, `${s.id} 문장부호`);
  }
});

test('화면들은 30초마다 다 같이 순간을 맞고 자정이 그 박자 위에 있다', async () => {
  const { beatFor, BEAT_MS, BEAT_AFTER_MS, AFTERGLOW_MS } = await import('../src/lib/time.mjs');
  const { SCENES } = await import('../src/scenes.mjs');
  const eve = new Date(2027, 0, 1).getTime();
  assert.equal(eve % BEAT_MS, 0);
  assert.equal(beatFor(eve - 10000), eve);
  assert.equal(beatFor(eve + AFTERGLOW_MS - 1), eve);
  assert.equal(beatFor(eve - BEAT_MS + 1000), eve - BEAT_MS);
  // 가장 앞이 짧은 장면도 쉬지 않고 돈다
  for (const s of SCENES) assert.ok(s.hit - (s.from || 0) >= (BEAT_MS - BEAT_AFTER_MS) / 1000, s.id);
});
