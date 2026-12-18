import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeworkGrid } from './homework.ts';

const r = (region: string, level: number, growth: number, kind: 'arcane' | 'authentic' = 'arcane') => ({ region, kind, level, growth, require: 10, max: kind === 'arcane' ? 20 : 11 });
const snap = (d: string, regions: ReturnType<typeof r>[]) => ({ d, symbols: { regions }, hexa: null });

test('칸 상태: 오름 done, 그대로 skip, 만렙 max, 새 지역 new, 어센틱은 아케인 뒤', () => {
  const g = homeworkGrid([
    {
      id: 'a',
      name: '토끼',
      snapshots: {
        list: [
          snap('2026-12-15', [r('소멸의 여로', 20, 0), r('세르니움', 3, 10, 'authentic'), r('츄츄 아일랜드', 5, 10)]),
          snap('2026-12-16', [r('소멸의 여로', 20, 0), r('세르니움', 3, 20, 'authentic'), r('츄츄 아일랜드', 5, 10), r('아르크스', 1, 1, 'authentic')]),
        ],
      },
    },
  ]);
  assert.equal(g.day, '2026-12-16');
  assert.deepEqual(g.regions.map((x) => x.region), ['소멸의 여로', '츄츄 아일랜드', '세르니움', '아르크스']);
  assert.deepEqual(g.rows[0].cells, { '소멸의 여로': 'max', '세르니움': 'done', '츄츄 아일랜드': 'skip', '아르크스': 'new' });
  assert.equal(g.rows[0].done, 1);
  assert.equal(g.rows[0].compared, true);
});

test('전날 스냅샷이 없으면 unknown, 일주일 꾸준함은 비교된 날만 셈', () => {
  const g = homeworkGrid([
    { id: 'a', name: '토끼', snapshots: { list: [snap('2026-12-10', [r('레헬른', 5, 1)]), snap('2026-12-11', [r('레헬른', 5, 2)]), snap('2026-12-13', [r('레헬른', 5, 3)])] } },
  ]);
  assert.equal(g.rows[0].cells['레헬른'], 'unknown');
  assert.equal(g.rows[0].compared, false);
  assert.deepEqual([g.rows[0].weekDone, g.rows[0].weekSeen], [1, 1]);
});

test('스냅샷 없는 방은 빈 격자, 숨긴 멤버 제외', () => {
  assert.equal(homeworkGrid([{ id: 'a', name: '토끼' }]).day, null);
  const g = homeworkGrid([{ id: 'a', name: '토끼', hidden: true, snapshots: { list: [snap('2026-12-16', [r('레헬른', 5, 1)])] } }]);
  assert.equal(g.rows.length, 0);
});
