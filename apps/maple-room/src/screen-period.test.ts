/**
 * 보는 사람 기간 화면 시험 (public/js/core.js 를 그대로 불러옴).
 * - 점검 7차 중1: 기간을 붙이는 곳은 core.js api 한 곳. insights, spotlight 도 붙고, 늘 방 기본인 경로는 안 붙음
 * - 점검 7차 중3: 7일, 30일은 종류만 저장하고 읽을 때 마지막 기록에서 셈
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

type Core = {
  withPeriod: (path: string, p?: { from: string; to: string } | null) => string;
  PERIOD_ENDPOINTS: string[];
  resolvePeriod: (p: { from?: string; to?: string; kind?: string } | null, b: { first: string; last: string }) => { from: string; to: string; kind: string } | null;
  recordBounds: (room: { members: Array<{ hidden?: boolean; series: Array<{ d: string }> }> }) => { first: string; last: string };
};
const js = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'js');
const core = (await import(pathToFileURL(path.join(js, 'core.js')).href)) as Core;
const P = { from: '2026-12-11', to: '2026-12-17' };

describe('보는 사람 기간을 붙이는 경로 (점검 7차 중1)', () => {
  it('기록 해설 (insights), 3차 묶음 (spotlight) 포함 읽기 묶음에 붙음. 모의 방 변형 질의 뒤에도', () => {
    for (const ep of ['derived', 'records', 'contests', 'account', 'clubs', 'insights', 'spotlight']) {
      assert.equal(core.withPeriod(`api/rooms/abcdefghjkmn/${ep}`, P), `api/rooms/abcdefghjkmn/${ep}?from=2026-12-11&to=2026-12-17`, ep);
      assert.equal(core.withPeriod(`api/demo/${ep}?v=day1`, P), `api/demo/${ep}?v=day1&from=2026-12-11&to=2026-12-17`, ep);
    }
    assert.equal(core.withPeriod('api/demo?v=day2', P), 'api/demo?v=day2&from=2026-12-11&to=2026-12-17');
  });

  it('결산, 투표, 꾸미기, 시즌 보관함, 드레서, 쓰기 놀이, 설정, 상세는 늘 방 기본 (안 붙음)', () => {
    for (const ep of ['recap', 'votes', 'prefs', 'seasons', 'dresser', 'social', 'settings', 'members/abc/summary', 'share']) {
      assert.equal(core.withPeriod(`api/rooms/abcdefghjkmn/${ep}`, P), `api/rooms/abcdefghjkmn/${ep}`, ep);
      assert.equal(core.withPeriod(`api/demo/${ep}?v=day1`, P), `api/demo/${ep}?v=day1`, ep);
    }
  });

  it('방 기본이면 그대로', () => {
    assert.equal(core.withPeriod('api/demo/insights', null), 'api/demo/insights');
  });

  it('7일, 30일은 저장한 날이 아니라 지금 마지막 기록에서 다시 셈 (점검 7차 중3)', () => {
    // 어제 누른 7일 (옛 저장본은 from, to 를 같이 가짐) 도 오늘 기록이 들어오면 오늘까지
    const old = { from: '2026-12-10', to: '2026-12-16', kind: '7' };
    assert.deepEqual(core.resolvePeriod(old, { first: '2026-10-19', last: '2026-12-17' }), { from: '2026-12-11', to: '2026-12-17', kind: '7' });
    assert.deepEqual(core.resolvePeriod({ kind: '30' }, { first: '2026-10-19', last: '2026-12-18' }), { from: '2026-11-19', to: '2026-12-18', kind: '30' });
    // 방을 아직 못 받았으면 기간 없음 (방 응답 자체는 기간과 무관)
    assert.equal(core.resolvePeriod({ kind: '7' }, { first: '', last: '' }), null);
    // 직접 고른 기간은 고정
    assert.deepEqual(core.resolvePeriod({ from: '2026-11-01', to: '2026-11-30', kind: 'custom' }, { first: '2026-10-19', last: '2026-12-18' }), { from: '2026-11-01', to: '2026-11-30', kind: 'custom' });
    // 보이는 멤버 기록만 셈 (서버 recordSpan 과 같음)
    assert.deepEqual(core.recordBounds({ members: [{ series: [{ d: '2026-12-01' }, { d: '2026-12-05' }] }, { hidden: true, series: [{ d: '2026-11-01' }, { d: '2026-12-09' }] }] }), { first: '2026-12-01', last: '2026-12-05' });
  });

  it('기록이 칩보다 짧은 방은 첫 기록부터, 직접 고른 기간도 기록 안으로 당김 (점검 7차 하3)', () => {
    const day1 = { first: '2026-12-17', last: '2026-12-17' };
    // #demo-day1 7일 칩: 12/11 이 아니라 12/17 하루 (서버 viewerPeriod 가 받는 범위라 방 기본으로 안 되돌아감)
    assert.deepEqual(core.resolvePeriod({ kind: '7' }, day1), { from: '2026-12-17', to: '2026-12-17', kind: '7' });
    assert.deepEqual(core.resolvePeriod({ from: '2026-12-01', to: '2026-12-20', kind: 'custom' }, day1), { from: '2026-12-17', to: '2026-12-17', kind: 'custom' });
    // 기록과 하나도 안 겹치면 방 기본
    assert.equal(core.resolvePeriod({ from: '2026-11-01', to: '2026-11-30', kind: 'custom' }, day1), null);
    const src = fs.readFileSync(path.join(js, 'sections', 'period.js'), 'utf8');
    assert.match(src, /id="periodFrom"[^>]*min="\$\{esc\(first\)\}"/);
  });

  it('칩은 종류만 저장 (period.js 가 날짜를 만들지 않음)', () => {
    const src = fs.readFileSync(path.join(js, 'sections', 'period.js'), 'utf8');
    assert.match(src, /setViewerPeriod\(\{ kind: k \}\)/);
  });

  it('묶음 모듈은 기간을 따로 붙이지 않고, 받을 열쇠에 기간 (dataKey) 이 들어 있음', () => {
    for (const f of ['insights.js', 'spotlight.js']) {
      const src = fs.readFileSync(path.join(js, f), 'utf8');
      assert.doesNotMatch(src, /from=\$\{/, f);
      assert.match(src, /keyOf = \(\) => roomId\(\) \+ '\|' \+ dataKey\(\)/, f);
    }
  });
});
