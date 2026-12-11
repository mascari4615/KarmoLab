import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

/* Dash 커리어 방. 정본 형식은 memo data/career/README.md.
   MEMO_DIR 를 주면 실제 memo 정본으로도 한 번 그린다 (CI 에는 memo 가 없어 건너뜀). */
const base = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({ stdin: { contents: `import './src/widgets/mydash/career'; import { parseVariants } from './src/widgets/mydash/career'; window.test = { parseVariants };`, resolveDir: base }, bundle: true, write: false, format: 'iife', logLevel: 'silent', loader: { '.css': 'text' } });

const md = (ids, extra = '') => ids.map((id) => `## ${id}. ${id} 제목\n\n- 중심: ${id} 중심\n- 장점: ${id} 장점\n\n<!-- answer:${id} -->\n${id} 본문 첫 줄${extra}\n둘째 줄\n<!-- /answer:${id} -->\n`).join('\n');
const fixture = {
  'data/career/applications.json': { applications: [{ id: 'acme-2026', company: '<b>Acme</b>', role: '인턴', status: 'drafting', deadline: '2099-01-01T00:00:00+09:00', links: [{ label: 'bad', url: 'javascript:alert(1)' }, { label: '공고', url: 'https://example.com/a' }], draftsDir: 'career/x', caseIds: ['c1'], picks: { 1: 'B' }, emphasis: [{ title: '일반', body: '본문' }, { title: '확인<b>', body: '조건', warn: true }], questions: [{ id: 1, title: '동기', limit: 700, prompt: '왜?', file: 'q1.md', hint: '보는 것' }, { id: 2, title: '분석', limit: 700, prompt: '게임', paused: true }, { id: 3, title: '짧게', limit: 10, prompt: '짧게', file: 'q3.md' }] }] },
  'data/career/cases.json': { cases: [{ id: 'c1', company: 'Acme', role: '개발', period: '2021', kind: 'essay', stage: '서류', source: '출처', url: 'https://example.com/c', takeaway: '요점', answers: [{ question: 'Q<img src=x>', answer: 'A', note: 'N' }] }] },
  'career/x/q1.md': md(['A', 'B', 'C']),
  'career/x/q3.md': md(['A'], ' 긴 본문이라 제한 초과'),
};

function screen(t, files, extraRepo = {}) {
  const dom = new JSDOM('<html lang="ko"><main id="root"></main></html>', { url: 'http://localhost/dash/#career', runScripts: 'outside-only', pretendToBeVisual: true });
  const dispose = [];
  t.after(() => { dispose.forEach((fn) => fn()); dom.window.close(); });
  const w = dom.window;
  w.eval(bundle.outputFiles[0].text);
  const panel = w.KarmoDash.panels.find((p) => p.id === 'career');
  const root = w.document.getElementById('root');
  const get = (path) => { if (!(path in files)) throw Object.assign(Error('notfound ' + path), { kind: 'notfound' }); return files[path]; };
  const ctx = {
    root,
    repo: { readJson: async (p) => structuredClone(get(p)), readText: async (p) => get(p), ...extraRepo },
    repoInfo: { owner: 'o', repo: 'memo', branch: 'main' },
    status() {}, setCount() {}, openItem() {}, isCurrent: () => true, onDispose: (fn) => dispose.push(fn), ghToken: async () => null,
  };
  return { w, root, ctx, panel };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

test('parseVariants reads any letter count and skips empty bodies', (t) => {
  const { w } = screen(t, fixture);
  const vs = w.test.parseVariants(md(['A', 'B', 'C', 'D']) + '\n## E. 빈 안\n\n<!-- answer:E -->\n<!-- /answer:E -->\n');
  assert.equal(vs.map((v) => v.id).join(''), 'ABCD');
  assert.equal(vs[0].focus, 'A 중심');
  assert.equal(vs[0].text, 'A 본문 첫 줄\n둘째 줄');
});

test('drafts tab shows questions, picks, counts and escapes data', async (t) => {
  const { root, ctx, panel } = screen(t, fixture);
  await panel.render(ctx);
  await settle();
  assert.equal(root.querySelectorAll('.cr-qbtn').length, 3);
  assert.equal(root.querySelectorAll('.cr-variant').length, 3);
  assert.equal(root.querySelector('.cr-picked .cr-id').textContent, 'B');
  assert.match(root.querySelector('.cr-prog').textContent, /1\s*\/ 2/);
  assert.equal(root.querySelectorAll('b b, img[src=x], a[href^="javascript"]').length, 0);
  assert.match(root.querySelector('.cr-head').textContent, /D-\d+/);
  root.querySelector('[data-q="1"]').click();
  await settle();
  assert.match(root.querySelector('.cr-variants').textContent, /보류/);
  root.querySelector('[data-q="2"]').click();
  await settle();
  assert.match(root.querySelector('.cr-variant footer').textContent, /초과/);
});

test('picking writes one event and earlier events override the canon', async (t) => {
  const events = { 'career/picks/acme-2026/1-aaaaaa-0001.json': { type: 'career-pick', app: 'acme-2026', q: 1, pick: 'C', at: 1 } };
  const put = [];
  const { root, ctx, panel } = screen(t, { ...fixture, ...events }, {
    eventsBranch: 'ev', deviceId: 'abcdef', nonce: '0a0b',
    tree: async () => Object.keys(events).map((path) => ({ path, name: path.split('/').pop(), type: 'file', size: 1 })),
    putNewJson: async (path, value) => { put.push({ path, value }); },
    enqueueJson() { throw new Error('should not queue'); },
  });
  await panel.render(ctx);
  await settle();
  assert.equal(root.querySelector('.cr-picked .cr-id').textContent, 'C');
  root.querySelector('.cr-variant:not(.cr-picked) [data-pick="A"]').click();
  await settle(); await settle();
  assert.equal(put.length, 1);
  assert.match(put[0].path, /^career\/picks\/acme-2026\/\d+-abcdef-0a0b\.json$/);
  assert.deepEqual({ ...put[0].value, at: 0 }, { type: 'career-pick', app: 'acme-2026', q: 1, pick: 'A', at: 0 });
  assert.equal(root.querySelector('.cr-picked .cr-id').textContent, 'A');
  assert.match(root.querySelector('.cr-status').textContent, /저장함/);
  root.querySelector('.cr-picked [data-pick="A"]').click();
  await settle(); await settle();
  assert.equal(put[1].value.pick, null);
  assert.equal(root.querySelectorAll('.cr-picked').length, 0);
});

test('points tab puts warnings first and questions show the hint', async (t) => {
  const { w, root, ctx, panel } = screen(t, fixture);
  await panel.render(ctx);
  await settle();
  assert.match(root.querySelector('.cr-hint').textContent, /보는 것/);
  root.querySelector('[data-tab="points"]').click();
  await settle();
  const cards = root.querySelectorAll('.cr-point');
  assert.equal(cards.length, 2);
  assert.ok(cards[0].classList.contains('cr-warn'));
  assert.equal(root.querySelectorAll('.cr-point b').length, 0);
  assert.equal(decodeURIComponent(w.location.hash), '#career/acme-2026/points');
});

test('cases tab lists linked cases and the hash keeps the tab', async (t) => {
  const { w, root, ctx, panel } = screen(t, fixture);
  await panel.render(ctx);
  root.querySelector('[data-tab="cases"]').click();
  await settle();
  assert.equal(root.querySelectorAll('.cr-case').length, 1);
  assert.equal(root.querySelectorAll('.cr-case li').length, 1);
  assert.equal(root.querySelectorAll('img[src=x]').length, 0);
  assert.equal(decodeURIComponent(w.location.hash), '#career/acme-2026/cases');
});

const posting = (o) => ({ key: 'x:1', source: 'x', company: 'Acme', title: '클라이언트', url: 'https://example.com/p', duty: '클라이언트', level: '신입', levelNote: null, employment: '정규직', location: null, opens: null, closing: '채용시', startDate: null, military: null, stack: [], portfolioRequired: null, summary: null, bodyIsImage: false, bodyUnavailable: false, ...o });
const postingsDoc = { collectedAt: '2026-12-09T18:24:00+09:00', count: 4, sources: [{ source: 'x', label: '출처 <b>x</b>', listed: 4, read: 4, unreadable: ['못 읽음 1'] }], items: [posting({ key: 'x:1' }), posting({ key: 'x:2', company: '<i>Beta</i>', title: '서버', employment: '인턴', closing: '~01/09', url: 'javascript:alert(1)', portfolioRequired: true }), posting({ key: 'x:3', title: '본문 그림', bodyIsImage: true }), posting({ key: 'x:4', company: 'Beta2', title: '기획', level: '경력3년↑' })] };

test('postings view shows every posting by default, escapes values and filters on input', async (t) => {
  const files = { ...fixture, 'data/career/postings.json': postingsDoc };
  const { w, root, ctx, panel } = screen(t, files);
  await panel.render(ctx);
  root.querySelector('[data-mode="postings"]').click();
  await settle();
  assert.equal(decodeURIComponent(w.location.hash), '#career/postings');
  assert.equal(root.querySelectorAll('.cr-prow').length, 4, '기본은 거르지 않고 전부');
  assert.match(root.querySelector('.cr-pcount').textContent, /4건 보임 \/ 전체 4건/);
  assert.equal(root.querySelectorAll('.cr-plistwrap b > b, .cr-plistwrap b > i, .cr-pbar b').length, 0, '값은 이스케이프');
  const bad = [...root.querySelectorAll('.cr-prow')].find((r) => r.textContent.includes('서버'));
  assert.equal(bad.querySelector('a'), null, 'javascript: 링크는 버림');
  assert.ok(root.querySelector('.cr-prow a[href="https://example.com/p"]'));
  assert.match(root.textContent, /포트폴리오 필수/);
  assert.match(root.textContent, /본문 이미지/);
  assert.match(root.textContent, /못 읽음 1/);
  const q = root.querySelector('[data-pf="q"]');
  q.value = '서버';
  q.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(root.querySelectorAll('.cr-prow').length, 1);
  assert.match(root.querySelector('.cr-pcount').textContent, /필터 적용 중/);
  q.value = '';
  q.dispatchEvent(new w.Event('input', { bubbles: true }));
  const emp = root.querySelector('[data-pf="employment"]');
  emp.value = '인턴';
  emp.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.equal(root.querySelectorAll('.cr-prow').length, 1);
  emp.value = '';
  emp.dispatchEvent(new w.Event('change', { bubbles: true }));
  const closing = root.querySelector('[data-pf="closing"]');
  closing.value = 'dated';
  closing.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.equal(root.querySelectorAll('.cr-prow').length, 1, '날짜 있는 마감만');
  root.querySelector('[data-mode="apps"]').click();
  await settle();
  assert.ok(root.querySelector('.cr-tabs'));
  assert.equal(decodeURIComponent(w.location.hash), '#career/acme-2026/drafts');
});

test('postings view hides excluded postings by default and shows them with the reason on request', async (t) => {
  const ex = [{ rule: 'casino', field: 'title', match: '카지노' }];
  const doc = { ...postingsDoc, count: 3, items: [posting({ key: 'x:1' }), posting({ key: 'x:2', company: 'Casi', title: '소셜 카지노 클라이언트', excluded: ex }), posting({ key: 'x:3', company: 'Vee', title: '일반', excluded: [{ rule: 'vr', field: 'duty', match: 'VR·' }, 7, null] })] };
  const { w, root, ctx, panel } = screen(t, { ...fixture, 'data/career/postings.json': doc });
  await panel.render(ctx);
  root.querySelector('[data-mode="postings"]').click();
  await settle();
  assert.equal(root.querySelectorAll('.cr-prow').length, 1, '제외 표시된 공고는 기본으로 숨김');
  assert.match(root.querySelector('.cr-pcount').textContent, /1건 보임 \/ 전체 3건 \(제외 규칙으로 2건 숨김\)/);
  assert.doesNotMatch(root.querySelector('.cr-pcount').textContent, /필터 적용 중/);
  assert.ok(![...root.querySelectorAll('.cr-pbar option')].some((o) => o.textContent.startsWith('Casi')), '회사 선택지에도 숨긴 공고는 세지 않음');
  const h = root.querySelector('[data-pf="hidden"]');
  h.value = 'show';
  h.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.equal(root.querySelectorAll('.cr-prow').length, 3);
  assert.match(root.textContent, /제외: 카지노 \(카지노\)/);
  h.value = 'only';
  h.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.equal(root.querySelectorAll('.cr-prow').length, 2);
  assert.match(root.querySelector('.cr-pcount').textContent, /필터 적용 중/);
});

test('postings view coerces odd JSON shapes instead of trusting them', async (t) => {
  const odd = { collectedAt: 5, sources: [{ source: 'x', read: '<img src=x onerror=alert(1)>', unreadable: 'str' }, null], items: [null, 3, { title: '<img src=x>', stack: 'Unity', company: 7, closing: { a: 1 }, level: ['x'] }] };
  const { root, ctx, panel } = screen(t, { ...fixture, 'data/career/postings.json': odd });
  const w = root.ownerDocument.defaultView;
  w.location.hash = '#career/postings';
  await panel.render(ctx);
  await settle();
  assert.equal(root.querySelectorAll('.cr-prow').length, 1, '객체가 아닌 줄은 버림');
  assert.equal(root.querySelectorAll('img').length, 0, '문자열 칸의 태그는 글자로');
  assert.match(root.querySelector('.cr-pnote').textContent, /읽음 0/);
});

test('postings view opens from the hash and survives a missing file', async (t) => {
  const { w, root, ctx, panel } = screen(t, fixture);
  w.location.hash = '#career/postings';
  await panel.render(ctx);
  await settle();
  assert.match(root.querySelector('.cr-empty').textContent, /못 읽었어요/);
  assert.ok(root.querySelector('[data-mode="apps"]'));
});

test('real memo canon renders when MEMO_DIR is given', { skip: !process.env.MEMO_DIR }, async (t) => {
  const dir = process.env.MEMO_DIR;
  const read = async (p) => readFile(`${dir}/${p}`, 'utf8');
  const apps = JSON.parse(await read('data/career/applications.json'));
  const files = { 'data/career/applications.json': apps, 'data/career/cases.json': JSON.parse(await read('data/career/cases.json')) };
  if (existsSync(`${dir}/data/career/postings.json`)) files['data/career/postings.json'] = JSON.parse(await read('data/career/postings.json'));
  if (existsSync(`${dir}/data/career/industry-intel.json`)) files['data/career/industry-intel.json'] = JSON.parse(await read('data/career/industry-intel.json'));
  for (const a of apps.applications) for (const q of a.questions) if (q.file && existsSync(`${dir}/${a.draftsDir}/${q.file}`)) files[`${a.draftsDir}/${q.file}`] = await read(`${a.draftsDir}/${q.file}`);
  const { root, ctx, panel } = screen(t, files);
  await panel.render(ctx);
  await settle();
  const total = { variants: 0 };
  for (let i = 0; i < apps.applications[0].questions.length; i++) {
    root.querySelector(`[data-q="${i}"]`).click();
    await settle();
    total.variants += root.querySelectorAll('.cr-variant').length;
    assert.equal(root.querySelectorAll('.cr-over').length, 0);
  }
  if (files['data/career/industry-intel.json']) {
    root.querySelector('[data-tab="intel"]').click();
    await settle();
    const cur = root.querySelector('[data-ig][aria-current="true"] b');
    console.log('real intel groups', root.querySelectorAll('[data-ig]').length, 'default', cur && cur.textContent, 'items', root.querySelectorAll('.cr-intel-sec > ul > li').length);
    assert.ok(root.querySelectorAll('.cr-intel-sec > ul > li').length > 0);
  }
  if (files['data/career/postings.json']) {
    root.querySelector('[data-mode="postings"]').click();
    await settle();
    const doc = files['data/career/postings.json'];
    console.log('real postings', doc.items.length, 'rows', root.querySelectorAll('.cr-prow').length);
    const hiddenN = doc.items.filter((x) => Array.isArray(x.excluded) && x.excluded.length).length;
    assert.equal(root.querySelectorAll('.cr-prow').length, doc.items.length - hiddenN, '실제 수집본도 제외 표시 말고는 전부');
  }
  console.log('real canon variants', total.variants);
  assert.ok(total.variants > 0);
});

test('intel tab lists groups, filters by level, links posts and escapes text', async (t) => {
  const intel = { lastRun: '2026-11-12', source: { companies: 'career/i/companies.md' }, groups: [
    { name: '업계 전반', sections: [{ title: '채용', items: [{ text: '공고 절반 `[한 명]` (gj78226)', level: '한 명', sub: [] }] }] },
    { name: 'Acme, 다른곳', sections: [{ title: '소식', items: [
      { text: '감축 보도 `[공식]` ([기사](https://example.com/n)) [조사](../other.md)', level: '공식', sub: ['세부 <img src=x>'] },
      { text: '야근 많음 [반복] [bad](javascript:alert(1))', level: '반복', sub: [] },
    ] }] },
  ] };
  const { w, root, ctx, panel } = screen(t, { ...fixture, 'data/career/industry-intel.json': intel });
  await panel.render(ctx);
  await settle();
  root.querySelector('[data-tab="intel"]').click();
  await settle();
  assert.equal(root.querySelectorAll('[data-ig]').length, 2);
  root.querySelector('[data-ig="1"]').click();
  await settle();
  assert.equal(root.querySelector('[data-ig][aria-current="true"] b').textContent, 'Acme, 다른곳');
  assert.equal(root.querySelectorAll('.cr-intel-sec > ul > li').length, 2);
  assert.equal(root.querySelector('.cr-lv').textContent, '공식');
  assert.doesNotMatch(root.querySelector('.cr-intel').textContent, /\[공식\]/);
  assert.equal(root.querySelector('.cr-intel a').getAttribute('href'), 'https://example.com/n');
  assert.equal(root.querySelectorAll('.cr-intel a')[1].getAttribute('href'), 'https://github.com/o/memo/blob/main/career/other.md');
  assert.equal(root.querySelectorAll('img[src=x], a[href^="javascript"]').length, 0);
  root.querySelector('[data-il="반복"]').click();
  await settle();
  assert.equal(root.querySelectorAll('.cr-intel-sec > ul > li').length, 1);
  root.querySelector('[data-ig="0"]').click();
  await settle();
  assert.equal(root.querySelectorAll('.cr-empty').length, 1);
  root.querySelector('[data-il=""]').click();
  await settle();
  assert.match(root.querySelector('.cr-intel a').getAttribute('href'), /no=78226$/);
  assert.equal(decodeURIComponent(w.location.hash), '#career/acme-2026/intel');
});
