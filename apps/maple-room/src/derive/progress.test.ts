/**
 * 파생 계산 시험. 모의 방 고정 파일로 화면 순위와 같은 순서인지 확인.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { progress, rankOrder } from './progress.ts';
import type { Point } from '../collect/nexon.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');

describe('derive/progress', () => {
  it('레벨이 같으면 경험치%, 경험치 없음은 0%', () => {
    assert.equal(progress({ lv: 250, rate: 50 }), 250.5);
    assert.equal(progress({ lv: 250, rate: null }), 250);
  });

  it('순위는 숨긴 멤버와 기록 없는 멤버를 빼고 높은 순', () => {
    const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as { members: Array<{ name: string; series: Point[]; hidden?: boolean }> };
    const members = [...demo.members, { name: '빈', series: [] }, { ...demo.members[0], name: '숨김', hidden: true }];
    const ranked = rankOrder(members);
    assert.equal(ranked.length, demo.members.filter((m) => m.series.length).length);
    const values = ranked.map((m) => progress(m.series.at(-1)!));
    assert.deepEqual(values, [...values].sort((a, b) => b - a));
  });
});
