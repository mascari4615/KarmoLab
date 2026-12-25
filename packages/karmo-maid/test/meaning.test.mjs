import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { JsonlFileMemory, meaningMemory, measureWithSmallModel, similarity } from '../dist/index.js';

/* 진짜 모델은 시험에서 안 쓴다. 뜨는 데 수십 초 걸리고, 남의 모델이 바뀌면 우리 시험이
   빨개지는 건 우리 고장이 아니다. 대신 **꺼내는 규칙**과 **준비 안 됐을 때**를 잠근다.
   가짜 뜻 = 낱말 몇 개를 축으로 삼은 벡터. 진짜 모델이 얼마나 맞히나는 `meaning-answers.test.mjs`. */
const axis = ['매움', '음식', '날씨', '게임'];
const fakeMeasure = (table, model = '가짜') => ({
  model,
  measure: async (content) => {
    const value = table[content];
    if (value === undefined) return null;
    const length2 = Math.hypot(...value) || 1;
    return value.map((v) => v / length2);
  },
});

const table2 = {
  '마라탕은 매워서 못 먹어': [1, 1, 0, 0],
  '매운 음식 싫어함': [1, 0.9, 0, 0],
  '오늘 날씨 좋다': [0, 0, 1, 0],
  '저번에 못 먹는다고 한 게 뭐였지': [0.9, 1, 0, 0],
  '내일은 비가 온대': [0, 0.1, 1, 0],
  '주말에 게임 하나 샀어': [0.1, 0, 0, 1],
  '어제 새벽까지 게임했어': [0, 0, 0.1, 1],
};
const line = (text, at = 1) => ({ role: 'sensed', channel: 'web', text, at });
/** 견줄 딴 얘기. 뜻으로 찾기는 나머지보다 혼자 튀는 말만 꺼냄 */
const others = ['오늘 날씨 좋다', '내일은 비가 온대', '주말에 게임 하나 샀어', '어제 새벽까지 게임했어'].map((text) => line(text));
const small = { gap: 0.3, least: 4 };

const newFile = () => join(mkdtempSync(join(tmpdir(), 'meaning-')), '뜻-색인.json');

test('낱말이 하나도 안 겹쳐도 뜻으로 찾는다', async () => {
  const meaning = new meaningMemory({ measure: fakeMeasure(table2), ...small });
  await meaning.store([line('마라탕은 매워서 못 먹어'), ...others]);
  const produced = await meaning.find('저번에 못 먹는다고 한 게 뭐였지');
  assert.equal(produced.length, 1, `나온 것: ${JSON.stringify(produced)}`);
  assert.equal(produced[0].text, '마라탕은 매워서 못 먹어');
});

test('안 닮은 건 안 꺼낸다. 맞는 것이 없으면 조용하다', async () => {
  const meaning2 = new meaningMemory({ measure: fakeMeasure(table2), ...small });
  await meaning2.store(others);
  assert.deepEqual(await meaning2.find('매운 음식 싫어함'), []);
});

test('점수가 다 같이 높으면 안 꺼낸다. 짧은 한국어는 상관없는 말끼리도 점수가 높다', async () => {
  const near = { '물음이다': [1, 0.3, 0, 0] };
  const lines = [];
  for (let i = 0; i < 20; i += 1) {
    near[`고만고만하게 닮은 말 ${i}`] = [1, 0.3 + i * 0.01, 0, 0];
    lines.push(line(`고만고만하게 닮은 말 ${i}`));
  }
  const alike = new meaningMemory({ measure: fakeMeasure(near) });
  await alike.store(lines);
  assert.deepEqual(await alike.find('물음이다'), []);
});

test('견줄 말이 몇 줄 없으면 안 꺼낸다', async () => {
  const few = new meaningMemory({ measure: fakeMeasure(table2), gap: small.gap });
  await few.store([line('마라탕은 매워서 못 먹어'), ...others]);
  assert.deepEqual(await few.find('저번에 못 먹는다고 한 게 뭐였지'), []);
});

test('같은 얘기를 세 번 했어도 서로를 가리지 않는다', async () => {
  const thrice = { ...table2, '매운 건 정말 싫어': [1, 0.95, 0, 0] };
  const meaning = new meaningMemory({ measure: fakeMeasure(thrice), ...small });
  await meaning.store([line('마라탕은 매워서 못 먹어'), line('매운 음식 싫어함'), line('매운 건 정말 싫어'), ...others]);
  assert.equal((await meaning.find('저번에 못 먹는다고 한 게 뭐였지')).length, 3);
});

test('아직 준비가 안 됐으면 빈손으로 돌아온다. 기다리게 하지 않는다', async () => {
  const meaning3 = new meaningMemory({ measure: { model: '가짜', measure: async () => null } });
  assert.equal(await meaning3.store([{ role: 'sensed', channel: 'web', text: '마라탕은 매워서 못 먹어', at: 1 }]), 0);
  assert.deepEqual(await meaning3.find('아무거나 물어봄'), []);
});

test('짧은 말은 색인에 안 담는다. 응이 아무거나 닮아 보이면 안 된다', async () => {
  const meaning4 = new meaningMemory({ measure: fakeMeasure({ ...table2, '응': [1, 0, 0, 0] }) });
  await meaning4.store([line('응')]);
  assert.equal(meaning4.storedCount, 0);
});

test('같은 말은 두 번 안 담는다', async () => {
  const meaning5 = new meaningMemory({ measure: fakeMeasure(table2) });
  await meaning5.store([line('마라탕은 매워서 못 먹어')]);
  await meaning5.store([line('마라탕은 매워서 못 먹어')]);
  assert.equal(meaning5.storedCount, 1);
});

test('방금 나눈 말은 빼고 준다. 두뇌가 이미 보고 있다', async () => {
  const meaning6 = new meaningMemory({ measure: fakeMeasure(table2), ...small });
  await meaning6.store([line('마라탕은 매워서 못 먹어'), ...others]);
  const produced2 = await meaning6.find('저번에 못 먹는다고 한 게 뭐였지', { toDrop: new Set(['마라탕은 매워서 못 먹어']) });
  assert.deepEqual(produced2, []);
});

test('껐다 켜도 색인이 남는다', async () => {
  const path = newFile();
  const firstRun = new meaningMemory({ path, measure: fakeMeasure(table2) });
  await firstRun.store([line('마라탕은 매워서 못 먹어'), ...others]);
  let measured = 0;
  const fake = fakeMeasure(table2);
  const nextRun = new meaningMemory({ path, measure: { ...fake, measure: (text, as) => { measured += as === 'stored' ? 1 : 0; return fake.measure(text); } }, ...small });
  assert.equal(nextRun.storedCount, 5);
  await nextRun.store(others);
  assert.equal(measured, 0, '담긴 것을 켤 때마다 다시 재지 않는다');
  const produced3 = await nextRun.find('저번에 못 먹는다고 한 게 뭐였지');
  assert.equal(produced3[0]?.text, '마라탕은 매워서 못 먹어');
  assert.ok(readFileSync(path, 'utf8').includes('마라탕'));
});

/** 줄마다 벡터가 다른 말 여럿 */
const manyLines = (n) => {
  const table = {};
  const lines = [];
  for (let i = 0; i < n; i += 1) {
    const text = `한참 전에 나눈 말 ${i}`;
    table[text] = [0, 0, 1, i / n];
    lines.push(line(text, i));
  }
  return { table, lines };
};

test('모델이 바뀌면 벡터만 버리고 옛말은 새로 잰다. 한꺼번에 하지 않는다', async () => {
  const path = newFile();
  const { table, lines } = manyLines(99);
  const all = { ...table2, ...table };
  const before = new meaningMemory({ path, measure: fakeMeasure(all, '옛 모델') });
  await before.store([line('마라탕은 매워서 못 먹어', 0), ...lines]);

  const asked = [];
  // 새 모델은 축 순서가 달라 옛 벡터와 견주면 엉뚱한 값
  const now = { model: '새 모델', measure: async (text) => { asked.push(text); const v = all[text]; return v === undefined ? null : [...v].reverse().map((x) => x / Math.hypot(...v)); } };
  const after = new meaningMemory({ path, measure: now, ...small });
  assert.equal(after.storedCount, 100, '옛말은 그대로 있다');
  assert.deepEqual(await after.find('저번에 못 먹는다고 한 게 뭐였지'), [], '옛 모델의 벡터와 견주지 않는다');
  asked.length = 0;

  await after.store([]);
  assert.equal(asked.length, 60);
  assert.equal(asked[0], '한참 전에 나눈 말 98', '최근 것부터');
  const half = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(half.model, '새 모델');
  assert.equal(half.lines.length, 100, '반쯤 재다 꺼져도 옛말을 안 잃는다');
  assert.equal(half.lines.filter((l) => l.v !== undefined).length, 60);

  const again = new meaningMemory({ path, measure: now, ...small });
  await again.store([]);
  assert.equal((await again.find('저번에 못 먹는다고 한 게 뭐였지'))[0]?.text, '마라탕은 매워서 못 먹어');
  asked.length = 0;
  await again.store([]);
  assert.equal(asked.length, 0, '다 쟀으면 더 안 잰다');
});

test('모델 이름이 없던 때의 색인도 옛말은 살려 새로 잰다. 못 재는 동안엔 파일을 안 건드린다', async () => {
  const path = newFile();
  const old = JSON.stringify([{ text: '마라탕은 매워서 못 먹어', at: 1, v: [0.1, 0.2] }, ...others.map(({ text, at }) => ({ text, at, v: [0.3, 0.4] }))]);
  writeFileSync(path, old);
  const notYet = new meaningMemory({ path, measure: { model: '새 모델', measure: async () => null } });
  assert.equal(notYet.storedCount, 5);
  await notYet.store([line('이건 아직 못 재는 말')]);
  assert.equal(readFileSync(path, 'utf8'), old);

  const ready = new meaningMemory({ path, measure: fakeMeasure(table2, '새 모델'), ...small });
  await ready.store([]);
  assert.equal((await ready.find('저번에 못 먹는다고 한 게 뭐였지'))[0]?.text, '마라탕은 매워서 못 먹어');
});

test('오래되면 앞에서부터 빠진다', async () => {
  const many = {};
  const lines = [];
  for (let i = 0; i < 5; i += 1) {
    const t = `아주 긴 말 번호 ${i} 입니다`;
    many[t] = [i + 1, 1, 0, 0];
    lines.push({ role: 'sensed', channel: 'web', text: t, at: i });
  }
  const meaning7 = new meaningMemory({ measure: fakeMeasure(many), max: 3 });
  await meaning7.store(lines);
  assert.equal(meaning7.storedCount, 3);
});

test('지우면 다시 안 떠오르고 파일에서도 바로 빠진다', async () => {
  const path = newFile();
  const meaning = new meaningMemory({ path, measure: fakeMeasure(table2), ...small });
  await meaning.store([line('마라탕은 매워서 못 먹어'), ...others]);
  assert.equal(meaning.forget(' 마라탕 '), 1);
  assert.equal(readFileSync(path, 'utf8').includes('마라탕'), false);
  assert.equal(new meaningMemory({ path, measure: fakeMeasure(table2) }).storedCount, 4, '껐다 켜도 지운 채');
  assert.deepEqual(await meaning.find('저번에 못 먹는다고 한 게 뭐였지'), []);
});

test('지우는 기준이 대화 기억과 같다', async () => {
  const texts = ['Ramen 가게 갔었어', '라멘보다 우동이 좋아', '우동 RAMEN 둘 다 먹음', '오늘 날씨 좋다'];
  for (const keyword of ['ramen', ' 우동 ', '우동이 좋아', '없는 낱말', '', '   ']) {
    const conversation = new JsonlFileMemory(join(mkdtempSync(join(tmpdir(), 'meaning-')), 'conversation.jsonl'));
    const meaning = new meaningMemory({ measure: { model: '가짜', measure: async () => [1, 0] } });
    for (const text of texts) conversation.remember(line(text));
    await meaning.store(texts.map((text) => line(text)));
    assert.equal(meaning.forget(keyword), conversation.forget(keyword), `지울 말: "${keyword}"`);
    assert.equal(meaning.storedCount, conversation.recent(9).length);
  }
});

test('담는 중에 지워도 되살아나지 않는다', async () => {
  const path = newFile();
  const waiting = [];
  const slow = { model: '가짜', measure: (text) => new Promise((done) => { waiting.push({ text, done: () => done([1, 0]) }); }) };
  const next = async () => { waiting.shift().done(); await new Promise((r) => setImmediate(r)); };
  const meaning = new meaningMemory({ path, measure: slow });

  const running = meaning.store([line('커피를 좋아해요'), line('마라탕은 매워서 못 먹어'), line('어제도 마라탕 먹자더라'), line('오늘 날씨 좋다')]);
  await next();
  assert.equal(waiting[0].text, '마라탕은 매워서 못 먹어', '재는 중일 때 지워야 이 검사가 뜻이 있다');
  assert.equal(meaning.forget('마라탕'), 0, '아직 안 담겨 지울 줄은 없다');
  await next();
  assert.equal(waiting[0].text, '오늘 날씨 좋다', '뒤에 남은 줄도 재지 않고 넘긴다');
  await next();
  assert.equal(await running, 2);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')).lines.map((l) => l.text), ['커피를 좋아해요', '오늘 날씨 좋다']);

  const later = meaning.store([line('마라탕 이제는 잘 먹어')]);
  await next();
  assert.equal(await later, 1, '지운 뒤에 새로 한 말까지 막지 않는다');
});

test('못 적으면 지웠다고만 하지 않고 알린다', async () => {
  const path = newFile();
  const said = [];
  const meaning = new meaningMemory({ path, measure: fakeMeasure(table2), log: (m) => said.push(m) });
  await meaning.store([line('마라탕은 매워서 못 먹어')]);
  mkdirSync(`${path}.new`);
  meaning.forget('마라탕');
  assert.match(said.at(-1), /파일에는 못 적었다/);
});

/** 진짜 서버를 띄워 지우기 단추가 부르는 주소를 침. 집은 임시 자리라 쓰던 기억은 안 건드림 */
async function forgetThroughServer(t, port, surface, deep) {
  const home = mkdtempSync(join(tmpdir(), 'karmo-maid-forget-'));
  const index = join(home, '.karmo-maid', '뜻-색인.json');
  mkdirSync(join(home, '.karmo-maid'));
  writeFileSync(index, JSON.stringify({ model: '옛 모델', lines: [{ text: '마라탕은 매워서 못 먹어', at: 1 }, { text: '오늘 날씨 좋다', at: 2 }] }));
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const server = spawn(process.execPath, [join(root, 'demo', 'face.mjs')], {
    cwd: root,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      KARMO_MAID_PORT: String(port),
      KARMO_MAID_BRAIN: 'echo',
      KARMO_MAID_SURFACE: surface,
      KARMO_MAID_DESKTOP: '0',
      KARMO_MAID_OPEN: '0',
      KARMO_MAID_NUDGE: '0',
      KARMO_MAID_SCREEN_MS: '0',
      KARMO_MAID_MEMORY_FILE: join(home, 'conversation.jsonl'),
    },
  });
  let emitted = '';
  server.stdout.on('data', (d) => { emitted += d; });
  server.stderr.on('data', (d) => { emitted += d; });
  let isDead = false;
  server.on('exit', () => { isDead = true; });
  t.after(() => server.kill());
  let isAlive = false;
  for (let i = 0; i < 120 && !isDead && !isAlive; i += 1) {
    isAlive = await fetch(`http://127.0.0.1:${port}/ears`).then(() => true, () => new Promise((r) => setTimeout(() => r(false), 250)));
  }
  assert.ok(isAlive, `서버가 안 떴다. 뱉은 것:\n${emitted.slice(-1500)}`);
  const answer = await fetch(`http://127.0.0.1:${port}/known/forget?what=${encodeURIComponent('마라탕')}${deep ? '&deep=1' : ''}`, { method: 'POST' });
  assert.deepEqual(await answer.json(), { known: false, conversation: 0 }, emitted.slice(-1500));
  return JSON.parse(readFileSync(index, 'utf8')).lines.map((l) => l.text);
}

test('대화 흔적까지 지우면 뜻 색인에서도 빠진다. 아는 것만 지울 땐 그대로 둔다', async (t) => {
  assert.deepEqual(await forgetThroughServer(t, 4691, '', false), ['마라탕은 매워서 못 먹어', '오늘 날씨 좋다']);
  assert.deepEqual(await forgetThroughServer(t, 4692, '', true), ['오늘 날씨 좋다']);
});

test('page 화면은 뜻 색인이 없어도 지우기가 죽지 않는다', async (t) => {
  await forgetThroughServer(t, 4693, 'page', true);
});

test('닮은정도는 같은 것끼리 1 에 가깝다', () => {
  assert.ok(similarity([1, 0], [1, 0]) > 0.99);
  assert.ok(similarity([1, 0], [0, 1]) < 0.01);
});

/** 모델 자리는 서버를 안 붙잡아 둠. 시험은 서버가 없으니 대신 버텨 줌 */
const stayAwake = (t) => { const beat = setInterval(() => {}, 50); t.after(() => clearInterval(beat)); };

test('모델은 따로 띄운 자리에 있고, 안 쓰면 끝나고, 부르면 다시 뜬다', async (t) => {
  stayAwake(t);
  const dir = mkdtempSync(join(tmpdir(), 'karmo-maid-meaning-'));
  const child = join(dir, 'child.cjs');
  writeFileSync(child, "process.on('disconnect', () => process.exit(0)); process.on('message', ({ id, text }) => process.send({ id, v: [text === '물음: 가나다' ? 1 : text === '담음: 가나다' ? 2 : 0, process.pid] })); process.send({ ready: true });");
  const said = [];
  const small = measureWithSmallModel({ child, idleMs: 150, model: { name: '가짜', dtype: 'q8', revision: '', files: {}, asked: '물음: ', stored: '담음: ', gap: 0.1 }, log: (m) => said.push(m) });
  const until = async (n) => { for (let i = 0; i < 300 && said.length < n; i += 1) await new Promise((r) => setTimeout(r, 10)); assert.equal(said.length, n); };
  try {
    assert.equal(await small.measure('가나다', 'asked'), null, '뜨는 동안은 기다리게 하지 않는다');
    await until(1);
    const [ask, first] = await small.measure('가나다', 'asked');
    assert.equal(ask, 1, '묻는 말 앞에 붙이는 글');
    assert.equal((await small.measure('가나다', 'stored'))[0], 2, '담는 말 앞에 붙이는 글');
    await new Promise((r) => setTimeout(r, 500));
    assert.throws(() => process.kill(first, 0), '안 쓰면 끝나야 메모리를 돌려준다');
    small.warm();
    await until(2);
    assert.notEqual((await small.measure('라', 'asked'))[1], first);
  } finally {
    await new Promise((r) => setTimeout(r, 300));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('모델을 못 부르면 조용히 낱말로만 찾는다', async (t) => {
  stayAwake(t);
  const dir = mkdtempSync(join(tmpdir(), 'karmo-maid-meaning-'));
  const child = join(dir, 'child.cjs');
  writeFileSync(child, "process.send({ failed: '받지 못했다' }, () => process.exit(1));");
  const said = [];
  const small = measureWithSmallModel({ child, retryMs: 400, log: (m) => said.push(m) });
  assert.equal(await small.measure('가나다', 'asked'), null);
  for (let i = 0; i < 300 && said.length === 0; i += 1) await new Promise((r) => setTimeout(r, 10));
  assert.match(said[0], /받지 못했다/);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(await small.measure('가나다', 'asked'), null);
  assert.equal(said.length, 1, '안 되는 것을 말할 때마다 다시 띄우지 않는다');
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(await small.measure('가나다', 'asked'), null);
  for (let i = 0; i < 300 && said.length === 1; i += 1) await new Promise((r) => setTimeout(r, 10));
  assert.equal(said.length, 2, '켤 때 인터넷이 없었을 수 있으니 한참 뒤엔 다시 해 본다');
  rmSync(dir, { recursive: true, force: true });
});

test('뜨다 말고 말없이 끝나도 부를 때마다 다시 띄우지 않는다', async (t) => {
  stayAwake(t);
  const dir = mkdtempSync(join(tmpdir(), 'karmo-maid-meaning-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const child = join(dir, 'child.cjs');
  writeFileSync(child, `require('node:fs').appendFileSync(${JSON.stringify(join(dir, 'count'))}, '1'); process.exit(3);`);
  const said = [];
  const small = measureWithSmallModel({ child, log: (m) => said.push(m) });
  small.warm();
  for (let i = 0; i < 300 && said.length === 0; i += 1) await new Promise((r) => setTimeout(r, 10));
  small.warm();
  assert.equal(await small.measure('가나다', 'asked'), null);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(readFileSync(join(dir, 'count'), 'utf8'), '1');
  assert.equal(said.length, 1);
});
