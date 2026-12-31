/**
 * 메이플 「챌섭」 쪽 (public/js/challengers.js 와 challengers-items.js 값, challengers-view.js 와 challengers-tables.js 글) 시험.
 * - 점수 셈: 레벨 미션, 계단마다 합이 티어 기준을 넘고 공략 사이트의 합과 같음
 * - 주차: 목요일에 바뀌고 시즌 앞뒤에서 멈춤
 * - 친구 장비: 서버가 준 값으로 남은 것과 다음 순서. 기록이 없는 친구, 챌섭과 본서버가 섞인 방
 * - 표: 안쪽 쪽들이 모두 표로 나오고 (칸은 넷까지, 빠진 줄 없음), 값끼리 맞고 (영상의 합계, 코인 합), 그림은 서버 허용 목록에 있음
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

it('안쪽 쪽들: 표마다 주소 하나, 탭은 「챌섭」, 내용은 표', () => {
  core.state.room = { code: 'abcdefghij', members: [], canEdit: false };
  const heads: Record<string, string[]> = {
    guide: ['레벨 구간마다 사냥터', '레벨마다 받는 장비'], step: ['장비 맞추는 순서', '장신구 기준'], goal: ['목표 티어', '주차별 점수'], final: ['그마 최소 세팅', '장신구 기준'], spend: ['이벤트 재화 쓰는 곳', '돈 쓰는 원칙'], todo: ['매일', '매주'], date: ['날짜', '조심'],
    wear: ['부위마다 갈아탈 장비'], acc: ['보스 장신구'], dawn: ['여명, 칠흑, 광휘'], armor: ['무기와 방어구'], etc: ['하트, 반지, 그 밖'],
    loot: ['티어 보상'], grow: ['키우면서 받는 것'], coin: ['챌린저스 상점, 일반 코인'], adv: ['챌린저스 상점, 상급 코인'], trade: ['교역 주화 상점'], sheriff: ['보안관 뱃지 상점, 브론즈', '보안관 뱃지 상점, 실버', '보안관 뱃지 상점, 골드'],
    piece: ['솔 에르다 조각'], pass: ['유료 패스'], leap: ['월드 리프'], meso: ['한 주 보스 수입'], earn: ['메소 버는 길'], cost: ['메소 드는 값'], first: ['보스 첫 격파'], weekly: ['보스 매주'],
  };
  const ids = v.GUIDE_PAGES.map(([k]: string[]) => k);
  assert.equal(new Set(ids).size, ids.length);
  // 다른 메이플 쪽과 주소가 안 겹침 (「챌섭」 탭의 주소만 같음)
  assert.deepEqual(all.PAGES.maple.map(([k]: string[]) => k).filter((k: string) => ids.includes(k)), ['guide']);
  assert.deepEqual(ids.filter((k: string) => !heads[k]), ['mates', 'parts', 'left']);
  for (const page of ids) {
    location.hash = `#abcdefghij/g/maple/all/${page}`;
    assert.equal(core.allView(), page);
    const html = all.allPage('maple', page, core.state.room, null, { n: {} }, at('2026-12-28T12:00:00'));
    assert.match(html, /aria-current="page"><svg[\s\S]*?<\/svg>챌섭</);
    assert.match(html, new RegExp(`class="c-rail".*data-key="guide:${page}" aria-current="page"`));
    const names = [...html.matchAll(/<table class="c-tb" aria-label="([^"]*)"/g)].map((m) => m[1]);
    assert.deepEqual(names, heads[page] ?? [], page);
    assert.doesNotMatch(html, /undefined|null|NaN|Infinity/);
    for (const [, body] of html.matchAll(/<table[^>]*>(.*?)<\/table>/gs)) {
      const n = (body!.match(/<th scope="col"/g) ?? []).length;
      assert.ok(n <= 4, `${page}: 칸 ${n}`);
      // 줄마다 칸 수가 머리와 같음
      for (const [, tr] of body!.matchAll(/<tr>(.*?)<\/tr>/gs)) {
        const span = [...tr!.matchAll(/colspan="(\d)"/g)].reduce((s, x) => s + Number(x[1]) - 1, 0);
        assert.equal((tr!.match(/<t[hd][ >]/g) ?? []).length + span, n, page);
      }
    }
  }
});

it('표에 값이 빠짐없이: 보스, 상점, 세트, 레벨', () => {
  const page = (k: string) => v.GUIDE_PAGES.find((p: any[]) => p[0] === k)[2]([], 0, {}) as string;
  const rows = (html: string) => (html.match(/<th scope="row"/g) ?? []).length;
  assert.equal(rows(page('first')), items.BOSS.length);
  assert.equal(rows(page('weekly')), items.BOSS.length - 1); // 노말 메이린은 매주 받는 것이 없음
  for (const v of Object.values(items.POUCH)) assert.ok(page('weekly').includes(`<b>${v}억</b><small>주머니`) && page('earn').includes(`${v}억`));
  assert.equal(['coin', 'adv', 'trade', 'sheriff'].reduce((s, k) => s + rows(page(k)), 0), items.SHOPS.reduce((s: number, x: any[]) => s + x[3].length, 0));
  assert.equal(['acc', 'dawn', 'armor', 'etc'].reduce((s, k) => s + rows(page(k)), 0), items.SETS.reduce((s: number, x: any[]) => s + x[2].length, 0));
  for (const [, boss, , gear] of items.LEVELS) assert.ok(page('guide').includes(gear) && page('guide').includes(boss));
});

describe('친구 장비', () => {
  const cell = (o: object) => ({ k: '벨트', name: '골든 클로버 벨트', star: [15, 18], grade: '에픽', pot: ['주스탯 12%', false], addGrade: null, add: ['', false], flame: 40, need: '', ok: false, ...o });
  const goal = (step: number, cells: object[], done = 0) => ({ d: '2026-12-27', cells, done, step, armor: [3, 7] });
  const who = (id: string, name: string, world: string, g?: object, power = 9e7) => ({ id, name, world, cls: '아란', series: [{ d: '2026-12-27', lv: 276, rate: 0, power }], ...(g ? { equipment: { news: [], card: null, goal: g } } : {}) });
  it('남은 것 글', () => {
    assert.equal(friends.left(cell({})).join(', '), '18성, 윗잠 유니크 15%, 에디 1.5줄');
    assert.equal(friends.left(cell({ k: '무기', star: [22, 0], pot: ['', true], need: '제네시스 해방' })).join(', '), '제네시스 해방, 에디 레전드리 공/마 12%');
    assert.equal(friends.left(cell({ k: '모자', star: [21, 22], pot: null, add: null })).join(', '), '22성');
    assert.equal(friends.left(cell({ name: null, need: '데이브레이크 펜던트' })).join(', '), '데이브레이크 펜던트');
    assert.equal(friends.left(cell({ name: null })).join(', '), '장비 없음');
    assert.deepEqual([0, 1.1e8, 1.6e8].map((p) => friends.nextPower(p)?.[1]), ['이지 대적자', '하드 세렌', undefined]);
  });
  it('챌섭 친구만, 기록 없는 친구도 줄은 나옴, 이름은 글자로, 고른 친구의 남은 것', () => {
    const list = [who('a', '<b>가</b>', '챌린저스', goal(6, [cell({})])), who('b', '나', '챌린저스2', goal(0, [cell({ ok: true })], 1), 2e8), who('c', '다', '챌린저스'), who('d', '본섭', '스카니아', goal(1, [cell({})]))];
    const html = friends.summaryTable(list);
    assert.match(html, /6\. 트왈마, 에스텔라, 분자벨/);
    assert.match(html, /최소 세팅 완성/);
    assert.match(html, /모두 넘음/);
    assert.match(html, /기록 없음/);
    assert.ok(html.indexOf('최소 세팅 완성') < html.indexOf('기록 없음'));
    const parts = friends.partsTable(list), left = friends.leftTable(list, 0, { me: 'a' });
    assert.match(parts, /<span>18성<\/span><span>윗잠 유니크 15%<\/span><span>에디 1\.5줄<\/span>/);
    assert.match(parts, /aria-label="맞춤"/);
    // 남은 것 표에서 빈 칸이 「없음」 으로 읽히면 다 맞춘 것처럼 보임
    assert.match(friends.partsTable([who('e', '마', '챌린저스', goal(1, [cell({ name: null, need: '파풀라투스 마크' })]))]), /파풀라투스 마크/);
    assert.match(left, /18성, 윗잠 유니크 15%, 에디 1\.5줄/);
    for (const x of [html, parts, left]) assert.doesNotMatch(x, /본섭|<b>가<|undefined|null|NaN/);
  });
  it('모두 기록이 없어도, 챌섭 친구가 없어도', () => {
    const none = [who('c', '다', '스카니아')];
    assert.match(friends.summaryTable(none), /기록 없음/);
    assert.match(friends.partsTable(none) + friends.leftTable(none, 0, {}), /기록이 있는 친구 없음/);
    assert.match(friends.summaryTable([]), /친구를 추가하면/);
  });
});

it('쪽: 빈 방, 계산 중에도 보이고 이름은 글자로', () => {
  // 탭의 주소가 실제로 그 쪽으로 읽히는지까지
  location.hash = /href="([^"]*)" data-key="nav:guide"/.exec(all.nav('maple', 'home'))![1];
  assert.equal(core.allView(), 'guide');
  for (const members of [[], [member('a', '<img src=x>', 271), member('b', '새친구')]]) {
    core.state.room = { code: 'abcdefghij', members, canEdit: false };
    const html = all.allPage('maple', core.allView(), core.state.room, null, { n: {} }, at('2026-12-24T12:00:00'));
    assert.match(html, /aria-current="page"><svg[\s\S]*?<\/svg>챌섭</);
    assert.match(html, /<strong>2주차<\/strong>/);
    assert.doesNotMatch(html, /undefined|null|NaN|Infinity|<img src=x>/);
  }
});
