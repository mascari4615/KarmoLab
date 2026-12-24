/**
 * 메이플 「챌섭」 쪽 (public/js/challengers.js 값, challengers-view.js 글) 시험.
 * - 점수 셈: 레벨 미션, 계단마다 합이 티어 기준을 넘고 공략 사이트의 합과 같음
 * - 주차: 목요일에 바뀌고 시즌 앞뒤에서 멈춤
 * - 친구가 없는 방, 레벨을 모르는 친구에도 글이 깨지지 않음. 이름은 늘 글자로
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
const location: { hash: string } = (globalThis as any).location = { hash: '#abcdefghij' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js');
const all = await load('all-view.js');
const data = await load('challengers.js');
const v = await load('challengers-view.js');
const at = (s: string) => Date.parse(`${s}+09:00`);
const member = (id: string, name: string, lv?: number) => ({ id, name, cls: '', series: lv ? [{ d: '2026-12-24', lv, rate: 0 }] : [] });

describe('점수', () => {
  it('레벨 미션 누적', () => {
    assert.deepEqual([259, 260, 270, 275, 280, 282, 285].map(data.levelPoints), [0, 3000, 6400, 10200, 15700, 18700, 23700]);
  });
  it('계단마다 합', () => {
    const t = v.totals();
    assert.deepEqual(t.map(([, sum]: any) => sum), [71400, 113400, 153400]);
    for (const [g, sum] of t) assert.ok(sum >= g.need, g.name);
  });
});

it('주차는 목요일 0시 (한국) 에 바뀜', () => {
  assert.deepEqual(['2026-12-16T12:00:00', '2026-12-17T00:00:00', '2026-12-23T23:59:00', '2026-12-24T00:00:00', '2027-03-17T23:00:00', '2027-06-01T00:00:00'].map((d) => v.weekOf(at(d))), [0, 1, 1, 2, 13, 14]);
});

it('친구는 다음에 갈 칸에', () => {
  const s = v.spots([member('a', '가', 259), member('b', '나', 260), member('c', '다', 291), member('d', '라')]);
  assert.deepEqual(s.map((x: any[]) => x.map((m) => m.id)), [[], [], [], ['a'], ['b'], ['c']]);
});

it('쪽: 빈 방, 계산 중에도 보이고 이름은 글자로', () => {
  // 탭의 주소가 실제로 그 쪽으로 읽히는지까지
  location.hash = /href="([^"]*)" data-key="nav:guide"/.exec(all.nav('maple', 'home'))![1];
  assert.equal(core.allView(), 'guide');
  for (const members of [[], [member('a', '<img src=x>', 271), member('b', '새친구')]]) {
    core.state.room = { code: 'abcdefghij', members, canEdit: false };
    const html = all.allPage('maple', core.allView(), core.state.room, null, { n: {} }, at('2026-12-24T12:00:00'));
    assert.match(html, /aria-current="page">챌섭</);
    assert.match(html, /<strong>2주차<\/strong>/);
    assert.doesNotMatch(html, /undefined|null|NaN|Infinity|<img src=x>/);
  }
});
