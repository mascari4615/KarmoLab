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
  from: '2026-12-14', to: '2026-12-20', people: [person('a', '<b>가', 2), person('b', '나', 0)], members: { a: { name: '<b>가', game: 'maple' }, b: { name: '나', game: 'tft' } },
  awards: [{ k: 'duo', ids: ['a', 'b'], v: 5 }], news: [{ key, at: NOW - 3600e3, d: '2026-12-19', k: 'meet', n: 3, ids: ['a', 'b'], best: { ids: ['a'], n: 2 } }],
  talk: { [key]: { reacts: [0, 2, 0, 0, 0, 0], mine: [1], comments: [{ id: 'c'.repeat(12), text: '<i>ㅋㅋ', at: NOW, mine: false }] } }, emojis: ['A', 'B', 'C', 'D', 'E', 'F'], commentMax: 60, canEdit: false, ...more,
});

it('시상대, 상, 소식, 표. 이름과 댓글은 글자로만', () => {
  core.state.room = { members: [], games: [{ id: 'maple', count: 2 }] };
  const html = usHome(data(), { talk: 'meet_0123456789ab', draft: {} }, NOW);
  assert.doesNotMatch(html, /<b>가<|<i>ㅋㅋ/);
  assert.match(html, /u-step p1/);
  assert.match(html, /단짝/);
  assert.match(html, /us:rx:meet_0123456789ab:1" aria-pressed="true"/);
  assert.doesNotMatch(html, /지우기/, '남의 댓글은 편집 링크만');
  assert.match(usHome(data({ canEdit: true }), { talk: newsId({ key }) }, NOW), /지우기/);
  assert.doesNotMatch(usHome(data({ people: [person('a', '가', 0), person('b', '나', 0)], awards: [] }), {}, NOW), /u-step|u-aw/);
  const more = usHome(data({ members: { a: { name: '가', game: 'lol' }, b: { name: '나', game: 'steam' } }, awards: [{ k: 'steam', ids: ['a'], v: 90 }], news: [{ key, at: NOW, d: '2026-12-19', k: 'meet', g: 'lol', n: 3, won: 2, ids: ['a', 'b'] }, { key: key.replace('meet', 'start'), at: NOW, d: '2026-12-19', k: 'start', n: 90, ids: ['a'], who: '<i>게임' }], talk: { [key]: { reacts: [0, 0, 0, 0, 0, 0], mine: [], comments: [] }, [key.replace('meet', 'start')]: { reacts: [0, 0, 0, 0, 0, 0], mine: [], comments: [] } } }), {}, NOW);
  for (const say of [/같은 편으로 2승 1패/, /&lt;i&gt;게임<\/b> 시작/, /스팀 붙박이/, /u-dot l/, /1\.5시간/]) assert.match(more, say);
  assert.doesNotMatch(more, /u-dot m"/, '방이 안 하는 게임은 줄이 없음');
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
