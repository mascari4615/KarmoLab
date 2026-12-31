// 포트폴리오 굽기. 진짜 자료는 비공개라 여기서는 지어낸 자료로
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { publicData, render, timelineMarks } from '../scripts/build.mjs';

const work = (id, extra = {}) => ({ id, name: id, tier: 'more', category: '게임', year: '2024', period: '', summary: '', links: [], ...extra });
const sample = () => ({
  glossary: { '줄임': '줄임말 풀이' },
  profile: { name: '이름', nick: '별명', handles: 'One / Two', line: '한 줄 소개', intro: '', field: '분야', tech: '기술', email: 'a@example.com', avatar: 'https://example.com/a.png', links: [['GitHub', 'https://example.com/g']], accounts: [{ name: '계정', url: 'https://example.com/x' }, { name: '이름만', handle: 'id' }] },
  history: [{ name: '회사', kind: 'work', time: '2024 ~', points: [{ text: '공개 줄', sub: [] }, { text: '비밀 줄', sub: ['비밀 아래 줄'], private: true }] }],
  works: [
    work('big', { tier: 'main', order: 2, period: '2024-11-30', name: '줄임 작업' }),
    work('first', { tier: 'main', order: 1, period: '2022.01 ~', links: [['기록', 'https://example.com/r']] }),
    work('same', { tier: 'pick', summary: 'same' }),
    work('small', { made: ['</script><b>x'] }),
  ],
});

test('비공개 줄은 결과에 없다', () => {
  const { html, counts } = render(sample());
  assert.match(html, /공개 줄/);
  assert.doesNotMatch(html, /비밀/);
  assert.equal(counts.hidden, 2);
});

test('비공개 줄과 같은 글이 다른 칸에 있으면 멈춘다', () => {
  const data = sample();
  data.works[3].made = ['비밀 줄'];
  assert.throws(() => render(data), /비공개/);
});

test('단계마다 나뉘고 순서를 따른다', () => {
  const { html, counts } = render(sample());
  assert.deepEqual([counts.featured, counts.detailed, counts.rest], [2, 1, 1]);
  assert.ok(html.indexOf('class="card" href="#w/first"') < html.indexOf('class="card" href="#w/big"'));
});

test('날짜 표기는 점, 이름과 같은 요약은 뺀다', () => {
  const { works } = publicData(sample());
  assert.equal(works[0].period, '2024.11.30');
  assert.equal(works[2].summary, '');
});

test('id 가 겹치거나 단계가 틀리면 멈춘다', () => {
  const twice = sample();
  twice.works.push(work('big'));
  assert.throws(() => render(twice), /중복 id/);
  const wrong = sample();
  wrong.works[0].tier = 'top';
  assert.throws(() => render(wrong), /tier/);
});

test('어두운 화면에서 뒤집는 것은 흑백 로고뿐', () => {
  const data = sample();
  data.works.push(work('woodon', { tier: 'main', image: 'a.png', imageKind: '로고' }), work('color', { tier: 'main', image: 'b.png', imageKind: '로고' }));
  const { html } = render(data);
  assert.match(html, /<img class="fit mono" src="a\.png"/);
  assert.match(html, /<img class="fit" src="b\.png"/);
});

test('자료의 글이 태그로 새지 않는다', () => {
  const { html } = render(sample());
  assert.doesNotMatch(html, /<\/script><b>x/);
  const json = /id="site-data">([\s\S]*?)<\/script>/.exec(html)[1];
  assert.equal(JSON.parse(json).works[3].made[0], '</script><b>x');
});

test('다른 계정: 주소가 있으면 링크, 없으면 글자', () => {
  const { html } = render(sample());
  assert.match(html, /<li><a href="https:\/\/example\.com\/x"[^>]*>계정<\/a><\/li><li>이름만 <small>id<\/small><\/li>/);
});

test('연대표: 날짜가 없으면 빠지고, 이름표는 같은 줄에서 겹치지 않는다', () => {
  const marks = timelineMarks([
    { id: 'a', name: '작업 하나', period: '2022.01 ~' },
    { id: 'b', name: '작업 둘', period: '2022.02 ~' },
    { id: 'c', name: '날짜 없음', period: '처음부터' },
  ], 2026);
  assert.deepEqual(marks.map((m) => m.w.id), ['a', 'b']);
  assert.notEqual(marks[0].row, marks[1].row);
});

test('구운 폴더의 어느 파일에도 비공개 줄이 없다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portfolio-'));
  try {
    const file = path.join(dir, 'data.json');
    const out = path.join(dir, 'dist');
    fs.writeFileSync(file, JSON.stringify(sample()));
    execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/build.mjs', import.meta.url)), '--data', file, '--out', out]);
    const names = fs.readdirSync(out);
    for (const must of ['index.html', 'karmo.css', 'site.css', 'site.js']) assert.ok(names.includes(must), must);
    for (const name of names) assert.doesNotMatch(fs.readFileSync(path.join(out, name), 'utf8'), /비밀|"private"/, name);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('밝은 화면의 색은 소개 장 정본과 같고, 색은 정본의 것만 쓴다', () => {
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  const light = (css) => /\/\* 밝은 화면: [\s\S]*?\/\* 밝은 화면 끝 \*\//.exec(css)?.[0];
  const mine = read('../src/site.css');
  assert.ok(light(mine));
  assert.equal(light(mine), light(read('../../site-router/home/canon.css')));
  assert.doesNotMatch(mine, /#[0-9a-f]{3,8}\b(?=[^{}]*[;}])/i);
});
