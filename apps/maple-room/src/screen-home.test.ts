/**
 * 방 첫 화면 (public/js/home-view.js) 시험. 실제 응답 모양의 작은 자료로 글만 만들어 봄.
 * - 주소: 첫 화면, 전체 기록 (/all), 상세가 서로 안 섞임
 * - 롤토체스: 점수 순, 배치 전은 뒤, 맞대결, 같이한 판 없음, 그림 없음
 * - 메이플: 계산 중, 실패, 많은 친구, 바로 위와의 격차, 기록이 빈 친구
 * - 이름은 늘 글자로 (태그가 안 먹힘)
 */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
const location: { hash: string } = (globalThis as any).location = { hash: '#abcdefghij' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };

const core = await load('core.js');
const g = await load('games.js');
const v = await load('home-view.js');
const seen = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const ui = (more: object = {}) => ({ me: '', op: 0, all: false, more: false, news: false, ...more });
const NOW = Date.parse('2026-12-20T12:00:00+09:00');

afterEach(() => { g.setGame('maple'); location.hash = '#abcdefghij'; });

const tftMember = (id: string, name: string, lv: number, label: string) => ({ id, name, cls: label, series: [{ d: '2026-12-20', lv, tierLabel: label }] });
const tftRoom = (members: any[], tft: object = {}) => {
  g.setGame('tft');
  core.state.room = { code: 'abcdefghij', members, filling: false, canEdit: false, tft: { season: 19, together: [], champs: {}, people: {}, ...tft } };
  return core.state.room;
};

describe('주소', () => {
  it('첫 화면, 전체 기록, 상세', () => {
    const at = (h: string) => { location.hash = h; return [core.isHome(), core.isAll(), core.viewHash()]; };
    assert.deepEqual(at('#abcdefghij/g/tft'), [true, false, '#abcdefghij/g/tft']);
    assert.deepEqual(at('#abcdefghij/g/tft/all'), [false, true, '#abcdefghij/g/tft/all']);
    assert.deepEqual(at('#abcdefghij/m/aa/history'), [false, false, '#abcdefghij']);
    assert.deepEqual(at('#abcdefghij/all/m/aa/history'), [false, true, '#abcdefghij/all']);
    assert.equal(core.allHash(), '#abcdefghij/all');
  });
});

describe('롤토체스 첫 화면', () => {
  it('판이 하나도 없으면 띠 범례도 없음, 혼자면 순위 숫자 없음', () => {
    const m = tftMember('a', '가람', 1412, 'Gold II'), html = v.tftHome(tftRoom([m]), ui(), NOW);
    assert.doesNotMatch(html, /t-key|<i>1<\/i>/);
    assert.match(v.tftHome(tftRoom([m, tftMember('b', '나무', 1916, 'Platinum I')]), ui(), NOW), /<i>1<\/i>/);
  });
  const a = tftMember('a', '가람', 1412, 'Gold II'), b = tftMember('b', '나무', 1916, 'Platinum I'), c = tftMember('c', '다온', 0, '배치 전');
  const games = [
    { at: NOW - 86400e3, r: [{ id: 'a', p: 2, u: [['TFT_Ekko', 3]] }, { id: 'b', p: 5, u: [] }] },
    { at: NOW - 2 * 86400e3, r: [{ id: 'b', p: 1, u: [] }, { id: 'a', p: 8, u: [] }] },
  ];

  it('점수 순, 배치 전은 순위 없이 맨 뒤', () => {
    const s = seen(v.tftHome(tftRoom([c, a, b]), ui(), NOW));
    assert.match(s, /1 나 나무 플래티넘 1, 16LP .*2 가 가람 골드 2, 12LP .*- 다 다온 배치 전/);
  });
  it('맞대결은 만난 둘마다 위였던 횟수, 안 만난 사람은 따로', () => {
    assert.deepEqual(v.duels(games, [a, b, c]).map((d: any) => [d.a.id, d.b.id, d.w, d.l, d.n]), [['a', 'b', 1, 1, 2]]);
    const s = seen(v.tftHome(tftRoom([a, b, c], { together: games }), ui(), NOW));
    assert.match(s, /나무 1번 위 2판 ?아직 적음 가 가람 1번 위/);
    assert.match(s, /다온: 같이한 판 없음/);
  });
  it('띠는 최근 10판, 오른쪽이 최신. 칭호는 10판 이상에게 하나씩', () => {
    const recent = (ps: number[]) => ps.map((p, i) => ({ p, at: NOW - (i + 1) * 3600e3 }));
    const many = { ...a, recent: recent([1, 8, 8, 8, 8, 8, 8, 8, 8, 8, 2]) };
    const few = { ...b, recent: recent([1, 1, 1]) };
    const html = v.tftHome(tftRoom([many, few]), ui(), NOW);
    const strip = [...html.matchAll(/<span class="t-strip"[^>]*>([\s\S]*?)<\/span>/g)].map((m: any) => seen(m[1]));
    assert.equal(strip[1], '8 8 8 8 8 8 8 8 8 1');
    assert.match(html, /<em title="11판 중 1등 1번">1등 사냥꾼<\/em>/);
    assert.equal((html.match(/<em title=/g) ?? []).length, 1);
  });
  it('이름을 모르는 챔피언도 그려짐, 3성은 테두리', () => {
    const html = v.tftHome(tftRoom([a, b], { together: games }), ui({ op: games[1].at }), NOW);
    assert.match(html, /h-un s3/);
    assert.match(seen(html), /★★★/);
    assert.doesNotMatch(html, /undefined|null|NaN/);
  });
  it('빛은 4, 5코스트 3성에만, 코스트를 모르면 3성 표시만', () => {
    const cls = (cost: number | undefined, star: number) => /class="([^"]*)"/.exec(v.unit(['x', star], { x: { name: '티모', cost } }))![1];
    assert.deepEqual([[4, 3], [5, 3], [3, 3], [5, 2], [undefined, 3]].map(([c, s]) => cls(c, s!)), ['h-un s3 up4', 'h-un s3 up5', 'h-un s3', 'h-un', 'h-un s3']);
  });
  it('같이한 판이 없거나 기록이 없으면 빈 글', () => {
    const html = v.tftHome(tftRoom([a, b]), ui(), NOW);
    assert.match(seen(html), /이번 시즌에는 아직 없음/);
    assert.match(seen(html), /이번 시즌 기록 없음/);
    assert.doesNotMatch(html, /undefined|null|NaN/);
  });
  it('같이 한 판 모드는 둘 이상 함께한 판의 등수만 셈', () => {
    const recent = (ps: number[]) => ps.map((p, i) => ({ p, at: NOW - (i + 1) * 3600e3 }));
    const room = tftRoom([{ ...a, recent: recent([1, 1, 1]) }, { ...b, recent: recent([4, 4]) }], { together: games });
    const strips = (mode: string) => [...v.tftHome(room, ui({ mode }), NOW).matchAll(/<span class="t-strip"[^>]*>([\s\S]*?)<\/span>/g)].map((m: any) => seen(m[1]));
    assert.deepEqual(strips(''), ['4 4', '1 1 1']);
    assert.deepEqual(strips('duo'), ['1 5', '8 2']);
    assert.match(v.tftHome(room, ui({ mode: 'duo' }), NOW), /data-key="mode:duo" aria-pressed="true"/);
  });
  it('이름의 태그는 글자로', () => {
    const html = v.tftHome(tftRoom([tftMember('x', '<img src=x>', 1412, 'Gold II'), b], { together: games.map((x) => ({ ...x, r: x.r.map((r) => (r.id === 'a' ? { ...r, id: 'x' } : r)) })) }), ui({ more: true }), NOW);
    assert.doesNotMatch(html, /<img src=x>/);
  });
  it('갱신이 멈춘 까닭: 이름이 남의 것이 된 친구는 짧게, 가리키면 할 일까지. 그냥 실패와 구별', () => {
    g.setGame('tft');
    assert.match(v.fails({ warning: 'identity', stale: true }), /^<em class="h-stale" title="Riot ID 확인 필요 \([^"]*다시 넣으면 이어짐\)">Riot ID 확인 필요<\/em>$/);
    assert.match(v.fails({ stale: true }), /<em class="h-stale">갱신 실패</);
    assert.match(v.fails({ stale: true, lastFetchedAt: '2026-12-19T00:00:00Z' }), /title="[^"]+ 전 받음">갱신 실패</);
    // 순위 줄에 실제로 붙음
    const room = tftRoom([{ ...a, warning: 'identity' }, b]);
    assert.equal(v.tftHome(room, ui(), NOW).match(/h-stale/g)?.length, 1);
    assert.equal(v.fails({}), '');
  });
  it('구경만 하는 친구: 점수가 높아도 맨 아래, 번호와 칭호 없이', () => {
    const html = v.tftHome(tftRoom([{ ...a, series: [{ d: '2026-12-20', lv: 9999, tierLabel: 'Gold II' }], watch: true }, b]), ui(), NOW);
    assert.deepEqual([...html.matchAll(/data-key="me:(\w+)"[^>]*><i>([^<]*)</g)].map((m: any) => [m[1], m[2]]), [['b', '1'], ['a', '-']]);
    assert.equal(html.match(/구경 중/g)?.length, 1);
    const wins = (n: number) => Array.from({ length: 12 }, (_, i) => ({ at: NOW - (i + 1) * 3600e3, p: i < n ? 1 : 5 })), see = (...list: any[]) => v.tftHome(tftRoom(list), ui(), NOW) as string;
    const top = { ...a, recent: wins(9), watch: true }, two = { ...b, recent: wins(3) }, three = { ...b, id: 'c', name: '다온', recent: wins(1) };
    const row = (h: string, id: string) => h.split(`data-key="me:${id}"`)[1]!.split('</button>')[0]!;
    assert.match(row(see(top, two, three), 'b'), /1등 사냥꾼/);
    assert.doesNotMatch(row(see(top, two, three), 'a'), /<em title/);
    assert.doesNotMatch(see(top, two), /1등 사냥꾼/, '겨루는 친구가 혼자면 칭호 없음');
  });
  it('친구가 없으면 안내', () => {
    assert.match(seen(v.tftHome(tftRoom([]), ui(), NOW)), /아직 친구 없음/);
  });
});

describe('메이플 시즌 끝날', () => {
  it('끝날을 정했을 때만, 남은 날과 끝난 날', () => {
    const say = (seasonEnd: string | null, season: object | null) => v.seasonNote({ seasonEnd, season });
    assert.equal(say(null, { day: 4, left: null, over: false }), '');
    assert.equal(say('2026-12-28', { day: 4, left: 9, over: false }), '시즌 9일 남음');
    assert.equal(say('2026-12-20', { day: 4, left: 1, over: false }), '시즌 마지막 날');
    assert.equal(say('2026-12-20', { day: 4, left: null, over: true }), '시즌 끝, 12/20까지의 순위');
    assert.equal(v.seasonNote(null), '');
  });
});

/** 왕관이 이름 옆에 붙은 친구 */
const crowned = (html: string) => [...html.matchAll(/<b>([^<]*)<\/b><span class="m-new"[^>]*title="오늘 1등"/g)].map((x) => x[1]);

describe('메이플 첫 화면', () => {
  const person = (i: number) => ({ id: 'm' + i, name: '친구' + i, cls: '비숍', image: `/img/char/${i}`, series: [{ d: '2026-12-19', lv: 270, rate: 1, power: 100 }, { d: '2026-12-20', lv: 271 - i * 0.1, rate: 1, power: 110 }] });
  const room = (n: number) => { core.state.room = { code: 'abcdefghij', members: Array.from({ length: n }, (_, i) => person(i)), canEdit: false }; return core.state.room; };
  const result = (n: number) => ({
    firstDay: false, news: [], medals: { counts: [] },
    exp: Object.fromEntries(Array.from({ length: n }, (_, i) => ['m' + i, { rank: i + 1, lv: 270, todayGain: String((i + 1) * 1e8), todayGainText: `+${i + 1}억`, totalExp: String(1e13 - i * 1e11) }])),
    race: { dates: ['2026-12-19', '2026-12-20'], lines: Array.from({ length: n }, (_, i) => ({ memberId: 'm' + i, values: [1, 2 + i], totalText: `${2 + i}억` })) },
    rivals: n > 2 ? { 'm0|m1': { higher: 'm0', forecast: '9일 뒤 추월' }, 'm1|m2': { higher: 'm1', forecast: '3일 뒤 추월' } } : {},
  });

  it('끝난 시즌: 끝난 날과 그날의 말, 역전 예상 없음. 갱신이 멈춘 친구는 순위 줄에 까닭', () => {
    const r = room(3), live = v.mapleHome(r, { ...result(3), seasonEnd: '2026-12-28', season: { left: 9, over: false } }, ui());
    assert.match(live, /시즌 9일 남음/);
    assert.match(live, /3일 뒤 역전/);
    r.members[1] = { ...r.members[1], warning: 'identity' };
    const goal = { reachForecast: { target: 280, rows: [{ memberId: 'm0', reached: false, days: 9, date: '2026-12-29', lv: 270 }] } };
    assert.match(v.mapleHome(r, { ...result(3), ...goal, season: { left: 9, over: false } }, ui()), /먼저 찍기/);
    const html = v.mapleHome(r, { ...result(3), ...goal, seasonEnd: '2026-12-20', season: { left: null, over: true } }, ui());
    assert.doesNotMatch(html, /먼저 찍기/);
    assert.match(seen(html), /시즌 끝, 12\/20까지의 순위/);
    assert.match(html, /12\/20 얻은 경험치/);
    assert.doesNotMatch(html, /오늘 얻은|일 뒤 역전/);
    assert.equal(html.match(/h-stale/g)?.length, 1);
  });
  it('계산 중에는 뼈대, 실패면 다시 받기', () => {
    assert.match(v.mapleHome(room(2), null, ui()), /h-sk/);
    const html = v.mapleHome(room(2), { error: true }, ui());
    assert.match(html, /data-key="retry"/);
    assert.doesNotMatch(html, /data-key="more"/);
  });
  it('순위 줄은 전부, 고른 친구가 제 레벨의 마을에. 왕관은 오늘 1등의 이름 옆에만', () => {
    const html = v.mapleHome(room(9), result(9), ui());
    assert.equal((html.match(/class="k-row m-row[ "]/g) ?? []).length, 9);
    assert.match(html, /class="map" src="\/img\/scene\/town-odium"/);
    assert.match(html, /m-me" title="친구0/);
    assert.deepEqual(crowned(html), ['친구8']);
    assert.match(v.mapleHome(room(9), result(9), ui({ me: 'm8' })), /m-me" title="친구8[\s\S]*\+9억/);
    assert.doesNotMatch(html, /undefined|null|NaN|Infinity/);
  });
  it('바로 위와의 격차: 며칠 새 벌어졌나 좁혀졌나, 역전 예상. 승패는 안 셈', () => {
    const html = v.mapleHome(room(3), result(3), ui()), s = seen(html);
    assert.match(s, /친구0 1억 좁혀짐 .*?친구1 9일 뒤 역전/);
    assert.match(s, /친구1 1억 좁혀짐 .*?친구2 3일 뒤 역전/);
    assert.equal(v.passIn({ rivals: { 'x|y': { forecast: '90일 뒤 추월' } } }, { id: 'y' }, { id: 'x' }), '90');
    assert.equal(v.passIn({ rivals: { 'x|y': { forecast: '457일 뒤 추월' } } }, { id: 'x' }, { id: 'y' }), undefined, '먼 예상은 말하지 않음');
    assert.doesNotMatch(s, /승|\d : \d/);
    const race = { dates: ['a', 'b', 'c'], lines: [{ memberId: 'x', values: [0, 5, null] }, { memberId: 'y', values: [null, 1, 2] }] };
    assert.equal(v.gapMove(race, { id: 'x' }, { id: 'y' }), null);
    race.lines[1].values = [0, 1, 2];
    assert.deepEqual(v.gapMove(race, { id: 'x' }, { id: 'y' }), { days: 1, move: 4 });
  });
  it('혼자인 방: 순위, 하루 등수, 1등 없이 친구 추가 (편집하는 사람만)', () => {
    const one = (canEdit: boolean) => { const r = room(1); r.canEdit = canEdit; return v.mapleHome(r, result(1), ui()); };
    assert.match(one(true), /data-key="add"/);
    assert.doesNotMatch(one(false), /data-key="add"/);
    assert.doesNotMatch(one(true), /1등|하루 등수|m-days|m-run/);
    assert.doesNotMatch(v.mapleHome(room(2), result(2), ui()), /data-key="add"/);
    assert.doesNotMatch(v.mapleHome(room(1), null, ui()), /바로 위와의 격차/);
    assert.match(v.mapleHome(room(2), null, ui()), /바로 위와의 격차/);
  });
  it('목표 레벨: 먼저 닿을 순서, 예상 없음은 뒤로, 모두 닿으면 칸째 없음', () => {
    const goal = (rows: object[]) => ({ ...result(3), reachForecast: { target: 280, rows } });
    const some = goal([{ memberId: 'm0', days: null, date: null, reached: false }, { memberId: 'm1', days: 9, date: '2026-12-29', reached: false }, { memberId: 'm2', days: 0, date: null, reached: true }]);
    // 달리기 판의 자리는 가까운 순서. 고른 친구만 값이 보이고 나머지는 올리면 (title)
    const html = v.mapleHome(room(3), some, ui({ run: 'go' }));
    const at = (name: string) => Number(new RegExp(`--p:([\\d.]+)%[^>]*title="${name} `).exec(html)?.[1]);
    assert.ok(at('친구2') > at('친구1') && at('친구1') > at('친구0'));
    assert.match(html, /title="친구2 도착"/);
    assert.match(html, /title="친구1 9일, 12\/29"/);
    assert.match(seen(html), /280까지 10레벨 남음/);
    assert.doesNotMatch(v.mapleHome(room(1), goal([{ memberId: 'm0', reached: true }]), ui()), /먼저 찍기/);
  });
  it('기록이 빈 날과 늦은 친구: 등수 칸은 -, 오늘에는 안 셈, 그래프는 있는 값만', () => {
    const d = result(3) as any;
    d.race.lines[0].values = [8, null]; d.race.lines[2].values = [null, null];
    d.exp.m0.d = '2026-12-19'; d.exp.m1.d = '2026-12-20'; delete d.exp.m2;
    const html = v.mapleHome(room(3), d, ui({ run: 'day' }));
    assert.match(seen(html), /친구0, 친구2: 하루치를 셀 기록 없음/);
    assert.equal((html.match(/<polyline/g) ?? []).length, 2);
    assert.doesNotMatch(html, /undefined|null|NaN|Infinity/);
  });
  it('구경만 하는 친구는 맨 아래, 번호와 오늘 1등과 격차에서 빠짐', () => {
    const d = { ...result(3), spectators: ['m2'] };
    const html = v.mapleHome(room(3), d, ui({ me: 'm2' }));
    assert.deepEqual(crowned(html), ['친구1']);
    assert.match(html, /m-row out on"[^>]*data-key="me:m2"[^>]*><i title="구경 중"/);
    assert.equal((html.match(/class="m-duel"/g) ?? []).length, 1);
  });
  it('전날이 추정값이면 오늘 1등이 아님', () => {
    const d = result(2) as any;
    d.race.lines[1].filled = ['2026-12-19'];
    const html = v.mapleHome(room(2), d, ui({ run: 'day' }));
    assert.deepEqual(crowned(html), ['친구0']);
    assert.match(seen(html), /친구1: 하루치를 셀 기록 없음/);
  });
  it('챌린저스와 본서버: 둘 다 있을 때만 단추, 고른 서버끼리 순위', () => {
    const r = room(3);
    r.members.forEach((m: any, i: number) => { m.world = i === 1 ? '스카니아' : '챌린저스2'; });
    const all = v.mapleHome(r, result(3), ui());
    assert.match(seen(all), /전체 챌린저스 본서버/);
    assert.match(all, /title="친구0, 비숍, 챌린저스2"/);
    const season = v.mapleHome(r, result(3), ui({ realm: 'season' }));
    assert.equal((season.match(/class="k-row m-row[ "]/g) ?? []).length, 2);
    assert.doesNotMatch(season, /친구1/);
    assert.match(season, /data-key="me:m2"[\s\S]*?title="1위와의 격차/);
    assert.doesNotMatch(v.mapleHome(room(3), result(3), ui({ realm: 'main' })), /realm:/);
  });
  it('사람별: 묶은 캐릭터는 가장 높은 하나로, 이름은 묶음 이름', () => {
    const r = room(3);
    r.people = [{ id: 'p', name: '철수', members: ['m2', 'm0'] }];
    assert.match(v.mapleHome(r, result(3), ui()), /data-key="by:person"/);
    const html = v.mapleHome(r, result(3), ui({ by: 'person' }));
    assert.equal((html.match(/class="k-row m-row[ "]/g) ?? []).length, 2);
    assert.match(seen(html), /1 비 철수 친구0 외 1 /);
    r.people = undefined;
    assert.doesNotMatch(v.mapleHome(r, result(3), ui({ by: 'person' })), /by:person|철수/);
  });
  it('사람별: 구경만 하는 캐릭터는 겨루는 캐릭터보다 앞서도 대표가 아님', () => {
    const r = room(3);
    r.people = [{ id: 'p', name: '철수', members: ['m2', 'm0'] }];
    assert.match(seen(v.mapleHome(r, { ...result(3), spectators: ['m2'] }, ui({ by: 'person' }))), /철수 (친구0|친구2) 외 1/);
    assert.deepEqual(v.mapleOrder([{ id: 'a', series: [{ lv: 2, rate: 0 }] }, { id: 'b', series: [{ lv: 1, rate: 0 }] }], { spectators: ['a'], exp: {} }).map((m: any) => m.id), ['b', 'a']);
  });
  it('사람별 롤토체스: 계정들의 판을 합치고, 같은 사람끼리 한 판은 같이 한 판이 아님', () => {
    const game = (at: number, r: Array<[string, number]>) => ({ at, r: r.map(([id, p]) => ({ id, p, u: [] })) });
    const order = [{ id: 'a', name: '가', recent: [{ at: 3, p: 1 }] }, { id: 'b', name: '나', recent: [{ at: 4, p: 5 }] }, { id: 'c', name: '다', recent: [] }];
    const tft = { together: [game(3, [['a', 1], ['c', 2]]), game(4, [['b', 5], ['a', 3]]), game(5, [['b', 4], ['c', 6]])], recent: { a: [{ at: 3, p: 1 }], b: [{ at: 4, p: 5 }], c: [] }, people: { a: { stars: 1 }, b: { stars: 2 } } };
    const out = v.byPerson({ people: [{ id: 'p', name: '철수', members: ['a', 'b'] }], tft }, order, { by: 'person' });
    assert.deepEqual(out.list.map((m: any) => [m.name, m.recent.map((g: any) => g.p)]), [['철수', [5, 1]], ['다', []]]);
    assert.deepEqual(out.room.tft.together.map((g: any) => g.r.map((x: any) => x.id + x.p)), [['a1', 'c2'], ['a4', 'c6']]);
    assert.equal(out.room.tft.people.a.stars, 0);
    const three = [['x', 3]];
    const both = v.byPerson({ people: [{ id: 'p', name: '철수', members: ['a', 'b'] }], tft: { ...tft, recent: { a: [{ at: 9, p: 1, u: three }], b: [{ at: 9, p: 8, u: three }] } } }, [{ id: 'a', name: '가', recent: [{ at: 9, p: 1 }] }, { id: 'b', name: '나', recent: [{ at: 9, p: 8 }] }], { by: 'person' });
    assert.deepEqual([both.list[0].recent, both.room.tft.people.a.stars], [[{ at: 9, p: 1 }], 1], '둘이 같은 판이면 높은 등수 하나');
    // 구경만인 계정의 판은 안 섞임. 모두 구경만이면 합침
    const see = (...watch: string[]) => { const x = v.byPerson({ people: [{ id: 'p', name: '철수', members: ['a', 'b'] }], tft: { ...tft, style: { a: 1, b: 2 } } }, order.map((m) => ({ ...m, ...(watch.includes(m.id) ? { watch: true } : {}) })), { by: 'person' }); return [x.list[0].recent.map((g: any) => g.p), x.room.tft.recent.a.map((g: any) => g.p), x.room.tft.together.length, Object.keys(x.room.tft.style)]; };
    assert.deepEqual([see('b'), see('a', 'b')], [[[1], [1], 1, ['a']], [[5, 1], [5, 1], 2, []]]);
  });
  it('첫날과 혼자인 방', () => {
    const first = { ...result(2), firstDay: true, race: { dates: ['2026-12-20'], lines: [{ memberId: 'm0', values: [0] }, { memberId: 'm1', values: [0] }] }, rivals: {} };
    for (const html of [v.mapleHome(room(2), first, ui()), v.mapleHome(room(1), result(1), ui())]) assert.doesNotMatch(html, /undefined|null|NaN|Infinity|바로 위와의 격차/);
    assert.match(seen(v.mapleHome(room(2), first, ui())), /기록 이틀째부터 나옴/);
  });
  it('조사', () => {
    assert.equal(v.josa('마보갓맛', '이', '가'), '마보갓맛이');
    assert.equal(v.josa('티메토', '을', '를'), '티메토를');
    assert.equal(v.josa('Abc', '이', '가'), 'Abc가');
  });
});

it('마을 그림은 모두 서버의 허용 목록에 있음', async () => {
  const { TOWNS, townOf } = await import('../public/js/towns.js' as string), { IMG_SCENES } = await import('./routes/img.ts');
  for (const [lv] of TOWNS) assert.ok(IMG_SCENES.includes(townOf(lv).split('/').at(-1)), String(lv));
  assert.deepEqual([undefined, 234, 235, 245, 259, 260, 269, 270, 279, 300].map((lv) => townOf(lv).split('-')[1]), ['hene', 'morass', 'esfera', 'moonbridge', 'limen', 'cern', 'arcs', 'odium', 'dowon', 'carcion']);
});
