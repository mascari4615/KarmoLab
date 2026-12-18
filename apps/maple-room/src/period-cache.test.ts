/**
 * 읽기 묶음 캐시 시험 (점검 7차 하6). 보는 사람 기간을 수백 가지로 불러도 방 기본 결과가 안 밀림
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PeriodCache, PERIOD_CACHE_VIEWER_MAX } from './period-cache.ts';

const ROOM = { source: 'room' as const };
const VIEWER = { source: 'viewer' as const };

describe('기간 캐시', () => {
  it('보는 사람 기간 1,800 조합을 불러도 방 기본 칸은 그대로', () => {
    const c = new PeriodCache<string>();
    c.set('demo', 'k1', ROOM, 'room-body');
    c.set('abcdefghjkmn', 'k1', ROOM, 'real-body');
    for (let i = 0; i < 1800; i++) c.set(`demo|pv${i}`, 'k1', VIEWER, `v${i}`);
    assert.equal(c.get('demo', 'k1', ROOM), 'room-body');
    assert.equal(c.get('abcdefghjkmn', 'k1', ROOM), 'real-body');
    assert.deepEqual(c.sizes, { room: 2, viewer: PERIOD_CACHE_VIEWER_MAX });
    // 최근 보는 사람 기간은 남음
    assert.equal(c.get('demo|pv1799', 'k1', VIEWER), 'v1799');
    assert.equal(c.get('demo|pv0', 'k1', VIEWER), undefined);
  });

  it('열쇠가 바뀌면 (새 기록) 다시 계산', () => {
    const c = new PeriodCache<string>();
    c.set('demo', 'k1', ROOM, 'a');
    assert.equal(c.get('demo', 'k2', ROOM), undefined);
  });

  it('기간 캐시를 쓰는 경로는 모두 PeriodCache (한 칸 Map 이 아님)', () => {
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'routes');
    for (const f of ['derived.ts', 'records.ts', 'spotlight.ts', 'share.ts']) assert.match(fs.readFileSync(path.join(dir, f), 'utf8'), /new PeriodCache</, f);
  });
});
