import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENES } from '../src/scenes.mjs';
import { slots, mineSlots, boundsOf, toScreen, toMap, zoomAt, clamp, fit, distanceTo, inView } from '../src/lib/map.mjs';

const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ${b}`);

test('장면마다 자리가 있고 겹치지 않는다', () => {
  const all = [...slots(SCENES.length), ...mineSlots(6, SCENES.length)];
  assert.equal(all.length, SCENES.length + 6);
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(apart(a, b))));
});

test('내 영상을 넣어도 모두의 자리는 그대로', () => {
  const b = boundsOf(slots(SCENES.length));
  for (const m of mineSlots(5, SCENES.length)) assert.ok(m.y > b.y + b.h);
});

test('창 크기와 배율이 달라도 같은 맵 자리를 가리킨다', () => {
  const p = { x: 321, y: -654 };
  for (const [cam, view] of [[{ x: 10, y: 20, z: 0.3 }, { w: 1440, h: 800 }], [{ x: -900, y: 5, z: 1.7 }, { w: 390, h: 700 }]]) {
    const back = toMap(cam, view, toScreen(cam, view, p));
    near(back.x, p.x);
    near(back.y, p.y);
  }
});

test('확대할 때 커서 아래 자리가 그대로 붙어 있다', () => {
  const view = { w: 1000, h: 600 };
  const cam = { x: 100, y: 50, z: 0.5 };
  const at = { x: 830, y: 90 };
  const next = zoomAt(cam, view, at, 1.1);
  near(toMap(next, view, at).x, toMap(cam, view, at).x);
  near(toMap(next, view, at).y, toMap(cam, view, at).y);
});

test('맵 밖으로 나가거나 끝없이 확대되지 않는다', () => {
  const b = boundsOf(slots(30));
  const view = { w: 1440, h: 800 };
  const far = clamp({ x: 1e6, y: -1e6, z: 0.0001 }, view, b);
  assert.equal(far.x, b.x + b.w);
  assert.equal(far.y, b.y);
  assert.ok(b.w * far.z <= view.w && b.h * far.z <= view.h);
  assert.ok(clamp({ x: 0, y: 0, z: 99 }, view, b).z < 5);
});

test('전체를 보면 다 보이고, 다가가면 옆 화면 몇 개만 보인다', () => {
  const all = slots(30);
  const view = { w: 1440, h: 800 };
  assert.equal(all.filter((r) => inView(fit(boundsOf(all), view, 0.9), view, r)).length, 30);
  const near = all.filter((r) => inView(fit(all[0], view, 0.94), view, r)).length;
  assert.ok(near >= 1 && near <= 7, String(near));
});

test('한 화면에 다가가면 그 화면이 가장 가깝다', () => {
  const all = slots(30);
  for (const s of all) {
    const cam = fit(s, { w: 800, h: 600 });
    assert.equal(all.reduce((a, c) => (distanceTo(cam, c) < distanceTo(cam, a) ? c : a)), s);
  }
});

test('몇 개든 자리가 나오고 가로로 넓은 한 덩이가 된다', () => {
  for (let n = 20; n <= 160; n += 1) {
    const all = slots(n);
    assert.equal(all.length, n);
    const b = boundsOf(all);
    assert.ok(b.w / b.h > 1.2 && b.w / b.h < 2.1, `${n}: ${b.w / b.h}`);
  }
});
