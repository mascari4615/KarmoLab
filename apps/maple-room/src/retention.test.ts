/** 접속 기록, 깨진 저장본, 나뉜 서비스 출력의 30일 기한 (retention.ts) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { accessLogTo, pruneOldFiles } from './retention.ts';
import { VoteStore } from './votes.ts';

const DAY = 86400e3;
const NOW = Date.parse('2027-01-31T12:00:00+09:00');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'maple-retention-'));

test('접속 기록은 KST 날짜별 파일에, 30일째에 삭제', async () => {
  const dataDir = temp();
  const accessDir = path.join(dataDir, 'access');
  accessLogTo(accessDir, () => Date.parse('2027-01-01T23:59:00+09:00'))('첫 줄');
  accessLogTo(accessDir, () => Date.parse('2027-01-02T00:01:00+09:00'))('다음 날');
  const first = path.join(accessDir, 'access-2027-01-01.log');
  const second = path.join(accessDir, 'access-2027-01-02.log');
  for (let i = 0; i < 100 && !(fs.existsSync(first) && fs.existsSync(second) && fs.statSync(second).size); i += 1) await new Promise((r) => setTimeout(r, 10));
  assert.equal(fs.readFileSync(first, 'utf8'), '첫 줄\n');
  assert.equal(pruneOldFiles({ dataDir, accessDir }, NOW - DAY), 0, '29일째는 유지');
  assert.equal(pruneOldFiles({ dataDir, accessDir }, NOW), 1);
  assert.deepEqual(fs.readdirSync(accessDir), ['access-2027-01-02.log']);
});

test('깨진 저장본은 30일 뒤 삭제, 지금 저장본과 다른 파일은 그대로', () => {
  const dataDir = temp();
  const file = path.join(dataDir, 'maple-room-votes.json');
  fs.writeFileSync(file, '{깨짐');
  // 실제 저장소가 만드는 이름으로 확인
  new VoteStore(file);
  const aside = fs.readdirSync(dataDir).filter((f) => f.includes('.corrupt-'));
  assert.equal(aside.length, 1);
  const madeAt = Number(aside[0].split('.corrupt-')[1]);
  for (const f of ['maple-room-state.json', 'owner-secret', 'note.corrupt-old']) fs.writeFileSync(path.join(dataDir, f), 'x');
  const dirs = { dataDir, accessDir: path.join(dataDir, 'access') };
  assert.equal(pruneOldFiles(dirs, madeAt + 30 * DAY - 1), 0);
  assert.equal(pruneOldFiles(dirs, madeAt + 30 * DAY), 1);
  assert.deepEqual(fs.readdirSync(dataDir).sort(), ['maple-room-state.json', 'note.corrupt-old', 'owner-secret']);
});

test('서비스 출력은 나뉜 옛 파일만, 쓰는 중인 stdout.log 는 그대로', () => {
  const dataDir = temp();
  const serviceLogDir = temp();
  for (const [f, days] of [['stdout.log', 40], ['stdout-20261220T101112.123.log', 31], ['stderr-20261220T101112.123.log', 31], ['stdout-20270110T101112.123.log', 21]] as const) {
    fs.writeFileSync(path.join(serviceLogDir, f), 'x');
    const at = new Date(NOW - days * DAY);
    fs.utimesSync(path.join(serviceLogDir, f), at, at);
  }
  assert.equal(pruneOldFiles({ dataDir, accessDir: path.join(dataDir, 'access'), serviceLogDir }, NOW), 2);
  assert.deepEqual(fs.readdirSync(serviceLogDir).sort(), ['stdout-20270110T101112.123.log', 'stdout.log']);
});
