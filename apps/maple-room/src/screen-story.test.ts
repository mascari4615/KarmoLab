/** 이야깃거리와 명장면 글 (public/js/story-view.js): 이름은 글자로, 링크에 편집 키 없음, 흑역사 단추는 본인만 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
const KEY = '0123456789abcdef0123456789abcdef';
(globalThis as any).location = { hash: `#abcdefghij/${KEY}?who=a`, origin: 'https://x', pathname: '/' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js');
const { storyLink, storyText, whoLink } = await load('story-view.js');
const { usWho } = await load('us-view.js');
const name = (id: string) => ({ a: '샛별', b: '토끼' })[id] ?? id;
const was = { id: 'b', v: 24, d: '2026-10-01' }, base = { ids: ['a'], d: '2026-12-13', v: 31, was };

it('글: 누구 기록을 며칠 만에, 조사', () => {
  assert.deepEqual(storyText({ ...base, s: 'kills', g: 'lol', q: 'aram', of: '징크스' }, name), ['31킬', '샛별이 한 판 최고 기록을 갈아치움', '전 기록은 토끼의 24킬, 73일 만. 칼바람, 징크스']);
  assert.match(storyText({ ...base, s: 'deaths', won: 1, was: { ...was, id: 'a' } }, name).join(), /그런데 이김.*전 기록은 자기가 세운 24데스/);
  assert.match(storyText({ ...base, s: 'flip', ids: ['a', 'b'], v: 7, to: 6, low: [2, 6] }, name).join(), /7 : 6,샛별이 토끼를 롤토체스 맞대결에서 뒤집음,2 : 6/);
  for (const x of [{ s: 'duo', ids: ['a', 'b'], v: 7 }, { s: 'win' }, { s: 'eighths' }, { s: 'lose', n: 0 }, { s: 'back', n: 90 }, { s: 'pass', g: 'maple', ids: ['a', 'b'], to: 3 }, { s: 'exp' }, { s: 'steam' }, { s: 'ping' }]) assert.doesNotMatch(storyText({ ...base, ...x }, name).join(), /undefined|NaN/, x.s);
});

it('보내는 링크에는 편집 키가 없음', () => {
  assert.equal(storyLink('say_kills_0123456789ab', { when: { month: '2026-11' }, to: '2026-11-30' }, { d: '2026-11-21' }), 'https://x/#abcdefghij?p=2026-11&s=say_kills_0123456789ab&t=2026-11-21');
  assert.equal(whoLink({ id: 'a', people: [{ id: 'a', members: ['m1'] }], when: { week: true } }), 'https://x/#abcdefghij?who=m1&p=week');
  assert.deepEqual(core.usAsk(), { who: 'a', s: '', t: '', week: false });
});

it('명장면: 이름은 글자로, 끄기 단추는 본인 확인한 사람만', () => {
  core.state.room = { members: [], games: [] };
  const game = { at: 0, q: 'aram', won: 1, s: 1500, list: [{ id: 'a', k: 31, d: 7, a: 18, dr: 1, t: 100 }, { id: 'b', k: 1, d: 2, a: 3, dr: 2, t: 200 }] };
  const d = { id: 'a', people: [{ id: 'a', name: '<b>가', members: ['a'] }, { id: 'b', name: '나', members: ['b'] }], members: {}, when: { first: '2026-03', last: '2026-12' },
    scenes: [{ k: 'kills', g: 'lol', v: 31, d: '2026-05-19', art: 'x', game, top: true }, { k: 'win', g: 'lol', v: 8, n: 6, of: '징크스', d: '2026-04-11', to: '2026-04-13' }, { k: 'sweep', g: 'tft', v: 5, with: 'b', d: '2026-05-10' }],
    friends: [{ id: 'b', w: 2, n: 3, a: 4, b: 4 }], shames: [{ s: 'deaths', g: 'lol', v: 11, d: '2026-04-02', quiet: true }] };
  const html = usWho(d, {});
  assert.doesNotMatch(html, /<b>가<|role="switch"|undefined|NaN/);
  for (const say of [/<strong>31킬/, /방 최고/, /상대 편/, /징크스 6판/, /5 : 0/, /67%/, /기록이 시작된 3월부터/, /친구와 사이/]) assert.match(html, say);
  assert.match(usWho(d, { scene: 'win' }), /s-hero[\s\S]*?<strong>8연승/);
  assert.match(usWho(d, {}, new Set(['a'])), /친구와 나[\s\S]*data-key="claim"/);
  assert.match(usWho({ ...d, sure: true }, {}), /role="switch" aria-checked="false"/);
  assert.match(usWho({ ...d, scenes: [], friends: [], shames: [] }, {}), /이 기간 기록 없음/);
  assert.match(usWho({ error: true, gone: true }, {}), /이 방에 없는 친구/);
});
