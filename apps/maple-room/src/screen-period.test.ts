/**
 * 보는 사람 기간 화면 시험 (public/js/core.js 를 그대로 불러옴).
 * - 점검 7차 중1: 기간을 붙이는 곳은 core.js api 한 곳. insights, spotlight 도 붙고, 늘 방 기본인 경로는 안 붙음
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

type Core = {
  withPeriod: (path: string, p?: { from: string; to: string } | null) => string;
  PERIOD_ENDPOINTS: string[];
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

  it('묶음 모듈은 기간을 따로 붙이지 않고, 받을 열쇠에 기간 (dataKey) 이 들어 있음', () => {
    for (const f of ['insights.js', 'spotlight.js']) {
      const src = fs.readFileSync(path.join(js, f), 'utf8');
      assert.doesNotMatch(src, /from=\$\{/, f);
      assert.match(src, /keyOf = \(\) => roomId\(\) \+ '\|' \+ dataKey\(\)/, f);
    }
  });
});
