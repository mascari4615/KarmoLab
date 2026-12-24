import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

/* 그림일지 셈 (주소, 날짜, 배치, 고친 것 얹기, 원문 표시). 화면은 dash-journal-room.test.mjs
   여기 나오는 날과 글은 전부 지어낸 것 */
const app = fileURLToPath(new URL('../', import.meta.url));
const out = await build({
  stdin: { contents: "export * from './src/widgets/mydash/journal-data'; export { split, longest, fit } from './src/widgets/mydash/journal-edit'; export { apartText, clip, rawHtml, storySize } from './src/widgets/mydash/journal-view'; export { holdOf } from './src/widgets/mydash/journal-play';", resolveDir: app },
  bundle: true, write: false, format: 'esm', platform: 'browser', target: ['es2020'], logLevel: 'silent', loader: { '.css': 'text' },
});
const dir = await mkdtemp(join(tmpdir(), 'journal-'));
await writeFile(join(dir, 'journal.mjs'), out.outputFiles[0].text);
const J = await import(pathToFileURL(join(dir, 'journal.mjs')).href);

const DAYS = ['2028-05-20', '2028-05-22', '2029-02-28', '2029-05-18', '2029-05-19', '2029-12-31', '2030-01-01', '2030-01-07', '2030-05-19'];
const rec = (d, over = {}) => ({ d, k: 'big', t: ['우산을', '또 두고 옴'], w: 3, x: '우산을 두고 왔다.', ...over });

test('주소와 자리가 오가도 같고, 모르는 주소는 전부 보기', () => {
  const places = [
    { view: 'all' }, { view: 'year', y: 2030 }, { view: 'month', m: '2030-01' }, { view: 'span', from: '2029-12-31', to: '2030-01-06' },
    { view: 'day', d: '2030-01-07' }, { view: 'sets' }, { view: 'set', id: 'umbrella' }, { view: 'find', q: '우산 2/3%' },
  ];
  for (const p of places) {
    assert.deepEqual(J.placeOf(J.partsOf(p)), p);
    assert.deepEqual(J.placeOf(J.hrefOf(p).slice(1).split('/').slice(1).map(decodeURIComponent)), p);
  }
  for (const bad of ['2030-13', '2030-02-30', '2030-01-07~2030-01-01', 'x', '20300107', '2030-1-7']) assert.deepEqual(J.placeOf([bad]), { view: 'all' }, bad);
});

test('앞뒤로 넘기면 기록이 빈 기간은 건너뛰고, 끝에서는 멈춤', () => {
  assert.deepEqual(J.step({ view: 'day', d: '2028-05-22' }, 1, DAYS), { view: 'day', d: '2029-02-28' });
  assert.deepEqual(J.step({ view: 'day', d: '2029-01-01' }, -1, DAYS), { view: 'day', d: '2028-05-22' });
  assert.deepEqual(J.step({ view: 'month', m: '2028-05' }, 1, DAYS), { view: 'month', m: '2029-02' });
  assert.deepEqual(J.step({ view: 'year', y: 2029 }, -1, DAYS), { view: 'year', y: 2028 });
  const week = J.zoomTo('week', '2030-01-01');
  assert.deepEqual(week, { view: 'span', from: '2029-12-31', to: '2030-01-06' });
  assert.deepEqual(J.step(week, 1, DAYS), { view: 'span', from: '2030-01-07', to: '2030-01-13' });
  assert.deepEqual(J.step({ view: 'span', from: '2028-05-20', to: '2028-05-22' }, 1, DAYS), { view: 'span', from: '2029-02-28', to: '2029-03-02' });
  assert.equal(J.step({ view: 'day', d: '2030-05-19' }, 1, DAYS), null);
  assert.equal(J.step({ view: 'year', y: 2028 }, -1, DAYS), null);
  assert.equal(J.step({ view: 'all' }, 1, DAYS), null);
});

test('지난 해들의 오늘. 그날이 없으면 사흘 안의 가까운 날, 2월 29일도 안 죽음', () => {
  assert.deepEqual(J.pastDays('2030-05-20', DAYS, 2), [['2029-05-19', '1년 전 5.19 토'], ['2028-05-20', '2년 전 오늘']]);
  assert.deepEqual(J.pastDays('2030-05-20', DAYS, 9).map((v) => v[0]), ['2029-05-19', '2028-05-20', '2029-05-18', '2028-05-22']);
  assert.deepEqual(J.pastDays('2032-02-29', DAYS, 4).map((v) => v[0]), ['2029-02-28']);
  assert.deepEqual(J.pastDays('2030-05-20', [], 4), []);
  assert.deepEqual(J.sameDays('2029-05-19', DAYS), [['2030-05-19', 1]]);
});

test('배치는 겹침도 넘침도 없고, 글 자리도 안 겹침', () => {
  for (const [w, h] of [[1660, 990], [2300, 1350], [900, 700]]) for (const text of [true, false]) for (let n = 1; n <= 40; n++) {
    const weights = Array.from({ length: n }, (_, i) => (i === 0 ? 5 : 1 + ((i * 7) % 5)));
    const p = J.arrange(weights, { w, h }, { gap: 4, text, fixed: [0] });
    const seen = new Set(); const at = `${w}x${h} ${n}칸 ${text ? '글' : ''}`;
    const put = (c, r) => { assert.ok(c >= 0 && c < p.cols && r >= 0 && r < p.rows, at + ' 넘침'); const k = c + ',' + r; assert.ok(!seen.has(k), at + ' 겹침 ' + k); seen.add(k); };
    assert.equal(p.spots.filter(Boolean).length, n, at);
    assert.equal(p.spots[0].size, 2, at + ' 표지는 큰 칸');
    p.spots.forEach((s) => { for (let x = 0; x < s.size; x++) for (let y = 0; y < s.size; y++) put(s.col + x, s.row + y); });
    if (text) for (let x = 0; x < p.rest.cols; x++) for (let y = 0; y < 2; y++) put(p.rest.col + x, p.rest.row + y);
    // 날짜 차례. 뒤의 날이 위 띠로 가지 않고, 띠 안에서는 앞의 날이 오른쪽에 있지 않음 (이어진 작은 칸의 윗줄과 아랫줄만 예외)
    p.spots.forEach((s, i) => { const b = p.spots[i - 1]; if (!b) return; const [r, q] = [Math.floor(s.row / 2), Math.floor(b.row / 2)]; assert.ok(r > q || (r === q && (s.col > b.col || (s.size === 1 && b.size === 1 && s.row > b.row))), at + ' 차례 ' + i); });
  }
});

test('며칠짜리 기간은 이야기까지 한 화면에 들어가는 가장 큰 그림', () => {
  const [cols, wide] = J.storySize(8, 120, 1660, 990);
  assert.ok(cols >= 3 && wide * cols <= 1660);
  const [, few] = J.storySize(2, 60, 1660, 990);
  assert.ok(few > wide, '날이 적으면 더 큼');
});

test('고친 것은 날마다 마지막 것만. 처음 것으로 되돌리기, 깨진 파일 거르기', () => {
  const first = rec('2030-01-01', { hl: '또', c: 'smug' });
  const list = [
    { type: 'journal-edit', d: '2030-01-01', at: 2, set: { k: 'low', t: ['고양이가 범인'], c: 'cry' } },
    { type: 'journal-edit', d: '2030-01-01', at: 1, set: { k: 'cap', t: ['먼저 고친 것'] } },
  ];
  const now = J.applyEvent(first, J.lastEvents(list).get('2030-01-01'));
  assert.deepEqual([now.k, now.t, now.c, now.hl, now.x, now.w], ['low', ['고양이가 범인'], 'cry', undefined, first.x, 3]);
  assert.deepEqual(J.applyEvent(first, J.lastEvents([...list, { type: 'journal-edit', d: '2030-01-01', at: 3, set: null }]).get('2030-01-01')), first);
  assert.deepEqual(J.applyEvent(first, { type: 'journal-edit', d: first.d, at: 4, set: { hl: '우산' } }), first, '글 없는 것은 안 얹음');
  assert.equal(J.isEvent({ type: 'journal-edit', d: '2030-02-30', at: 1, set: null }), false);
  assert.equal(J.isEvent({ type: 'bookmark', d: '2030-01-01', at: 1, set: null }), false);
  assert.equal(J.isEvent(null), false);
});

test('원문에서 고른 말 찾기는 띄어쓰기와 문장부호가 달라도 되고, 글은 한 자도 안 잃음', () => {
  const text = '- 오늘은 우산을 , 또 두고 왔다!! 🌂 (세 번째)';
  const cut = J.cut(text, ['우산을 또 두고 왔다']);
  assert.equal(cut.map((v) => v[0]).join(''), text);
  assert.deepEqual(cut.filter((v) => v[1]).map((v) => v[0]), ['우산을 , 또 두고 왔다']);
  assert.equal(J.cut(text, ['🌂']).some((v) => v[1]), false, '글자가 없는 말은 안 칠함');
  assert.equal(J.has('GAME Over', 'game over'), true);
  assert.equal(J.has('아무 말', '!!'), false);
  assert.equal(J.hitLine(['우산 없음', '비 옴 우산 있음'], J.wordsOf('우산  비')), '비 옴 우산 있음');
});

test('화면에 넣는 원문은 태그가 안 됨', () => {
  const html = J.rawHtml({ diary: ['<img src=x onerror=1>', ' 들여 쓴 줄'], chat: [['09:10', '<b>말', 1]], posts: [['글 <i>', 'javascript:alert(1)']], saved: { n: 1, list: [['저장', 'https://example.com/a"b']] }, pics: [['a1', '"><script>']] }, ['들여']);
  assert.doesNotMatch(html, /<img src=x|<b>말|<script|javascript:/);
  assert.match(html, /&lt;img src=x onerror=1&gt;/);
  assert.match(html, /<mark>들여<\/mark>/);
  assert.doesNotMatch(J.clip('<u>우산</u>', ['우산']), /<u>/);
});

test('기간 표지는 큰 숫자와 그 기간의 한마디', () => {
  const recs = [rec('2030-01-01', { c: 'smug', p: 'img:a' }), rec('2030-01-07', { k: 'cap', t: ['비가 온다'], w: 5, c: 'cry' })];
  const month = J.coverFor({ view: 'month', m: '2030-01' }, recs, '비 오는 달', ['2030-01-07']);
  assert.deepEqual([month.k, month.n, month.g, month.t, month.c, month.p], ['vol', '1', '2030년', ['비 오는 달'], 'cry|smug', 'img:a']);
  assert.equal(J.coverFor({ view: 'month', m: '2030-01' }, recs, 'x', [], true).g, undefined);
  assert.deepEqual(J.coverFor({ view: 'span', from: '2030-01-01', to: '2030-01-07' }, recs).n, '1~7');
  assert.equal(J.coverFor({ view: 'year', y: 2030 }, []), null);
});

test('떠나보낸 날이 있는 기간은 조용한 표지. 글과 사진은 그날 것만', () => {
  const recs = [rec('2030-02-01', { p: 'img:sea', w: 4 }), rec('2030-02-02', { k: 'still', t: ['나는 옆에 앉아', '머리를 쓰다듬었다'], w: 5, c: undefined, p: undefined })];
  const s = J.coverFor({ view: 'span', from: '2030-02-01', to: '2030-02-07' }, recs);
  assert.deepEqual([s.q, s.t, s.p], [true, ['머리를 쓰다듬었다'], undefined]);
  assert.equal(J.coverFor({ view: 'span', from: '2030-02-01', to: '2030-02-07' }, recs.slice(0, 1)).q, undefined);
});

test('자 위의 자리. 날은 차례대로, 가장 가까운 칸을 고름', () => {
  const rail = J.railOf(DAYS, 2);
  rail.at.forEach((v, i) => { if (i) assert.ok(v > rail.at[i - 1]); });
  assert.ok(rail.ahead[0] > rail.at[rail.at.length - 1] && rail.ahead[1] < rail.size);
  rail.at.forEach((v, i) => assert.equal(J.nearest(rail.at, v + 0.2), i));
  assert.equal(J.nearest(rail.at, -5), 0);
  assert.equal(J.nearest(rail.at, 1e6), DAYS.length - 1);
});

test('긴 글은 낱말 사이에서 끊고 줄 수를 안 넘김', () => {
  assert.deepEqual(J.split('우산을 또 두고 왔다', [9, 9, 9]), ['우산을 또 두고', '왔다']);
  for (const room of [[9, 9, 9], [17, 17], [20, 20]]) for (const text of ['한마디', '아주 길게 늘어지는 글이라 어디에서 끊어야 할지 모르겠는 하루였다', '띄어쓰기없이아주길게이어지는말도있음']) {
    const lines = J.split(text, room);
    assert.ok(lines.length <= room.length, text); assert.equal(lines.join(' '), text);
  }
  assert.equal(J.longest(['우산을 또', '두고 왔다']), '우산을');
  assert.equal(J.longest(['하나']), undefined);
});

test('재생은 기억할 만한 날부터 고르되 날짜 차례', () => {
  const recs = Array.from({ length: 200 }, (_, i) => rec(J.plus('2030-01-01', i), { w: i % 10 === 0 ? 5 : 1 }));
  const list = J.playlist(recs, 60);
  assert.equal(list.length, 60);
  assert.equal(list.filter((r) => r.w === 5).length, 20);
  list.forEach((r, i) => { if (i) assert.ok(r.d > list[i - 1].d); });
  assert.ok(J.holdOf('') < J.holdOf('가'.repeat(80)) && J.holdOf('가'.repeat(900)) <= 5200);
  assert.deepEqual([J.apartText(3), J.apartText(100), J.apartText(800)], ['3일 뒤', '3달 뒤', '2년 뒤']);
});

test('해는 1900 년대와 2000 년대만. 없는 해나 너무 긴 기간은 전부 보기', () => {
  for (const a of ['0123', '0000-05', '9999-12-31', '2030-01-01~9999-12-31', '2030-02-31', '2030-13']) assert.deepEqual(J.placeOf([a]), { view: 'all' }, a);
});

test('원문에서 고른 긴 줄은 썸네일에 들어갈 만큼만, 낱말 끝에서 자름', () => {
  const room = [10, 10]; assert.equal(J.fit('우산을 두고 왔다', room), '우산을 두고 왔다');
  const long = '비가 온다고 해서 우산을 챙겼는데 버스에 두고 내린 것을 집 앞에서 알았다'; const got = J.fit(long, room);
  assert.ok(got.length <= 30 && long.startsWith(got + ' '), got);
  assert.equal(J.fit('가'.repeat(50), room), '가'.repeat(30));
});
