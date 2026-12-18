import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FETCH_BAD_PORTS, listen } from './test-listen.ts';

test('fetch 표준 막힌 포트 목록: 점검 6차가 본 Windows 동적 범위 안 값 포함', () => {
  for (const port of [1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]) assert.ok(FETCH_BAD_PORTS.has(port), String(port));
  assert.ok(!FETCH_BAD_PORTS.has(4630));
});

test('listen: 막힌 포트로 판정된 포트는 닫고 다시 받음', async () => {
  const server = http.createServer((_req, res) => res.end('ok'));
  const seen: number[] = [];
  const base = await listen(server, (port) => { seen.push(port); return seen.length < 3; });
  try {
    assert.equal(seen.length, 3);
    assert.equal(base, `http://127.0.0.1:${seen[2]}`);
    assert.equal(await (await fetch(base)).text(), 'ok');
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
});

test('시험 서버는 모두 이 도우미로 (날 listen(0) 래칫, 점검 6차 상1)', () => {
  const root = path.dirname(fileURLToPath(import.meta.url));
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.test.ts') && e.name !== 'test-listen.test.ts' && /\.listen\(0\b/.test(fs.readFileSync(p, 'utf8'))) offenders.push(path.relative(root, p));
    }
  };
  walk(root);
  assert.deepEqual(offenders, [], '시험 서버는 src/test-listen.ts listen(server) 로 띄움');
});
