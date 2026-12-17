/**
 * 자동 갱신 간격 시험. README 의 하루 호출 계산 표와 같은 값.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { autoRefreshInterval, dailyCalls, refreshesPerDay } from './refresh-plan.ts';

const H = 3600e3;

describe('derive/refresh-plan', () => {
  it('하루 호출 수: 12명 6시간 = 확정 48 + 실시간 96 = 144', () => {
    assert.equal(dailyCalls(12, 4), 144);
    assert.equal(dailyCalls(12, 4) * 20, 2880);
  });

  it('몫 45 (개발 키) 에서 멤버 수별 간격', () => {
    assert.equal(autoRefreshInterval(2, 45), 6 * H);
    assert.equal(refreshesPerDay(4, 45), 3);
    assert.equal(autoRefreshInterval(4, 45), 8 * H);
    assert.equal(autoRefreshInterval(6, 45), 24 * H);
    assert.equal(autoRefreshInterval(12, 45), 24 * H);
  });

  it('몫이 넉넉하면 6시간 아래로 안 내려감', () => {
    assert.equal(autoRefreshInterval(12, 10_000), 6 * H);
    assert.equal(autoRefreshInterval(0, 45), 24 * H);
  });
});
