/**
 * 메이플 출력 동일성 (golden).
 * - 게임 프로필 (profile.ts) 을 끼우기 전 코드 (base 9a5a23d7a) 에서 뽑은 묶음 JSON 의 sha256 목록이 fixtures/golden-maple-derive.json
 * - 이후 코드의 출력이 한 바이트라도 달라지면 어느 구역이 달라졌는지 이름으로 실패함
 * - 2026-12-20 edge/bundle 만 다시 뽑음: race.lines 에 채운 날 filled 추가 (그 칸을 빼면 예전 값과 같음)
 * - 2026-12-23 bundle 넷을 다시 뽑음: spectators 칸 추가, race.lines.filled 에 생성 전날의 가상 점 포함 (이 둘을 되돌리면 예전 값과 같음)
 * - 2026-12-23 bundle 넷을 또 다시 뽑음: duo 칸 추가 (그 칸을 빼면 예전 값과 같음)
 * - 다시 뽑기 (의도한 메이플 출력 변경 때만): GOLDEN_WRITE=1 node src/derive/maple-golden.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveBundle } from './bundle.ts';
import { spotlightBody } from '../routes/spotlight.ts';
import { demoInput } from './test-helpers.ts';

const goldenPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'golden-maple-derive.json');
const sha = (v: unknown): string => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');

/** 역주행, 구멍, 레벨업, 같은 날 0 증가를 한 방에 담은 짧은 방 */
function edgeRoom() {
  const rows = (name: string, pts: Array<[string, number, number]>) => ({ id: `id-${name}`, name, cls: '모험가', series: pts.map(([d, lv, rate]) => ({ d, lv, rate, power: null, union: null })) });
  return {
    name: '경계',
    members: [
      rows('가', [['2026-12-01', 250, 10], ['2026-12-02', 250, 30], ['2026-12-03', 250, 20], ['2026-12-04', 251, 5], ['2026-12-05', 251, 5], ['2026-12-08', 251, 40], ['2026-12-09', 251, 60]]),
      rows('나', [['2026-12-01', 240, 90], ['2026-12-02', 241, 10], ['2026-12-03', 241, 50], ['2026-12-04', 241, 51], ['2026-12-05', 241, 80], ['2026-12-06', 242, 1], ['2026-12-07', 242, 2], ['2026-12-08', 242, 3], ['2026-12-09', 242, 30]]),
      rows('다', [['2026-12-04', 200, 0], ['2026-12-05', 200, 10], ['2026-12-06', 200, 5], ['2026-12-07', 200, 25], ['2026-12-08', 201, 0], ['2026-12-09', 201, 10]]),
    ],
  };
}

function sections(): Record<string, string> {
  const out: Record<string, string> = {};
  const rooms: Record<string, { name?: string; members: any[] }> = { demo: demoInput() as any, edge: edgeRoom() };
  for (const [key, room] of Object.entries(rooms)) {
    const first = room.members.flatMap((m: any) => m.series.map((p: any) => p.d)).sort()[0];
    out[`${key}/bundle`] = sha(deriveBundle(room as never, { seasonStart: first }));
    out[`${key}/bundle-late-season`] = sha(deriveBundle(room as never, { seasonStart: '2026-12-17' }));
    const spot = spotlightBody(room as never, first, {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(spot)) out[`${key}/spotlight/${k}`] = sha(v);
  }
  return out;
}

test('메이플 파생 묶음 JSON 이 base 와 같음', () => {
  const now = sections();
  if (process.env.GOLDEN_WRITE) {
    fs.writeFileSync(goldenPath, JSON.stringify(now, null, 1) + '\n');
    return;
  }
  const golden = JSON.parse(fs.readFileSync(goldenPath, 'utf-8')) as Record<string, string>;
  assert.deepEqual(Object.keys(now).sort(), Object.keys(golden).sort());
  const diff = Object.keys(golden).filter((k) => golden[k] !== now[k]);
  assert.deepEqual(diff, [], `달라진 구역: ${diff.join(', ')}`);
});
