/** 「우리」 화면 (public/js/us-view.js) 글: 이름은 글자로, 메달 없으면 시상대 없음, 반응과 댓글 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
const location: { hash: string } = (globalThis as any).location = { hash: '#abcdefghij' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js');
const { usHome, newsId } = await load('us-view.js');
const NOW = Date.parse('2026-12-20T12:00:00+09:00');
const key = '2026-12-19|crew:meet_0123456789ab||0';
const person = (id: string, name: string, n: number) => ({ id, name, members: [id], medals: { maple: n, tft: 0, lol: 0, steam: 0 }, active: 1, days: [{ d: '2026-12-20', maple: 1, tft: 0, lol: 2, steam: 90 }], tft: null, lol: { games: 2, wins: 1, kda: 3 }, steam: 90, exp: 5 });
const data = (more: object = {}) => ({
  from: '2026-12-14', to: '2026-12-20', when: { first: '2026-11', last: '2026-12' },
  period: { met: ['2026-12-19'], best: [], ranks: [], lineup: [{ id: 'a', g: 'maple', v: 5 }, { id: 'b', g: 'lol', v: 2, of: '럭스', ofN: 1 }] }, people: [person('a', '<b>가', 2), person('b', '나', 0)], members: { a: { name: '<b>가', game: 'maple' }, b: { name: '나', game: 'tft' } },
  awards: [{ k: 'duo', ids: ['a', 'b'], v: 5 }], news: [{ key, at: NOW - 3600e3, d: '2026-12-19', k: 'meet', n: 3, ids: ['a', 'b'], best: { ids: ['a'], n: 2 } }],
  talk: { [key]: { reacts: [0, 2, 0, 0, 0, 0], mine: [1], comments: [{ id: 'c'.repeat(12), text: '<i>ㅋㅋ', at: NOW, mine: false }] } }, emojis: ['A', 'B', 'C', 'D', 'E', 'F'], commentMax: 60, canEdit: false, ...more,
});

it('시상대, 상, 소식, 표. 이름과 댓글은 글자로만', () => {
  core.state.room = { members: [], games: [{ id: 'maple', count: 2 }] };
  const html = usHome(data(), { talk: 'meet_0123456789ab', draft: {} }, NOW);
  assert.doesNotMatch(html, /<b>가<|<i>ㅋㅋ/);
  assert.match(html, /<ul class="u-line lead"/);
  assert.match(html, /메달 2개로 1등/);
  assert.match(html, /<strong>2판<\/strong><small>롤, 럭스 1판/);
  assert.match(html, /단짝/);
  assert.match(html, /us:rx:meet_0123456789ab:1" aria-pressed="true"/);
  assert.doesNotMatch(html, /지우기/, '남의 댓글은 편집 링크만');
  assert.match(usHome(data({ canEdit: true }), { talk: newsId({ key }) }, NOW), /지우기/);
  assert.doesNotMatch(usHome(data({ people: [person('a', '가', 0), person('b', '나', 0)], awards: [] }), {}, NOW), /u-line lead|u-aw/);
  const more = usHome(data({ members: { a: { name: '가', game: 'lol' }, b: { name: '나', game: 'steam' } }, awards: [{ k: 'steam', ids: ['a'], v: 90 }], news: [{ key, at: NOW, d: '2026-12-19', k: 'meet', g: 'lol', n: 3, won: 2, ids: ['a', 'b'] }, { key: key.replace('meet', 'start'), at: NOW, d: '2026-12-19', k: 'start', n: 90, ids: ['a'], who: '<i>게임' }], talk: { [key]: { reacts: [0, 0, 0, 0, 0, 0], mine: [], comments: [] }, [key.replace('meet', 'start')]: { reacts: [0, 0, 0, 0, 0, 0], mine: [], comments: [] } } }), {}, NOW);
  for (const say of [/같은 편으로 2승 1패/, /&lt;i&gt;게임<\/b> 시작/, /스팀 붙박이/, /1\.5시간/]) assert.match(more, say);
  assert.match(usHome(null, {}), /불러오는 중/);
  assert.match(usHome({ error: true }, {}), /us:retry/);
});

it('게임을 안 고른 방 주소만 우리 화면', () => {
  const at = (h: string) => { location.hash = h; return core.isUs(); };
  core.state.room = { members: [], games: [{ id: 'maple', count: 1 }] };
  assert.deepEqual(['#abcdefghij', '#abcdefghij/g/maple', '#abcdefghij/all/recent', '#demo'].map(at), [true, false, false, false]);
  core.state.room = { members: [], games: [{ id: 'maple', count: 0 }] };
  assert.equal(at('#abcdefghij'), false, '친구 없는 방');
});

it('승급, 상위권 점령, 판 시각', () => {
  core.state.room = { members: [], games: [{ id: 'tft', count: 2 }] };
  const quiet = { reacts: [0, 0, 0, 0, 0, 0], mine: [], comments: [] };
  const show = (news: any[], more: object = {}) => {
    const list = news.map((n, i) => ({ key: `2026-12-19|crew:${n.k}_${String(i).padStart(12, '0')}||0`, at: NOW - i, d: '2026-12-19', ids: ['a'], ...n }));
    return usHome(data({ news: list, talk: Object.fromEntries(list.map((n) => [n.key, quiet])), ...more }), {}, NOW);
  };
  const tier = { k: 'tier', g: 'tft', tier: ['Platinum I', 'Emerald IV'] };
  assert.match(show([tier]), /<p><b>&lt;b&gt;가<\/b> 플래티넘 1에서 에메랄드 4<\/p><small>롤토체스 승급<\/small>/);
  assert.match(show([{ ...tier, g: 'lol', tier: ['Bronze I', 'Silver III'] }]), /브론즈 1에서 실버 3<\/p><small>롤 승급</);
  const meet = { k: 'meet', g: 'tft', n: 6, ids: ['a', 'b'], best: { ids: ['a'], n: 3 } };
  const swept = show([{ ...meet, sweep: [1, 2, 3, 4, 5, 8] }]);
  assert.match(swept, /롤토체스 6판<\/p><small>친구 여섯이 1, 2, 3, 4, 5, 8등<\/small>/);
  assert.doesNotMatch(swept, /앞선 사람/);
  assert.match(show([meet]), /가장 여러 번 앞선 사람/);

  // 접힌 여섯 줄: 밀려난 승급이 가장 오래된 메달 자리로
  const medal = { k: 'medal', tft: { ids: ['a'], v: 2 } }, short = show([medal, ...Array(4).fill(meet), medal, tier]);
  assert.equal(short.match(/class="u-n"/g)!.length, 6);
  assert.match(short, /에메랄드 4/);
  assert.equal(short.match(/12\/19 메달/g)!.length, 1);
  assert.doesNotMatch(show([...Array(6).fill(meet), tier]), /에메랄드 4/, '메달이 없으면 순서대로');

  const hours = Array.from({ length: 24 }, (_, h) => (h === 22 ? 40 : h === 0 ? 10 : 0));
  const strip = show([meet], { hours });
  assert.equal(strip.match(/<i title="\d+시 \d+판"/g)!.length, 24);
  assert.match(strip, /<i title="22시 40판" class="top" style="--v:1.0">/);
  assert.match(strip, /<small>롤토체스와 롤, 22시에 40판으로 최다<\/small>/);
  assert.doesNotMatch(show([meet]), /u-clock/);
});

it('지난 메달은 다 보기에, 장비 소식, 묶기 단추', () => {
  const quiet = { reacts: [0, 0, 0, 0, 0, 0], mine: [], comments: [] };
  const list = [0, 1, 2].map((i) => ({ key: `2026-12-1${9 - i}|crew:medal_${String(i).padStart(12, '0')}||0`, at: NOW - i, d: `2026-12-1${9 - i}`, k: 'medal', ids: ['a'], tft: { ids: ['a'], v: 2 } }));
  const gear = { key: '2026-12-18|crew:gear_0123456789ab||0', at: NOW - 9, d: '2026-12-18', k: 'gear', ids: ['a'], n: 5, lines: ['심장 달성', '<i>띠', '신발 20성'] };
  const d = data({ news: [...list, gear], talk: Object.fromEntries([...list, gear].map((n, i) => [n.key, i === 2 ? { ...quiet, reacts: [3, 0, 0, 0, 0, 0] } : quiet])) });
  const shut = usHome(d, {}, NOW), open = usHome(d, { news: true }, NOW);
  assert.deepEqual([shut.match(/1\d 메달/g), open.match(/1\d 메달/g)], [['19 메달'], ['19 메달', '18 메달', '17 메달']]);
  assert.match(shut, /소식 4개 다 보기/);
  assert.match(open, /us:rx:medal_000000000002:0"[^>]*>A<span>3</);
  assert.match(shut, /<\/b> 심장 달성<\/p><small>&lt;i&gt;띠<br>신발 20성<br>그 밖에 2개<\/small>/);

  const two = { ...gear, who: '<i>둘째' };
  assert.match(usHome(data({ news: [two], talk: { [gear.key]: quiet } }), {}, NOW), /<p><b>&lt;i&gt;둘째<.b> 심장 달성</, '캐릭터가 둘이면 캐릭터 이름');

  assert.doesNotMatch(shut, /data-key="people"/);
  assert.match(usHome(data({ canGroup: true }), {}, NOW), /data-key="people" aria-label="같은 사람 묶기"/);
});

it('공동 상은 판 수가 저마다라 말하지 않음', () => {
  core.state.room = { members: [], games: [] };
  const html = usHome(data({ awards: [{ k: 'kda', ids: ['a', 'b'], v: 7.6 }, { k: 'lolwin', ids: ['a', 'b'], v: 0.62 }] }), {}, NOW);
  assert.doesNotMatch(html, /undefined/);
  assert.match(html, /롤 KDA 7\.6/);
  assert.match(html, /롤 62% 승리/);
});

it('혼자거나 기록이 없는 방: 등수도 강조도 없음', () => {
  core.state.room = { members: [], games: [], canEdit: true };
  const period = { met: [], best: [], ranks: [{ g: 'lol', list: [{ id: 'a', v: 0.5, n: 4, at: null }] }], lineup: [{ id: 'a', g: 'lol', v: 4 }] };
  const one = usHome(data({ people: [person('a', '가', 3)], awards: [], news: [], period }), {}, NOW);
  assert.doesNotMatch(one, /class="(top|few)"|u-line lead|1등|같이 놀았음/);
  assert.match(one, /data-key="add"/);
  const none = usHome(data({ awards: [], news: [], period: { met: [], best: [], ranks: [], lineup: [] } }), {}, NOW);
  assert.match(none, /최근 7일 기록 없음/);
  assert.doesNotMatch(none, /<ul class="u-line|u-best|u-ranks|기록 없음: /);
});

it('기간: 앞뒤 달, 지난달과 견주기, 달에는 소식 없음', () => {
  core.state.room = { members: [], games: [] };
  const show = (when: object, more: object = {}) => usHome(data({ when: { first: '2026-10', last: '2026-12', ...when }, ...more }), {}, NOW);
  const dec = show({ month: '2026-12', was: 3 });
  assert.match(dec, /<h1>12월<\/h1>/);
  assert.match(dec, /11월은 같은 날까지 3일/);
  assert.match(dec, /p=2026-11" data-key="us:go:앞 달"/);
  assert.match(dec, /aria-disabled="true" tabindex="-1" data-key="us:go:다음 달"/);
  assert.doesNotMatch(dec, /<h2>소식|p=2027/);
  const nov = show({ month: '2026-11', was: 0, partial: true });
  assert.match(nov, /10월보다 1일 많음<br>달 초 기록이 없는 친구가 있음/);
  assert.match(nov, /p=2026-12" data-key="us:go:다음 달"/);
  assert.doesNotMatch(show({ month: '2026-10' }), /p=2026-09|보다/);
  assert.match(show({ first: '2025-12', month: '2025-12' }), /<small>2025년<\/small> 12월/);
});

it('큰 숫자와 게임별 순위: 그 게임을 한 사람만, 판이 적으면 등수 없음', () => {
  core.state.room = { members: [], games: [] };
  const period = {
    met: [], lineup: [{ id: 'a', g: 'steam', v: 120, of: '<i>게임', ofN: 90, art: '/img/art/x' }],
    best: [{ k: 'duo', ids: ['a', 'b'], w: 5, n: 7 }, { k: 'rival', ids: ['b', 'a'], a: 4, b: 1 }, { k: 'long', ids: ['a', 'b'], ms: 6 * 3600e3, d: '2026-12-19', of: ['lol'] }, { k: 'kills', ids: ['b'], v: 31, q: 'aram' }],
    ranks: [{ g: 'lol', list: [{ id: 'b', v: 0.6, n: 5, at: 1 }, { id: 'a', v: 1, n: 1, at: null }] }, { g: 'steam', list: [{ id: 'a', v: 120, at: null }] }],
  };
  const html = usHome(data({ period }), {}, NOW);
  for (const say of [/71%/, /4 : 1<\/strong><b>나 : &lt;b&gt;가/, /6시간<\/strong><b>19일 토요일/, /31킬<\/strong><b>나, 칼바람/, /class="top"><i>1<\/i><span>나/, /class="few"><i><\/i>/, /기록 없음: 나/, /&lt;i&gt;게임 1\.5시간/]) assert.match(html, say);
  assert.equal(html.match(/<ol>.*?<\/ol>/gs)!.at(1)!.match(/<li/g)!.length, 1, '스팀을 안 한 사람은 줄이 없음');
});
