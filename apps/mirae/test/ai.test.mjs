// AI 가 채우는 길: 근거 대조, AI 가 지킬 것, 브랜치 거두기. 지어낸 공지와 지어낸 저장소로
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { clock, proof, tells } from '../core/proof.mjs';
import { manners } from '../check.mjs';
import { gather } from '../gather.mjs';
const NOW = Date.parse('2027-01-10T20:00+09:00'),
  forum = { article: '^https://of\\.example/view\\?board=7&t=(\\d+)$', read: 'https://of.example/api/$1', must: { boardId: '7' }, posted: 'at' },
  web = { article: '^https://web\\.example/news/\\d+$' },
  src = 'https://of.example/view?board=7&t=1',
  post = (more) => JSON.stringify({ boardId: '7', at: Date.parse('2027-01-15T12:00+09:00') / 1000, title: '1/19(화) 픽업 안내', content: '<p>츠무기 픽업 기간:&nbsp;1월 19일(화) 점검 후 &ndash; 2월 2일(화) 오전 10시 59분</p>', ...more }),
  quote = '츠무기 픽업 기간: 1월 19일(화) 점검 후 – 2월 2일(화) 오전 10시 59분',
  row = { id: 'p', start: '2027-01-19', end: '2027-02-02T10:59+09:00', src, quote, by: 'ai' },
  was = { names: [{ text: '츠무기' }] },
  say = (more, page = post(), o = forum, had = was) => proof({ ...row, ...more }, had, o, async () => page, NOW);

test('맞는 근거는 통과하고, 기계가 읽는 주소로 바꿔 묻는다', async () => {
  const asked = [];
  assert.equal(await proof(row, was, forum, async (u) => (asked.push(u), post()), NOW), null);
  assert.deepEqual(asked, ['https://of.example/api/1']);
  assert.equal(await say({ quote: ['츠무기 픽업 기간: 1월 19일(화)', '2월 2일(화) 오전 10시 59분'] }), null, '떨어진 두 곳');
});
test('지어낸 것이 확정으로 나가는 길을 막는다', async () => {
  for (const [more, re, ...rest] of [
    [{ start: '2027-01-20' }, /start 2027-01-20 가 없음/],
    [{ end: '2027-02-09' }, /end 2027-02-09 가 없음/],
    [{ end: '2027-02-02T11:59+09:00' }, /시각 11:59/],
    [{ start: undefined, end: '2027-03-01' }, /end 2027-03-01 가 없음/],
    [{ start: undefined, end: '2027-03-01', src: undefined, quote: undefined }, /src .*quote/],
    [{ start: '2028-01-19', end: undefined }, /너무 멂/],
    [{ src: src + '&q=1월19일' }, /주소 모양이 아님/],
    [{ src: src + '#1' }, /주소 모양이 아님/],
    [{ src: 'https://fan.example/1' }, /주소 모양이 아님/],
    [{ quote: '츠무기 픽업 기간: 1월 26일(화)' }, /원문에 없는 말/],
    [{ quote: '1월 19일' }, /너무 짧음/],
    [{ names: ['없는 이름'] }, /원문에 없는 이름/],
    [{}, /공지 게시판의 글이 아님/, post({ boardId: '9' })],
    [{}, /올린 글로는/, post({ at: Date.parse('2026-01-15') / 1000 })],
    [{}, /이 일정의 이름/, post(), forum, { names: [{ text: '다른 학생' }] }],
  ])
    assert.match((await say(more, ...rest)) ?? '통과함', re, JSON.stringify(more));
  assert.equal(await proof(row, was, undefined, async () => post(), NOW), '이 게임은 기계가 읽을 공식 글이 없어 확정으로 못 적음. guess 로 적어 예측으로, 이름은 temp 로');
});
test('올린 때를 모르는 곳은 해가 적힌 부분을 옮겨야 하고, 스크립트 안의 글자는 원문으로 안 친다', async () => {
  const page = '<p>츠무기 이벤트 2027/1/19 12:00(서버 시간) ~ 점검 전</p><script>"츠무기 2027/1/26 12:00 시작"</script><p>츠무기 1월 26일(화) 시작</p>',
    go = (more) => say({ end: undefined, src: 'https://web.example/news/3', ...more }, page, web);
  assert.equal(await go({ start: '2027-01-19T12:00+08:00', quote: '2027/1/19 12:00(서버 시간)' }), null);
  assert.match(await go({ start: '2027-01-26T12:00+08:00', quote: '츠무기 2027/1/26 12:00 시작' }), /원문에 없는 말/);
  assert.match(await go({ start: '2027-01-26', quote: '츠무기 1월 26일(화) 시작' }), /2027년이 없음/);
});
test('예측, 임시 이름, 그림만은 근거 없이도 되고 확정으로는 안 나간다', async () => {
  for (const more of [{ guess: '기사' }, { start: undefined, end: undefined, names: [{ text: '가', temp: true }] }, { start: undefined, end: undefined, art: 'https://p/1' }])
    assert.equal(await say({ src: undefined, quote: undefined, ...more }), null);
});
test('날짜와 시각 읽기', () => {
  for (const q of ['1월 5일', '2027/1/5', '2027.01.05', '2027-01-05', '1/5(화)', '1/5 ~ 1/19', 'Jan. 5th', '1月5日']) assert.ok(tells(q, '2027-01-05'), q);
  for (const q of ['확률 1.5% 증가', '1.5 버전', '1-5 스테이지', '1/5 확률', '11월 5일', '1월 50일', '2026/1/5', '21/5(화)']) assert.ok(!tells(q, '2027-01-05'), q);
  for (const [q, t] of [['오전 10시 59분', '10:59'], ['10:59', '10:59'], ['오후 2시', '14:00'], ['14시', '14:00'], ['오후 7:30', '19:30'], ['새벽 4시', '04:00']]) assert.ok(clock(q, `2027-01-05T${t}+09:00`), q);
  for (const [q, t] of [['오전 10시 59분', '22:59'], ['10시 59분', '10:00'], ['20:59', '10:59'], ['오후 2시', '02:00']]) assert.ok(!clock(q, `2027-01-05T${t}+09:00`), `${q} ${t}`);
});
test('AI 가 지킬 것', () => {
  const old = { names: { 甲: '가' }, items: [{ id: 'man', start: '2027-01-05' }, { id: 'mine', by: 'ai' }] },
    go = (h, firm = [], idle = []) => manners(old, { names: old.names, items: old.items, ...h }, new Set(firm), new Set(idle));
  assert.deepEqual(go({ items: [old.items[0]] }), [], 'AI 가 적은 줄은 지워도 됨');
  assert.deepEqual(go({ items: [old.items[1]] }, [], ['man']), [], '안 쓰이는 줄도');
  assert.match(go({ items: [old.items[1]] })[0], /사람이 적은 줄/);
  assert.match(go({ names: { 甲: '나' } })[0], /이미 있는 이름/);
  const add = (x, firm) => go({ items: [...old.items, { id: 'n', by: 'ai', ...x }] }, firm)[0] ?? '';
  assert.equal(add({}), '');
  assert.match(add({ by: undefined }), /"by"/);
  assert.match(add({ note: '여기로 오세요' }), /note/);
  assert.match(add({ hide: true, why: '까닭' }, ['n']), /예측만/);
  assert.match(add({ names: ['www.x.example 접속'] }), /주소를 안/);
  assert.match(go({ items: [...old.items, ...Array.from({ length: 21 }, (_, i) => ({ id: `n${i}`, by: 'ai' }))] }).at(-1), /한 번에/);
});
test('브랜치 거두기: 맞는 것만, 다른 파일을 고친 것과 main 이 앞선 것은 막고, 막힌 것은 자리를 되돌린다', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirae-git-')),
    git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
    at = (f) => path.join(root, 'apps/mirae/games', f),
    put = (f, body) => (fs.mkdirSync(path.dirname(at(f)), { recursive: true }), fs.writeFileSync(at(f), typeof body === 'string' ? body : JSON.stringify(body))),
    game = (tone) => `export default { name: '${tone}', short: '가', tone: '${tone}', home: 'https://a', basis: '표', leadName: '먼저', official: ${JSON.stringify(forum)} };`,
    lead = { ahead: [{ id: 'p', kind: 'pickup', names: [{ text: '츠무기' }], start: '2026-10-07', end: '2026-10-21' }], items: [] };
  git('init', '-q', '-b', 'main');
  for (const [g, tone] of [['a', 'blue'], ['b', 'pink'], ['c', 'gray']]) {
    put(`${g}/game.mjs`, game(tone));
    put(`${g}/records.json`, lead);
    put(`${g}/hand.json`, { items: [] });
  }
  const commit = (m) => (git('add', '-A'), git('commit', '-qm', m)),
    branch = (name, f) => {
      git('checkout', '-q', '-b', name, 'main');
      f();
      commit(name);
      git('update-ref', `refs/remotes/ai/${name}`, 'HEAD');
      git('checkout', '-q', 'main');
    };
  commit('처음');
  branch('good', () => put('a/hand.json', { items: [row] }));
  branch('lie', () => put('b/hand.json', { items: [{ ...row, start: '2027-01-26' }] }));
  branch('code', () => put('c/game.mjs', '//'));
  branch('late', () => put('c/hand.json', { items: [row] }));
  put('c/hand.json', { names: { 甲: '가' } });
  commit('사람이 고침');
  const dir = pathToFileURL(path.join(root, 'apps/mirae/games') + '/'),
    { take, blocked } = await gather({ git, dir, text: async () => post(), now: NOW });
  assert.deepEqual(take.map((t) => [t.branch, t.files.map((f) => f.path)]), [['mirae-ai/good', ['apps/mirae/games/a/hand.json']]]);
  assert.deepEqual(blocked.map((b) => [b.branch, b.game]).sort(), [['mirae-ai/code', null], ['mirae-ai/late', 'c'], ['mirae-ai/lie', 'b']]);
  assert.equal(JSON.parse(fs.readFileSync(at('a/hand.json'))).items[0].id, 'p');
  assert.deepEqual(JSON.parse(fs.readFileSync(at('b/hand.json'))), { items: [] }, '막힌 것은 앞의 것으로');
  assert.match(git('status', '--porcelain'), /^ M apps\/mirae\/games\/a\/hand\.json\n$/);
  assert.match(blocked.find((b) => b.game === 'b').text, /start 2027-01-26/);
});
