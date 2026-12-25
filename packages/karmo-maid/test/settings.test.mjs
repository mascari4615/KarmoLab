import assert from 'node:assert/strict';
import test from 'node:test';

import { Quiet, Settings, settingsReport, toConfigure } from '../dist/index.js';

// ── 기본값 ──────────────────────────────────────────────────────────

test('아무것도 없으면 기본값으로 시작한다', () => {
  const s = new Settings();
  for (const [k, spec] of Object.entries(toConfigure)) assert.equal(s.get(k), spec.value, k);
});

test('참/거짓을 물어볼 수 있다', () => {
  assert.equal(new Settings().on('speakFirst'), true);
});

// ── 바꾸기 ──────────────────────────────────────────────────────────

test('아는 항목은 바뀐다', () => {
  const s = new Settings();
  assert.deepEqual(s.put({ speakFirst: false }), []);
  assert.equal(s.on('speakFirst'), false);
});

test('모르는 항목은 안 받고 왜인지 말한다. 조용히 무시하면 왜 안 바뀌는지 모른다', () => {
  const s = new Settings();
  const failed = s.put({ any: 1 });
  assert.equal(failed.length, 1);
  assert.match(failed[0], /모르는 항목/);
});

test('꼴이 다르면 안 받는다', () => {
  const s = new Settings();
  assert.match(s.put({ speakFirst: 3 })[0], /참\/거짓/);
  assert.match(s.put({ notifyLeadMin: '아무말' })[0], /숫자/);
});

test('범위 밖은 묶고 그렇다고 말한다. 99분 전에 알리면 잊는다', () => {
  const s = new Settings();
  const failed2 = s.put({ notifyLeadMin: 99 });
  assert.equal(s.get('notifyLeadMin'), 60);
  assert.match(failed2[0], /0~60/);
});

test('끄는 길은 늘 남아 있다', () => {
  const s = new Settings();
  s.put({ notifyLeadMin: 0, screenLook: false, speakFirst: false, '놀리기': false });
  assert.equal(s.get('notifyLeadMin'), 0);
  assert.equal(s.on('speakFirst'), false);
  assert.equal(s.on('놀리기'), false);
});

test('설정 꼴이 아니면 통째로 거절한다', () => {
  assert.match(new Settings().put('아무말')[0], /설정 꼴이 아니다/);
});

// ── 파일 ────────────────────────────────────────────────────────────

test('파일이 정본이다. 창을 새로 열어도 그대로다', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'settings-'));
  const path = join(dir, '설정.json');
  try {
    new Settings({ path }).put({ speakFirst: false, notifyLeadMin: 25 });
    const again = new Settings({ path });
    assert.equal(again.on('speakFirst'), false);
    assert.equal(again.get('notifyLeadMin'), 25);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('파일이 깨져 있어도 기본값으로 돈다', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'settings-'));
  const path = join(dir, '설정.json');
  const left = [];
  try {
    writeFileSync(path, '깨진 것', 'utf8');
    const s = new Settings({ path, log: (m) => left.push(m) });
    assert.equal(s.on('speakFirst'), true);
    assert.equal(left.some((m) => m.includes('못 읽었다')), true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── 사람이 읽는 표 ──────────────────────────────────────────────────

test('무엇을 바꿀 수 있는지 그대로 보여 준다', () => {
  const table = settingsReport(new Settings());
  for (const k of Object.keys(toConfigure)) assert.match(table, new RegExp(k));
  assert.match(table, /0~720/, '범위도 보여 준다');
});

// ── 실제로 먹나 ─────────────────────────────────────────────────────

test('조용한 시간대를 바꾸면 재시작 없이 먹는다. 고정 숫자로 받으면 켤 때 값이 박힌다', () => {
  const s = new Settings();
  let now2 = new Date(2026, 1, 10, 14, 0).getTime();
  const quiet = new Quiet({
    now: () => now2,
    fromHour: () => Number(s.get('quietHourStart')),
    toHour: () => Number(s.get('quietHourEnd')),
  });
  assert.equal(quiet.inQuietHours, false, '낮 두 시는 조용한 시간이 아니다');

  s.put({ quietHourStart: 13, quietHourEnd: 18 });
  assert.equal(quiet.inQuietHours, true, '바꾸자마자 먹어야 한다');
});

test('고정 숫자로 줘도 여전히 된다. 예전 쓰임이 안 깨진다', () => {
  const quiet = new Quiet({ now: () => new Date(2026, 1, 10, 2, 0).getTime(), fromHour: 23, toHour: 7 });
  assert.equal(quiet.inQuietHours, true);
});

test('진입 스크립트가 찾는 설정 이름이 다 진짜 있는 이름이다', async () => {
  // 이름을 영문으로 바꾸며 부르는 쪽을 빠뜨려, 흉내 낸 목소리가 스스로 안 켜지고 쉬는 시간이 NaN 이었음 (2026-12-24)
  const { readFileSync } = await import('node:fs');
  const { toConfigure } = await import('../dist/index.js');
  const entry = readFileSync(new URL('../demo/face.mjs', import.meta.url), 'utf8');
  const asked = [...entry.matchAll(/\bsettings\.(?:on|get|ms)\('([^']+)'\)/g)].map((m) => m[1]);
  assert.ok(asked.length > 5);
  assert.deepEqual(asked.filter((name) => !(name in toConfigure)), []);
});
