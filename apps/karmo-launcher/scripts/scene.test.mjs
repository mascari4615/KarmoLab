// 무대 계산 시험 (화면 없이). node --test scripts/scene.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { SKIES, moonAt, skyAt, snowy, sunHeight } from '../ui/scene/hours.js';
import { Life } from '../ui/scene/life.js';
import { rigOf } from '../ui/scene/load.js';
import { COLS, POINTS, ROWS, build, curve, deform, folds, follow, patchOf, swing } from '../ui/scene/rig.js';
import { FULL_HOURS, corners, emblem, hoursFor, litStars, loops, nextStar } from '../ui/scene/stars.js';
import { Rope, wipe } from '../ui/scene/thread.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/** 거르기 없는 8비트 RGB PNG 만 (cv2 가 쓰는 꼴). 걸러진 줄도 풂 */
function pixels(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const w = v.getUint32(16);
  const h = v.getUint32(20);
  const ch = { 2: 3, 6: 4 }[bytes[25]];
  const parts = [];
  for (let at = 8; at < bytes.length; at += v.getUint32(at) + 12) if (String.fromCharCode(...bytes.subarray(at + 4, at + 8)) === 'IDAT') parts.push(bytes.subarray(at + 8, at + 8 + v.getUint32(at)));
  const raw = zlib.inflateSync(Buffer.concat(parts));
  const row = w * ch;
  const out = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const kind = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= ch ? out[y * row + x - ch] : 0;
      const b = y ? out[(y - 1) * row + x] : 0;
      const c = x >= ch && y ? out[(y - 1) * row + x - ch] : 0;
      const p = a + b - c;
      const near = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      out[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, a, b, (a + b) >> 1, near][kind];
    }
  }
  return { w, h, ch, out };
}
function rigFile(file) {
  const bytes = new Uint8Array(fs.readFileSync(file));
  const rig = rigOf(bytes);
  const { w, h, ch, out } = pixels(bytes);
  assert.equal(w, COLS + 1);
  assert.equal(h, ROWS + 1);
  const maps = new Float32Array(POINTS * 3);
  for (let i = 0; i < POINTS; i++) for (let k = 0; k < 3; k++) maps[i * 3 + k] = out[i * ch + k] / 255;
  return { rig, maps };
}
const dirs = [path.join(here, '../ui/rig'), ...(process.env.RIG_DIR ? [process.env.RIG_DIR] : [])];
const rigs = dirs.flatMap((d) => fs.readdirSync(d).filter((f) => (d === dirs[0] ? f.endsWith('.png') : f.endsWith('.rig.png'))).map((f) => path.join(d, f)));
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

test('해 높이: 서울 한겨울과 한여름 정오, 자정', () => {
  assert.ok(Math.abs(sunHeight(new Date(2026, 11, 22, 12, 32)) - 29) < 1.5);
  assert.ok(Math.abs(sunHeight(new Date(2026, 5, 21, 12, 32)) - 76) < 1.5);
  assert.ok(sunHeight(new Date(2026, 11, 22, 0, 32)) < -60);
});

test('하늘은 하루를 낮, 노을, 밤으로 이어 섞고 합은 늘 1', () => {
  const seen = new Set();
  let before = null;
  for (let m = 0; m < 1440; m++) {
    const s = skyAt('now', new Date(2026, 11, 24, 0, m));
    assert.ok(Math.abs(s.day + s.dusk + s.night - 1) < 1e-9);
    assert.ok(s.day >= 0 && s.dusk >= 0 && s.night >= 0);
    if (before) assert.ok(Math.abs(s.night - before.night) < 0.12, '1분 사이에 튀지 않음');
    before = s;
    seen.add(s.name);
  }
  assert.deepEqual([...seen].sort(), ['day', 'dusk', 'night']);
  assert.equal(skyAt('now', new Date(2026, 11, 24, 13, 0)).ink, 'dark');
  assert.equal(skyAt('now', new Date(2026, 11, 24, 23, 0)).ink, 'light');
  assert.equal(skyAt('day', new Date(2026, 11, 24, 23, 0)).day, 1);
  assert.equal(skyAt('system', new Date(), true).night, 1);
  assert.equal(skyAt('system', new Date(), false).day, 1);
  assert.deepEqual(Object.keys(SKIES), ['now', 'day', 'dusk', 'night', 'system']);
});

test('달은 실제 위상을 따르고 보름달은 밤에 뜸', () => {
  /* 천문 자료의 합삭과 보름 (UTC). 평균 달로 어림하므로 하루 안쪽이면 맞음 */
  const near = (phase, want) => Math.min(Math.abs(phase - want), 1 - Math.abs(phase - want)) < 1 / 29.5;
  for (const [when, want] of [['2026-08-12T17:37Z', 0], ['2026-08-28T04:18Z', 0.5], ['2026-12-17T05:43Z', 0.25], ['2026-12-24T01:28Z', 0.5], ['2027-01-07T20:24Z', 0]])
    assert.ok(near(moonAt(new Date(when)).phase, want), when + ' ' + moonAt(new Date(when)).phase);
  const at = (h) => moonAt(new Date(2026, 11, 24, h));
  assert.equal(at(23).up, 1);
  assert.equal(at(12).up, 0);
  assert.equal(skyAt('night', new Date(2026, 11, 24, 12)).moon.up, 1, '하늘을 골라 두면 늘 떠 있음');
});

test('눈은 겨울에만, 성탄에는 늘', () => {
  assert.ok(snowy(new Date(2026, 11, 25)));
  assert.ok(!snowy(new Date(2026, 6, 1)));
  const days = Array.from({ length: 59 }, (_, i) => snowy(new Date(2027, 0, 1 + i))).filter(Boolean).length;
  assert.ok(days > 8 && days < 32, `1월과 2월에 ${days}일`);
});

test('별자리: 테두리의 모서리가 별이 되고 차례대로 이어짐', () => {
  const w = 128;
  const a = new Uint8Array(w * w);
  for (let y = 20; y < 100; y++) for (let x = 30; x < 90; x++) a[y * w + x] = 255;
  for (let y = 50; y < 70; y++) for (let x = 50; x < 70; x++) a[y * w + x] = 0;
  assert.equal(loops(a, w, w).length, 2);
  const e = emblem(a, w, w);
  assert.equal(e.points.length, 8);
  assert.equal(e.lines.length, 8);
  assert.equal(corners([[0, 0], [5, 0.2], [10, 0], [10, 10], [0, 10]], 1).length, 4);
  assert.deepEqual(emblem(new Uint8Array(w * w), w, w), { points: [], lines: [] });
});

test('별은 쓴 시간만큼 켜지고 처음은 금방, 끝은 천천히', () => {
  assert.equal(litStars(0, 40), 0);
  assert.ok(hoursFor(1, 40) < 0.1);
  assert.equal(litStars(FULL_HOURS, 40), 40);
  assert.equal(litStars(9999, 40), 40);
  for (let k = 1; k <= 40; k++) assert.equal(litStars(hoursFor(k, 40), 40), k);
  assert.equal(nextStar(FULL_HOURS * 3600, 40), 0);
  const left = nextStar(3600, 40);
  assert.equal(litStars((3600 + left + 1) / 3600, 40), litStars(1, 40) + 1);
});

test('눈꺼풀 선은 찍은 점을 지나고 튀지 않음', () => {
  const f = curve([[0, 0], [1, 2], [2, 2], [3, 0]]);
  assert.equal(f(1), 2);
  for (let x = 0; x <= 3; x += 0.1) assert.ok(f(x) >= -1e-9 && f(x) <= 2 + 1e-9);
  const e = patchOf({ up: [[0, 0], [10, -8], [20, 0]], low: [[0, 0], [10, 6], [20, 0]], iris: [10, 0, 5] });
  assert.ok(Math.abs(e.open - 14) < 0.5);
});

test('붉은 실은 양 끝에 묶이고 늘어져도 끊기지 않음', () => {
  const r = new Rope();
  r.along([[500, 200], [420, 260], [300, 300]]);
  assert.deepEqual([r.x[0], r.y[0], Math.round(r.x[29]), Math.round(r.y[29])], [500, 200, 300, 300]);
  for (let i = 0; i < 600; i++) r.step(1 / 60, [500, 200], [300 - i * 0.3, 300], 500, Math.sin(i / 20));
  const n = r.size;
  assert.deepEqual([r.x[0], r.y[0]], [500, 200]);
  assert.ok(Math.abs(r.x[n - 1] - (300 - 599 * 0.3)) < 1e-6);
  let len = 0;
  let low = 0;
  for (let i = 1; i < n; i++) {
    len += Math.hypot(r.x[i] - r.x[i - 1], r.y[i] - r.y[i - 1]);
    low = Math.max(low, r.y[i]);
  }
  assert.ok(len < r.len * 1.15, `${len} ${r.len}`);
  assert.ok(low > 305, '가운데가 처짐');
  /* 놓으면 손끝 아래로 늘어짐 */
  for (let i = 0; i < 900; i++) r.step(1 / 60, [500, 200], null, 500, 0);
  assert.ok(Math.abs(r.x[n - 1] - 500) < 40 && r.y[n - 1] > 350);
  assert.ok([...r.x, ...r.y].every(Number.isFinite));
});

test('그림에 그려진 실만 지우고 나머지는 그대로', () => {
  const [w, h] = [60, 40];
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(x < 40 ? [40, 34, 48, 255] : [0, 0, 0, 0], (y * w + x) * 4);
  const red = (x, y) => d.set([200, 50, 70, 255], (y * w + x) * 4);
  for (let x = 0; x < w; x++) for (const k of [0, 1, 2]) red(x, 19 + k);
  /* 선에서 먼 붉은 점 (입술) 은 안 건드림 */
  red(10, 3);
  wipe(d, w, h, [[0, 20], [59, 20]]);
  assert.deepEqual([...d.slice((20 * w + 10) * 4, (20 * w + 10) * 4 + 4)], [40, 34, 48, 255]);
  assert.equal(d[(20 * w + 55) * 4 + 3], 0, '빈 곳은 다시 비움');
  assert.equal(d[(3 * w + 10) * 4], 200);
});

test('캐릭터의 버릇: 값이 한계 안에 있고, 깜박이고, 오래 두면 졸다가 깸', () => {
  const life = new Life(seeded(7));
  let blinks = 0;
  let was = 0;
  const run = (sec, opt) => {
    let pose;
    for (let i = 0; i < sec * 60; i++) {
      pose = life.step(1 / 60, typeof opt === 'function' ? opt(i / 60) : opt);
      for (const k of ['yaw', 'pitch', 'roll', 'breath', 'bend', 'px', 'py', 'gx', 'gy', 'smile', 'hush']) assert.ok(Number.isFinite(pose[k]), k);
      assert.ok(Math.abs(pose.yaw) <= 0.15 && Math.abs(pose.pitch) < 0.2 && Math.abs(pose.gx) <= 7 && Math.abs(pose.gy) <= 5);
      assert.ok(pose.shut[0] >= 0 && pose.shut[0] <= 1);
      if (pose.shut[0] > 0.9 && was <= 0.9) blinks++;
      was = pose.shut[0];
    }
    return pose;
  };
  const left = run(3, { see: { x: -2, y: 0 }, moved: 0 });
  const right = run(3, { see: { x: 2, y: 0 }, moved: 0 });
  assert.ok(left.yaw < -0.05 && right.yaw > 0.05, '고개가 마우스를 따라감');
  blinks = 0;
  run(60, { idle: 10 });
  assert.ok(blinks > 6 && blinks < 40, `1분에 ${blinks}번`);
  assert.ok(run(20, { idle: 400 }).shut[0] > 0.4, '졺');
  assert.ok(life.doze > 0.9);
  run(3, { idle: 0 });
  assert.ok(life.doze < 0.01, '깸');
  life.speak(1);
  let open = 0;
  for (let i = 0; i < 60; i++) open = Math.max(open, life.step(1 / 60, {}).hush);
  assert.ok(open > 0.3, '말할 때 입이 움직임');
});

for (const file of rigs) {
  const name = path.basename(file, '.png');
  test(`움직임 자료 ${name}: 고개와 숨에서 안 접히고 바람과 몸짓에서 조금만`, () => {
    const { rig, maps } = rigFile(file);
    const mesh = build(rig, maps);
    const pose = { yaw: 0, pitch: 0, roll: 0, breath: 0, bend: 0, px: 0, py: 0 };
    deform(mesh, pose);
    assert.ok(mesh.out.every((v, i) => Math.abs(v - (i % 2 ? mesh.py[i >> 1] : mesh.px[i >> 1])) < 1e-3), '가만히 있으면 원본 그대로');
    for (const p of [{ yaw: -0.13 }, { yaw: 0.13 }, { pitch: -0.08 }, { pitch: 0.08 }, { roll: -0.04 }, { roll: 0.04 }, { breath: 9 }, { bend: 0.01 }, { px: 5, py: 3 }]) {
      swing(mesh, { ...pose, ...p }, 0, 1e-6, 0);
      deform(mesh, { ...pose, ...p });
      const bad = folds(mesh);
      assert.equal(bad.length, 0, `${JSON.stringify(p)} 접힘 ${bad.length}칸 ${JSON.stringify(bad.slice(0, 4))}`);
    }
    /* 실제 버릇 그대로 40초. 마우스를 휘젓고, 말하고, 앱을 바꿔 바람을 맞음 */
    const life = new Life(seeded(11));
    let most = 0;
    let sum = 0;
    let n = 0;
    for (let i = 0; i < 40 * 30; i++) {
      const t = i / 30;
      if (i % 300 === 0) life.start(1);
      if (i % 450 === 200) life.shake();
      const now = life.step(1 / 30, { see: { x: 2 * Math.sin(t * 1.3), y: Math.cos(t * 0.9) }, moved: 0 });
      swing(mesh, now, t, 1 / 30, 0.9, i % 300 < 10 ? 5 * Math.exp(-(i % 300) / 5) : 0);
      if (i % 5) continue;
      deform(mesh, now);
      const bad = folds(mesh).length;
      most = Math.max(most, bad);
      sum += bad;
      n++;
    }
    if (process.env.FOLDS) console.log(name.padEnd(28), '가장 많이', most, '평균', (sum / n).toFixed(1));
    assert.ok(sum / n < 6 && most < 90, `가장 많이 ${most}칸, 평균 ${(sum / n).toFixed(1)}칸`);
    const [x, y] = follow(mesh, rig.head.c[0], rig.head.c[1]);
    assert.ok(Math.abs(x - rig.head.c[0]) < 90 && Math.abs(y - rig.head.c[1]) < 90);
  });
}
