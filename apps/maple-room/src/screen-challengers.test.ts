/**
 * 메이플 「챌섭」 쪽 (public/js/challengers.js 와 challengers-items.js 값, challengers-view.js 와 challengers-tables.js 글) 시험.
 * - 점수 셈: 레벨 미션, 계단마다 합이 티어 기준을 넘고 공략 사이트의 합과 같음
 * - 주차: 목요일에 바뀌고 시즌 앞뒤에서 멈춤
 * - 친구 장비: 서버가 준 값으로 남은 것과 다음 순서. 기록이 없는 친구, 챌섭과 본서버가 섞인 방
 * - 표: 안쪽 쪽들이 모두 표로 나오고, 값끼리 맞고 (영상의 합계, 코인 합), 그림은 서버 허용 목록에 있음
 * - 친구가 없는 방, 레벨을 모르는 친구에도 글이 깨지지 않음. 이름은 늘 글자로
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GUIDE_ICONS, nexonIconUrl } from './guide-icons.ts';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
const location: { hash: string } = (globalThis as any).location = { hash: '#abcdefghij' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js');
const all = await load('all-view.js');
const data = await load('challengers.js');
const items = await load('challengers-items.js');
const v = await load('challengers-view.js');
const friends = await load('challengers-friends.js');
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

describe('표의 값', () => {
  const count = (s: string) => Number(s.replace(',', ''));
  it('영상의 합계: 단계마다 쓰는 메소를 더하면 약 150억, 먼저 살 코인은 80,500', () => {
    assert.equal(items.STEPS.reduce((s: number, x: any[]) => s + (x[3] ?? 0), 0), 152);
    assert.equal(items.SHOPS[0][3].filter((x: any[]) => x[4] === 1).reduce((s: number, x: any[]) => s + x[2] * count(x[3]), 0), 80500);
  });
  it('공지의 합계: 보스 코인 51,000, 상급 620, 포인트 159,700', () => {
    const sum = (i: number) => items.BOSS.reduce((s: number, x: any[]) => s + x[i], 0);
    assert.deepEqual([sum(2), sum(3), sum(4)], [159700, 51000, 620]);
  });
  it('계단의 보스 점수는 보스 표와 같음', () => {
    const modes = ['노말', '하드', '이지', '익스트림'];
    for (const g of data.GOALS) for (const [name, m, p] of g.boss) {
      if (!modes.includes(m)) continue;
      const row = items.BOSS.find((b: any[]) => b[0].endsWith(name) && b[1].startsWith(m));
      assert.equal(row?.[2], p, `${name} ${m}`);
    }
  });
  it('그림 이름은 모두 I 에 있고 서버 허용 목록과 똑같음', () => {
    const used = new Set<string>();
    const pic = (x: unknown) => { if (typeof x === 'string') { assert.ok(items.I[x], x); used.add(x); } };
    for (const s of items.STEPS) s[1].forEach(pic);
    for (const f of items.FINAL) pic(f[1]);
    for (const l of [items.USE, items.DAILY, items.WEEK, items.EARN, items.COST]) for (const r of l) pic(r[0]);
    for (const r of items.PATH) r.slice(1).forEach((c: any[]) => pic(c[0]));
    for (const s of items.SETS) s[2].forEach((r: any[]) => pic(r[0]));
    for (const r of items.TIER) r[2].forEach((c: any[]) => pic(c[0]));
    for (const r of items.GROW) r[1].forEach((c: any[]) => pic(c[0]));
    for (const s of items.SHOPS) s[3].forEach((r: any[]) => pic(r[0]));
    assert.deepEqual([...used].map((k) => items.I[k]).sort(), [...GUIDE_ICONS].sort());
    assert.deepEqual(Object.keys(items.I).filter((k) => !used.has(k)), []);
    assert.equal(nexonIconUrl(1712001), 'https://open.api.nexon.com/static/maplestory/item/icon/KEIDJHOA');
  });
});

it('안쪽 쪽들: 주소로 열리고 탭은 「챌섭」, 내용은 표', () => {
  core.state.room = { code: 'abcdefghij', members: [], canEdit: false };
  const heads: Record<string, string[]> = {
    guide: ['레벨마다 할 일', '장비 맞추는 순서', '그마 최소 세팅', '이벤트 재화 쓰는 곳', '매일', '매주'],
    wear: ['부위마다 갈아탈 장비', '여명', '칠흑', '광휘'],
    loot: ['티어 보상', '키우면서 받는 것', '챌린저스 상점, 일반 코인', '교역 주화 상점', '솔 에르다 조각', '월드 리프'],
    meso: ['한 주 보스 수입', '메소 버는 길', '메소 드는 값', '보스마다 받는 것'],
  };
  for (const [page] of v.GUIDE_PAGES) {
    location.hash = `#abcdefghij/g/maple/all/${page}`;
    assert.equal(core.allView(), page);
    const html = all.allPage('maple', page, core.state.room, null, { n: {} }, at('2026-12-28T12:00:00'));
    assert.match(html, /aria-current="page">챌섭</);
    assert.match(html, new RegExp(`data-key="guide:${page}" aria-current="page"`));
    for (const h of heads[page] ?? []) assert.match(html, new RegExp(`aria-label="${h}"><table`), `${page}: ${h}`);
    assert.doesNotMatch(html, /undefined|null|NaN|Infinity/);
    // 줄마다 칸 수가 머리와 같음
    for (const [, body] of html.matchAll(/<table[^>]*>(.*?)<\/table>/gs)) {
      const n = (body!.match(/<th scope="col"/g) ?? []).length;
      for (const [, tr] of body!.matchAll(/<tr>(.*?)<\/tr>/gs)) assert.equal((tr!.match(/<t[hd][ >]/g) ?? []).length, n);
    }
  }
});

describe('친구 장비', () => {
  const cell = (o: object) => ({ k: '벨트', name: '골든 클로버 벨트', star: [15, 18], grade: '에픽', pot: ['주스탯 12%', false], addGrade: null, add: ['', false], flame: 40, need: '', ok: false, ...o });
  const goal = (step: number, cells: object[], done = 0) => ({ d: '2026-12-27', cells, done, step, armor: [3, 7] });
  const who = (id: string, name: string, world: string, g?: object, power = 9e7) => ({ id, name, world, cls: '아란', series: [{ d: '2026-12-27', lv: 276, rate: 0, power }], ...(g ? { equipment: { news: [], card: null, goal: g } } : {}) });
  it('남은 것 글', () => {
    assert.equal(friends.left(cell({})), '18성, 윗잠 유니크 15%, 에디 1.5줄');
    assert.equal(friends.left(cell({ k: '무기', star: [22, 0], pot: ['', true], need: '제네시스 해방' })), '제네시스 해방, 에디 레전드리 공/마 12%');
    assert.equal(friends.left(cell({ k: '모자', star: [21, 22], pot: null, add: null })), '22성');
    assert.equal(friends.left(cell({ name: null })), '장비 없음');
    assert.deepEqual([0, 1.1e8, 1.6e8].map((p) => friends.nextPower(p)?.[1]), ['이지 대적자', '하드 세렌', undefined]);
  });
  it('챌섭 친구만, 기록 없는 친구도 줄은 나옴, 이름은 글자로, 고른 친구의 남은 것', () => {
    const list = [who('a', '<b>가</b>', '챌린저스', goal(6, [cell({})])), who('b', '나', '챌린저스2', goal(0, [cell({ ok: true })], 1), 2e8), who('c', '다', '챌린저스'), who('d', '본섭', '스카니아', goal(1, [cell({})]))];
    const html = friends.friendTables(list, { me: 'a' });
    assert.match(html, /6\. 트왈마, 에스텔라, 분자벨/);
    assert.match(html, /최소 세팅 완성/);
    assert.match(html, /모두 넘음/);
    assert.match(html, /기록 없음/);
    assert.match(html, /18성, 윗잠 유니크 15%, 에디 1\.5줄/);
    assert.doesNotMatch(html, /본섭|<b>가<|undefined|null|NaN/);
    assert.ok(html.indexOf('최소 세팅 완성') < html.indexOf('기록 없음'));
  });
  it('모두 기록이 없어도, 챌섭 친구가 없어도', () => {
    assert.match(friends.friendTables([who('c', '다', '스카니아')], {}), /기록 없음/);
    assert.match(friends.friendTables([], {}), /친구를 추가하면/);
  });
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
