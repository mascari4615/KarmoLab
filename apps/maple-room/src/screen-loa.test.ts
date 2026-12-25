/** 로스트아크 첫 화면 글 (public/js/loa-view.js): 순위와 기준 바꾸기, 7일 오름, 원정대. 이름은 글자로만 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { afterEach, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
(globalThis as any).location = { hash: '#abcdefghij/g/loa' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js'), games = await load('games.js');
const { loaHome, loaWeek } = await load('loa-view.js');
const NOW = Date.parse('2026-12-20T12:00:00+09:00');
const seen = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
afterEach(() => games.setGame('maple'));

const member = (id: string, name: string, lv: number[], power: number | null) => ({ id, name, cls: '바드', world: '루페온', guild: '', series: lv.map((v, i) => ({ d: `2026-12-${20 - lv.length + 1 + i}`, lv: v, rate: null, power })) });
const mates = (own: string, top: number, n: number) => Array.from({ length: n }, (_, i) => ({ name: i ? `${own}${i}` : own, cls: '바드', server: '루페온', lv: top - i * 10 }));
function room(members: any[], people: object, more = {}) {
  games.setGame('loa');
  return (core.state.room = { members, games: [{ id: 'loa', count: members.length }], loa: { people }, ...more });
}

it('순위, 전투력으로 바꾸기, 원정대', () => {
  const r = room([member('a', '<b>가', [1700, 1700, 1705.83], 2000), member('b', '나', [1720], 1500)], { a: { exp: 200, roster: mates('<b>가', 1705.83, 8) }, b: { exp: 90, roster: mates('나', 1720, 6) } });
  const html = loaHome(r, {}, NOW), text = seen(html);
  assert.doesNotMatch(html, /<b>가</);
  assert.match(text, /1 나 나 1,720[.]00 바드 전투력 1,500[.]00, 루페온 2 .*1,705[.]83 바드 7일 동안 [+]5[.]83/);
  assert.match(text, /원정대 겨루기 레벨 높은 6캐릭터 평균 나 나 1,695\.00/);
  assert.match(text, /나 원정대 원정대 레벨 90, 6캐릭터/);
  const power = seen(loaHome(r, { by: 'power' }, NOW));
  assert.ok(power.indexOf('전투력 2,000.00') < power.indexOf('전투력 1,500.00'));
  const other = seen(loaHome(r, { me: 'a' }, NOW));
  assert.match(other, /바로 위와 14\.17 차이/);
  assert.match(other, /8캐릭터 다 보기/);
});

it('혼자, 전투력 모름, 빈 방', () => {
  const alone = loaHome(room([member('a', '가', [1700], null)], {}, { canEdit: true }), {}, NOW);
  assert.match(alone, /전투력 모름[\s\S]*data-key="add"/);
  assert.doesNotMatch(alone, /by:power|원정대 겨루기|날마다 오른/);
  assert.match(loaHome(room([], {}, { canEdit: true }), {}, NOW), /캐릭터 이름을 넣으면/);
});

it('7일 오름: 앞선 최고를 넘은 만큼만. 첫 기록, 되돌린 장비, 7일보다 오래된 앞 기록은 0', () => {
  const at = (d: number, lv: number) => ({ d: `2026-12-${d}`, lv });
  assert.deepEqual(loaWeek([at(20, 1705), at(15, 1700), at(17, 1702.5), at(18, 1702)], '2026-12-20').map((x: any) => x.up), [0, 0, 0, 2.5, 0, 0, 2.5]);
  const sum = (list: any[]) => loaWeek(list, '2026-12-20').reduce((n: number, x: any) => n + x.up, 0);
  assert.deepEqual([sum([at(18, 1700), at(19, 1650), at(20, 1700)]), sum([{ d: '2026-11-20', lv: 1640 }, at(20, 1700)]), sum([at(13, 1690), at(14, 1700)])], [0, 0, 10]);
});

it('입력 나누기와 바깥 주소', () => {
  assert.deepEqual(games.parseEntries('가나, 다라 마바', 'loa').map((x: any) => [x.name, x.game]), [['가나', 'loa'], ['다라', 'loa'], ['마바', 'loa']]);
  assert.equal(games.externalProfile('loa', { name: '가나' }), `https://lostark.game.onstove.com/Profile/Character/${encodeURIComponent('가나')}`);
});

it('구경만 하는 친구는 레벨이 높아도 맨 아래, 번호 없이', () => {
  const html = loaHome(room([{ ...member('a', '가', [1700, 1720], 2000), watch: true }, member('b', '나', [1690, 1700], 1500), member('c', '다', [1688, 1690], 1500)], Object.fromEntries([['a', 1720], ['b', 1700], ['c', 1690]].map(([id, lv]) => [id, { exp: 1, roster: mates(String(id), Number(lv), 6) }]))), { me: 'a' }, NOW);
  assert.deepEqual([...html.matchAll(/data-key="me:(\w+)"[^>]*><i>([^<]*)</g)].map((m) => [m[1], m[2]]), [['b', '1'], ['c', '2'], ['a', '-']]);
  assert.equal(html.match(/구경 중/g)?.length, 1);
  assert.doesNotMatch(html, /바로 위와/);
  // 7일 오름과 원정대도 같은 순서
  const order = (part: string) => [...html.split(part)[1]!.split('</section>')[0]!.matchAll(/c=(\w)|>(가|나|다)<\/a>/g)].flatMap((m) => m[2] ?? []);
  assert.deepEqual([order('날마다 오른 레벨'), order('원정대 겨루기')], [['나', '다', '가'], ['나', '다', '가']]);
});
