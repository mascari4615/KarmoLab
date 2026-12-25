/** 메이플 장비 쪽, 순위표 아래 서버 순위, 상세의 성장 선 (public/js/gear-view.js) 과 방 편집의 메이플 설정 (public/js/editroom.js) */
import assert from 'node:assert/strict';
import path from 'node:path';
import { it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
(globalThis as any).location = { hash: '#abcdefghij/g/maple/all/gear' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js');
const { better, gearPage, growth, pairSlots, serverBoard } = await load('gear-view.js');
const { mapleHtml } = await load('editroom.js');
core.state.room = { members: [], games: [{ id: 'maple', count: 2 }] };

const slot = (name: string, star: number, potGrade = '유니크', more: object = {}) => ({ slot: '모자', name, star, potGrade, potLabels: [], ...more });
const man = (id: string, name: string, slots: object[] = [], more: object = {}) => ({ id, name, cls: '비숍', world: '스카니아', series: [], equipment: { news: [], card: { d: '2026-12-20', slots } }, ...more });
const ui = (more: object = {}) => ({ n: {}, gear: '', rank: '', ga: '', gb: '', same: false, acc: null, spot: null, ...more });
const BROKEN = /undefined|NaN|Infinity|\[object/;

it('장비 비교: 잠재 등급, 잠재 점수, 스타포스 순', () => {
  assert.equal(better(slot('a', 10, '레전드리'), slot('b', 22, '유니크')), 1);
  assert.equal(better(slot('a', 22, '유니크', { potScore: 1 }), slot('b', 10, '유니크', { potScore: 3 })), -1);
  assert.equal(better(slot('a', 18), slot('b', 17)), 1);
  assert.equal(better(slot('a', 18), slot('b', 18)), 0);
  assert.deepEqual([better(undefined, slot('b', 1)), better(slot('a', 1), undefined), better(undefined, undefined)], [-1, 1, 0]);
});

it('반지는 칸 번호가 달라도 같은 아이템끼리, 하나도 빠지거나 겹치지 않음', () => {
  const ring = (n: number, name: string, potGrade = '레어') => ({ slot: `반지${n}`, name, potGrade });
  const rows = pairSlots([ring(1, '가'), ring(2, '나'), ring(3, '다')], [ring(1, '나'), ring(2, '라'), ring(3, '가'), ring(4, '마')]);
  assert.deepEqual(rows.map((r: any) => [r.x?.name, r.y?.name]), [['가', '가'], ['나', '나'], ['다', '라'], [undefined, '마']]);
});

it('장비 쪽: 받는 중, 실패, 이름은 글자로만, 비긴 부위는 접음', () => {
  const list = [man('a', '<b>가', [slot('모자', 22), { ...slot('신발', 5), slot: '신발' }]), man('b', '나', [slot('모자', 17), { ...slot('신발', 5), slot: '신발' }])];
  assert.match(gearPage(list, null, ui()), /h-sk/);
  assert.match(gearPage(list, null, ui({ acc: { error: true }, spot: { error: true } })), /data-key="again"/);
  const acc = { hall: { rows: ['a', 'b'].map((id) => ({ memberId: id, starSum: 30, star22: 1, legendary: 0, cube: 0 })), topSlots: [] }, homework: { rows: [] } };
  const html = gearPage(list, null, ui({ acc, spot: { symbols: { ready: false, cols: [], members: [] }, hexa: { members: [] } } }));
  assert.doesNotMatch(html, /<b>가|<\/option><b>/);
  assert.doesNotMatch(html, BROKEN);
  assert.match(html, /<strong>1 : 0<\/strong>/);
  assert.match(html, /비긴 부위 1곳도 보기/);
  assert.match(gearPage(list, null, ui({ acc, spot: null, same: true })), /다른 부위만 보기/);
  // 장비 기록이 아무도 없거나 하나뿐
  assert.match(gearPage([man('c', '다')], null, ui({ acc: { hall: { rows: [] } } })), /장비 기록 없음/);
});

it('서버 순위: 받은 것이 하나도 없으면 비움, 없는 칸은 줄표', () => {
  const list = [man('a', '가'), man('b', '나')];
  assert.equal(serverBoard(list, { weekly: { cards: [] }, extra: {} }, ui()), '');
  const blank = { weekly: { cards: [{ memberId: 'a', entry: { world: '루나', worldRank: null }, delta: {} }] }, extra: { jobRank: { rows: [] } } };
  assert.equal(serverBoard(list, blank, ui()), '');
  const some = { weekly: { cards: [{ memberId: 'a', entry: { world: '루나', worldRank: 12, unionLevel: 8000 }, delta: { worldRank: -3 } }] }, extra: { jobRank: { rows: [{ memberId: 'b', rank: 4, delta: 2, job: '비숍' }] }, jobLead: { rows: [{ memberId: 'b', world: '루나', job: '비숍', top: { lv: 290 }, gap: 5 }] } } };
  const html = serverBoard(list, some, ui());
  assert.match(html, /▼ 3/);
  assert.match(html, /data-key="rank:union"/);
  assert.match(html, /1위는 290레벨/);
  // 구경만 하는 친구는 값만 보이고 순위와 강조에서 빠짐
  const watch = serverBoard(list, some, ui(), { spectators: ['a'] });
  assert.match(watch, /class="on out">/);
  assert.match(watch, /class="r">-</);
  assert.doesNotMatch(html, BROKEN);
});

it('서버 순위의 날짜: 지난 기록은 날짜로, 화살표는 이번 것만. 본캐와 부캐, 패션왕', () => {
  const list = [man('a', '<i>가'), man('b', '나')];
  const acc = { weekly: { cards: [{ memberId: 'a', thisWeek: false, entry: { d: '2026-12-12', rd: '2026-12-11', world: '루나', worldRank: 12 }, delta: {} }, { memberId: 'b', thisWeek: true, entry: { d: '2026-12-19', world: '루나', worldRank: 20 }, delta: {} }] },
    extra: { jobRank: { rows: [{ memberId: 'a', rank: 4, delta: 2, job: '비숍', stale: true, d: '2026-12-05' }] }, jobLead: { rows: [{ memberId: 'a', world: '루나', job: '비숍', top: { lv: 290 }, d: '2026-12-18' }] },
      alts: { rows: [{ memberId: 'a', role: 'alt', main: { cls: '아크', lv: 278 }, growing: false, detail: '' }, { memberId: 'b', role: 'main', main: null, growing: false, detail: '' }] },
      fashion: { kings: ['b'], rows: [{ memberId: 'b', weeks: 3, changes: 2, added: ['<u>원피스'], newThisWeek: true }, { memberId: 'a', weeks: 1, changes: 0, added: [] }] } } };
  const html = serverBoard(list, acc, ui());
  assert.match(html, /루나, 비숍, 12\/11 기록/);
  assert.match(html, /<small>12\/5 기록<\/small> 4위/);
  assert.doesNotMatch(html, /▲|12\/19 기록|<i>가|<u>원/);
  assert.match(html, /1위는 290레벨 \(12\/18\)/);
  assert.match(html, /부캐, 본캐는 아크 Lv\.278/);
  assert.match(html, /<b>2번<\/b><small>패션왕, 이번 주에 바꿈/);
  // 공격대를 못 받아 본캐인지 모르면 아무 말도 안 함
  const unknown = serverBoard(list, { ...acc, extra: { ...acc.extra, alts: { rows: [{ memberId: 'b', role: null, main: null, growing: true, detail: '유니온 +47 (7일)' }] } } }, ui());
  assert.match(unknown, /부캐 키우는 중/);
  assert.doesNotMatch(unknown.split('부캐 키우는 중')[0]!.split('<li>').at(-1)!, /본캐/);
  assert.equal(html.split('본캐와 부캐')[1]!.match(/<li>/g)?.length, 2, '부캐 한 명, 옷 갈아입은 한 명만');
  assert.doesNotMatch(html, BROKEN);
});

it('성장 선: 이틀은 있어야 그림, 값이 같아도 깨지지 않음', () => {
  const s = (lv: number[]) => lv.map((v, i) => ({ d: `2026-12-1${i}`, lv: v, rate: 0, power: null }));
  const at = (a: number[], b: number[], on = '') => growth([man('a', '<i>가', [], { series: s(a) }), man('b', '나', [], { series: s(b) })], 'a', 'b', '2026-12-10', '2026-12-19', on);
  assert.equal(at([250], [250, 251]), '');
  const html = at([250, 251, 252], [250, 250, 250], 'power');
  assert.match(html, /<polyline class="me"/);
  assert.match(html, /<polyline class="vs"/);
  assert.doesNotMatch(html, /<i>가|deep:m:power|deep:m:union/);
  assert.doesNotMatch(html, BROKEN);
  assert.doesNotMatch(at([250, 250], [250, 250]), BROKEN);
});

it('방 편집의 메이플 설정: 다른 게임 계정은 빼고, 끝내기는 한 번 더 물음', () => {
  const set = { settings: { seasonStart: '2026-12-01', seasonEnd: null, today: '2026-12-20' }, seasons: { endLimit: '2026-12-19', defaultEnd: '2026-12-19' }, prefs: { members: [{ id: 'a', name: '<u>가', spectator: true, pose: { a: 'A05', e: '' } }, { id: 't', name: '롤체계정', spectator: false, pose: null }], poses: { actions: ['A05'], emotions: ['', 'E09'], labels: { A05: '1등 동작', E09: '레벨업 얼굴', '': '기본 얼굴' } } } };
  const html = mapleHtml(set, false, new Set(['a']));
  assert.doesNotMatch(html, /<u>가|롤체계정|data-do="end"/);
  // 보관이 가득이면 지워질 시즌을 먼저 알림
  const kept = Array.from({ length: 8 }, (_, i) => ({ no: 8 - i })), full = (n: number) => mapleHtml({ ...set, seasons: { ...set.seasons, seasons: kept.slice(0, n), rules: { maxSeasons: 8 } } }, '2026-12-19', new Set(['a']));
  assert.match(full(8), /가장 오래된 시즌 1 은 지워짐/);
  assert.doesNotMatch(full(7), /지워짐/);
  assert.match(html, /data-do="ask"/);
  assert.match(mapleHtml(set, '2026-12-19', new Set(['a'])), /12\/19까지의 순위를[\s\S]*data-do="end"/);
  // 페이서는 걸어 둔 방에서만 풀 수 있게 나옴
  assert.doesNotMatch(html, /페이서/);
  assert.match(mapleHtml({ ...set, settings: { ...set.settings, pacer: { name: '<u>빠름' } } }, false, new Set(['a'])), /<h3>페이서<\/h3>[\s\S]*&lt;u&gt;빠름[\s\S]*data-do="pacer"/);
});
