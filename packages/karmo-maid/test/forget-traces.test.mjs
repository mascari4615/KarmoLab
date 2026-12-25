// 대화 흔적까지 지우면 그 말의 사본도 같이 지워지나. 뜻 색인, 사건 기억, 되새김, 직접 들은 것, 자기상, 곁의 사람들

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { EpisodeStore, JsonlFileMemory, KnownStamps, People, SelfImage, StatedStore, fileCuriosity, noticeCuriosity, reflection } from '../dist/index.js';

const said = (text, at = 1) => ({ role: 'sensed', channel: 'web', text, at });
const answered = (text, at = 1) => ({ role: 'said', channel: 'web', text, at });
const newFile = (name) => join(mkdtempSync(join(tmpdir(), 'karmo-maid-traces-')), name);
const saved = (path) => JSON.parse(readFileSync(path, 'utf8'));
/** 부른 쪽이 답을 줄 때까지 안 끝나는 두뇌 */
const slowBrain = () => {
  const calls = [];
  return { calls, ask: (what) => new Promise((done) => { calls.push({ what, done }); }) };
};

test('사건 기억과 되새김의 지우는 기준이 대화 기억과 같다', async () => {
  const texts = ['Ramen 가게 진짜 최고 너무 좋아', '라멘보다 우동이 진짜 너무 좋아', '우동 RAMEN 둘 다 진짜 너무 싫어'];
  for (const keyword of ['ramen', ' 우동 ', '우동이 진짜', '없는 낱말', '', '   ']) {
    const conversation = new JsonlFileMemory(newFile('conversation.jsonl'));
    for (const text of texts) conversation.remember(said(text));
    const episodes = new EpisodeStore();
    episodes.learn(texts.map((text) => said(text)));
    const path = newFile('보아-온-것.json');
    writeFileSync(path, JSON.stringify(texts.map((what) => ({ what, evidence: ['딴 말'], at: 1 }))));
    const reflected = new reflection({ path });
    assert.equal(episodes.all.length, 3);

    const any = conversation.forget(keyword) > 0;
    const left = conversation.recent(9).map((e) => e.text);
    assert.equal(episodes.forget(keyword), any, `지울 말: "${keyword}"`);
    assert.deepEqual(episodes.all.map((e) => e.said), left, `지울 말: "${keyword}"`);
    assert.equal(reflected.forget(keyword), any, `지울 말: "${keyword}"`);
    assert.deepEqual(reflected.all.map((x) => x.what), left, `지울 말: "${keyword}"`);
  }
});

test('직접 들은 것과 자기상의 지우는 기준도 대화 기억과 같다', () => {
  const texts = ['나는 Ramen 자주 먹어', '나는 라멘보다 우동이 좋아', '나는 우동 RAMEN 둘 다 싫어'];
  for (const keyword of ['ramen', ' 우동 ', '우동이 좋아', '없는 낱말', '', '   ']) {
    const conversation = new JsonlFileMemory(newFile('conversation.jsonl'));
    for (const text of texts) conversation.remember(said(text));
    const stated = new StatedStore();
    stated.learn(texts.map((text) => said(text)));
    const path = newFile('나에-대해-한-말.json');
    writeFileSync(path, JSON.stringify(texts.map((text, i) => ({ asked: `너 뭐 좋아해 ${i}?`, answered: text, at: 1 }))));
    const selfImage = new SelfImage({ path });
    assert.equal(stated.all.length, 3);

    const any = conversation.forget(keyword) > 0;
    const left = conversation.recent(9).map((e) => e.text);
    assert.equal(stated.forget(keyword), any, `지울 말: "${keyword}"`);
    assert.deepEqual(stated.all.map((f) => f.said), left, `지울 말: "${keyword}"`);
    assert.equal(selfImage.forget(keyword), any, `지울 말: "${keyword}"`);
    assert.deepEqual(selfImage.all.map((f) => f.answered), left, `지울 말: "${keyword}"`);
  }
});

test('자기상은 물은 말에만 들어 있어도 지운다', () => {
  const selfImage = new SelfImage();
  selfImage.learn([said('너 Ramen 좋아해?', 1), answered('응 완전 좋아하지', 2)]);
  assert.equal(selfImage.forget('ramen'), true);
  assert.equal(selfImage.all.length, 0);
});

test('답만 지워진 물음에 뒤에 남은 딴 답이 붙지 않는다', () => {
  const now = Date.now();
  const conversation = new JsonlFileMemory(newFile('conversation.jsonl'));
  for (const e of [said('너 뭐 좋아해?', now - 4000), answered('마라탕 좋아하지', now - 3000), said('나도 마라탕 먹을래', now - 2000), answered('같이 가자 그럼', now - 1000)]) conversation.remember(e);
  const selfImage = new SelfImage();
  selfImage.learn(conversation.recent(40));
  assert.equal(selfImage.all[0].answered, '마라탕 좋아하지');
  conversation.forget('마라탕');
  selfImage.forget('마라탕');
  selfImage.learn(conversation.recent(40));
  assert.deepEqual(selfImage.all, [], '"같이 가자 그럼" 은 그 물음의 답이 아니다');

  conversation.remember(said('너 뭐 좋아해?', now + 60_000));
  conversation.remember(answered('요즘은 우동이 좋아', now + 61_000));
  selfImage.learn(conversation.recent(40));
  assert.deepEqual(selfImage.all.map((f) => f.answered), ['요즘은 우동이 좋아'], '다시 물으면 새로 배운다');
});

test('곁의 사람은 이름에 그 낱말이 들면 지운다. 띄어 불러도 같은 사람이다', () => {
  for (const [keyword, left] of [['김 대리', ['박과장']], ['김대리', ['박과장']], [' 김 ', ['박과장']], ['회의', ['김대리', '박과장']], ['', ['김대리', '박과장']], ['   ', ['김대리', '박과장']]]) {
    const path = newFile('곁의-사람들.json');
    const people = new People({ path, needTimes: 1 });
    people.learn([said('김 대리랑 회의했어', 1), said('박 과장이랑 밥 먹었어', 2)]);
    assert.equal(people.forget(keyword), left.length < 2, `지울 말: "${keyword}"`);
    assert.deepEqual(saved(path).map((p) => p.name), left, `지울 말: "${keyword}"`);
  }
});

test('궁금한 것도 지운다. 이미 물어본 것도. 나머지 줄은 적힌 그대로 둔다', () => {
  const path = newFile('궁금한-것.md');
  const written = 'Ramen. 조수님이 꺼낸 얘기\n\n이사 간 집은 어떤지\n- ramen 가게 이름\n- 고양이 이름\n';
  writeFileSync(path, written);
  const curiosity = fileCuriosity(path);
  for (const keyword of ['없는 낱말', '', '   ', '얘기', '조수님']) {
    assert.equal(curiosity.forget(keyword), false, `지울 말: "${keyword}". 우리가 붙인 꼬리말에 걸리면 다 지워진다`);
    assert.equal(readFileSync(path, 'utf8'), written);
  }
  assert.equal(curiosity.forget(' ramen '), true);
  assert.equal(readFileSync(path, 'utf8'), '\n이사 간 집은 어떤지\n- 고양이 이름\n');
  assert.equal(fileCuriosity(newFile('없는-파일.md')).forget('ramen'), false);
});

test('담을 때 조사로 보고 뗀 글자가 있어도 지운다. 떡볶이는 떡볶으로 담긴다', () => {
  const curiosity = fileCuriosity(newFile('궁금한-것.md'));
  assert.equal(noticeCuriosity('떡볶이 먹으러 갔었어', null, curiosity), '떡볶. 조수님이 꺼낸 얘기');
  assert.equal(curiosity.forget('떡볶이'), true);
  assert.equal(curiosity.size(), 0);
});

test('언제 알았는지도 지운다. 아직 아는 줄의 날짜는 남긴다', () => {
  const path = newFile('아는-것-언제.json');
  let now = 1;
  const stamps = new KnownStamps({ path, now: () => now });
  stamps.sync('- 조수님은 Ramen 을 좋아한다.\n- 조수님은 ramen 가게 옆에 산다.\n- 조수님은 밤에 일한다.');
  now = 2;
  const known = '- 조수님은 ramen 가게 옆에 산다.\n- 조수님은 밤에 일한다.';
  for (const keyword of ['없는 낱말', '', '   ']) assert.equal(stamps.forget(keyword, known), false, `지울 말: "${keyword}"`);
  assert.equal(stamps.forget('ramen', known), true);
  assert.deepEqual(Object.keys(saved(path)), ['조수님은 ramen 가게 옆에 산다.', '조수님은 밤에 일한다.']);
  stamps.sync(known);
  assert.equal(stamps.stampOf('조수님은 ramen 가게 옆에 산다.').first, 1, '오래 알던 것이 방금 안 것이 되면 안 된다');
});

test('두뇌에게 물어보려고 쌓아 둔 말도 지운다', async () => {
  const { calls, ask } = slowBrain();
  const episodes = new EpisodeStore({ ask });
  episodes.learn([said('엄마랑 저녁에 다퉜어 그냥'), said('오늘 회의가 길어서 지쳤어')]);
  assert.equal(episodes.pending, 2);
  assert.equal(episodes.forget('엄마랑'), true);
  assert.equal(episodes.pending, 1);
  void episodes.reflect();
  assert.deepEqual(calls[0].what, ['오늘 회의가 길어서 지쳤어'], '지운 말을 두뇌에게 보내지 않는다');
});

test('두뇌가 사건인지 매기는 사이에 지운 말은 안 담긴다. 나머지 점수도 안 어긋난다', async () => {
  const path = newFile('그때-그-일.json');
  const { calls, ask } = slowBrain();
  const episodes = new EpisodeStore({ path, ask });
  episodes.learn([said('엄마랑 저녁에 다퉜어 그냥', 1), said('오늘 회의가 길어서 지쳤어', 2), said('점심에 김밥 사서 먹었어', 3)]);
  const running = episodes.reflect();
  episodes.forget('엄마랑');
  calls[0].done([9, 7, 0]);
  assert.equal(await running, 1);
  assert.deepEqual(saved(path).map(({ said: text, energy }) => [text, energy]), [['오늘 회의가 길어서 지쳤어', 7]]);

  episodes.learn([said('엄마랑 이제 화해했어 잘 풀렸어', 4)]);
  const later = episodes.reflect();
  calls[1].done([8]);
  assert.equal(await later, 1, '지운 뒤에 새로 한 말까지 막지 않는다');
});

test('되새김은 근거로 옮겨 적은 말에 들어 있어도 지운다', () => {
  const path = newFile('보아-온-것.json');
  writeFileSync(path, JSON.stringify([
    { what: '힘든 일은 밤에만 꺼낸다', evidence: ['엄마랑 다퉜어', '잠이 안 와'], at: 1 },
    { what: '일이 막히면 산책을 한다', evidence: ['좀 걷고 올게'], at: 2 },
  ]));
  const reflected = new reflection({ path });
  assert.equal(reflected.forget('엄마랑'), true);
  assert.deepEqual(saved(path).map((x) => x.what), ['일이 막히면 산책을 한다']);
});

test('되새기는 사이에 지운 말은 짚은 것으로 돌아오지 않는다', async () => {
  const path = newFile('보아-온-것.json');
  const { calls, ask } = slowBrain();
  const reflected = new reflection({ path, ask: (exchange) => ask(exchange) });
  const byEvidence = { what: '힘든 일은 밤에만 꺼낸다', evidence: ['엄마랑 다퉜어'], at: 1 };
  const running = reflected.reflect([said('엄마랑 다퉜어')]);
  reflected.forget('엄마랑');
  calls[0].done([byEvidence, { what: '엄마랑 자주 부딪힌다', evidence: ['또 그랬어'], at: 1 }, { what: '일이 막히면 산책을 한다', evidence: ['좀 걷고 올게'], at: 1 }]);
  assert.equal(await running, 1);
  assert.deepEqual(saved(path).map((x) => x.what), ['일이 막히면 산책을 한다']);

  const later = reflected.reflect([said('엄마랑 다퉜어')]);
  calls[1].done([byEvidence]);
  assert.equal(await later, 1, '지운 뒤에 새로 한 말까지 막지 않는다');
});

test('지운 것을 파일에 못 적으면 알린다', (t) => {
  const complained = t.mock.method(console, 'error', () => {});
  const path = newFile('그때-그-일.json');
  const episodes = new EpisodeStore({ path });
  episodes.learn([said('발표 진짜 너무 망했어')]);
  const path2 = newFile('보아-온-것.json');
  writeFileSync(path2, JSON.stringify([{ what: '발표를 무서워한다', evidence: ['망했어'], at: 1 }]));
  const reflected = new reflection({ path: path2 });
  const [path3, path4, path5] = ['직접-들은-것.json', '나에-대해-한-말.json', '곁의-사람들.json'].map(newFile);
  const stated = new StatedStore({ path: path3 });
  stated.learn([said('나는 발표 진짜 싫어해')]);
  const selfImage = new SelfImage({ path: path4 });
  selfImage.learn([said('너 발표 좋아해?', 1), answered('아니 떨리던데', 2)]);
  const people = new People({ path: path5 });
  people.learn([said('발표 선배랑 얘기했어')]);
  const path6 = newFile('아는-것-언제.json');
  const stamps = new KnownStamps({ path: path6 });
  stamps.sync('- 발표를 무서워함');
  // 읽고 난 뒤 그 자리가 폴더가 되면 못 적음
  for (const p of [path, path2, path3, path4, path5, path6]) { rmSync(p); mkdirSync(p); }
  for (const copy of [episodes, reflected, stated, selfImage, people, stamps]) assert.equal(copy.forget('발표'), true);
  // 궁금한 것은 그때그때 파일에서 읽으므로 읽기부터 실패함
  const path7 = newFile('궁금한-것.md');
  mkdirSync(path7);
  assert.equal(fileCuriosity(path7).forget('발표'), false);
  assert.equal(complained.mock.callCount(), 7);
  for (const call of complained.mock.calls) assert.match(call.arguments[0], /파일에는 못 적었다|파일에서 못 지웠다/);
});

const files = {
  meaning: ['뜻-색인.json', { model: '옛 모델', lines: [{ text: '마라탕은 매워서 못 먹어', at: 1 }, { text: '오늘 날씨 좋다', at: 2 }] }, (raw) => raw.lines.map((l) => l.text)],
  episodes: ['그때-그-일.json', [{ said: '마라탕 먹고 진짜 고생했어', at: 1, energy: 5 }, { said: '드디어 이사했어', at: 2, energy: 5 }], (raw) => raw.map((e) => e.said)],
  reflected: ['보아-온-것.json', [{ what: '마라탕 얘기는 꼭 밤에 한다', evidence: ['매워'], at: 1 }, { what: '일이 막히면 산책을 한다', evidence: ['좀 걷고 올게'], at: 2 }], (raw) => raw.map((x) => x.what)],
  stated: ['직접-들은-것.json', [{ said: '나는 마라탕 자주 먹어', at: 1 }, { said: '나는 밤에 일해', at: 2 }], (raw) => raw.map((f) => f.said)],
  selfImage: ['나에-대해-한-말.json', [{ asked: '너 마라탕 좋아해?', answered: '완전 좋아', at: 1 }, { asked: '너 뭐 해?', answered: '창밖 봐', at: 2 }], (raw) => raw.map((f) => f.asked)],
  people: ['곁의-사람들.json', [{ name: '마라탕선배', times: 2, firstAt: 1, lastAt: 2 }, { name: '김대리', times: 2, firstAt: 1, lastAt: 2 }], (raw) => raw.map((p) => p.name)],
};

/** 진짜 서버를 띄움. 집은 임시 자리라 쓰던 기억은 안 건드림 */
async function serverWithTraces(t, port, surface, more = {}) {
  const home = mkdtempSync(join(tmpdir(), 'karmo-maid-forget-'));
  const folder = join(home, '.karmo-maid');
  mkdirSync(folder);
  for (const [name, content] of Object.values(files)) writeFileSync(join(folder, name), JSON.stringify(content));
  for (const [name, content] of Object.entries(more)) writeFileSync(join(folder, name), content);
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
      KARMO_MAID_MEMORY_FILE: join(folder, 'conversation.jsonl'),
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
  return {
    ask: async (path, options) => (await fetch(`http://127.0.0.1:${port}${path}`, options)).json(),
    at: (name) => join(folder, name),
    read: (name) => readFileSync(join(folder, name), 'utf8'),
    copies: () => Object.fromEntries(Object.entries(files).map(([key, [name, , texts]]) => [key, texts(saved(join(folder, name)))])),
  };
}

async function forgetThroughServer(t, port, surface, deep) {
  const { ask, copies } = await serverWithTraces(t, port, surface);
  assert.deepEqual(await ask(`/known/forget?what=${encodeURIComponent('마라탕')}${deep ? '&deep=1' : ''}`, { method: 'POST' }), { known: false, conversation: 0 });
  return copies();
}

test('아는 것은 고른 줄로, 대화와 사본은 따로 적은 낱말로 지운다. 줄 통째로는 대화에 걸리는 말이 없다', async (t) => {
  const line = '- 조수님은 마라탕을 좋아한다.';
  const { ask, at, read, copies } = await serverWithTraces(t, 4694, '', {
    '아는-것.md': `${line}\n- 조수님은 밤에 일한다.\n- 조수님은 마라탕집 옆에 산다.\n`,
    '아는-것-언제.json': JSON.stringify(Object.fromEntries(['조수님은 마라탕을 좋아한다.', '조수님은 밤에 일한다.', '조수님은 마라탕집 옆에 산다.', '조수님은 마라탕을 못 먹는다.'].map((l) => [l, { first: 1, last: 1 }]))),
    '궁금한-것.md': '마라탕. 조수님이 꺼낸 얘기\n고양이. 조수님이 꺼낸 얘기\n',
    'conversation.jsonl': ['나는 마라탕 진짜 좋아해', '오늘 날씨 좋다', '저녁은 마라탕이다'].map((text, i) => `${JSON.stringify(said(text, i + 1))}\n`).join(''),
  });
  assert.deepEqual(await ask(`/known/traces?word=${encodeURIComponent(' 마라탕 ')}`), { conversation: 2, sample: ['저녁은 마라탕이다', '나는 마라탕 진짜 좋아해'] });
  assert.deepEqual(await ask('/known/traces?word='), { conversation: 0, sample: [] });
  assert.equal(read('conversation.jsonl').trim().split('\n').length, 3, '세어 보기만으로는 안 지운다');

  assert.deepEqual(await ask(`/known/forget?what=${encodeURIComponent(line)}&deep=1&word=${encodeURIComponent('마라탕')}`, { method: 'POST' }), { known: true, conversation: 2 });
  assert.equal(read('아는-것.md').trim(), '- 조수님은 밤에 일한다.\n- 조수님은 마라탕집 옆에 산다.');
  assert.deepEqual(Object.keys(saved(at('아는-것-언제.json'))), ['조수님은 밤에 일한다.', '조수님은 마라탕집 옆에 산다.']);
  assert.equal(read('궁금한-것.md'), '고양이. 조수님이 꺼낸 얘기\n');
  assert.equal(read('conversation.jsonl').includes('마라탕'), false);
  for (const [key, texts] of Object.entries(copies())) assert.equal(texts.length, 1, key);

  // 아는 것만 지워도 그 줄의 날짜는 같이. 대화의 사본은 그대로
  assert.deepEqual(await ask(`/known/forget?what=${encodeURIComponent('- 조수님은 밤에 일한다.')}&deep=0`, { method: 'POST' }), { known: true, conversation: 0 });
  assert.deepEqual(Object.keys(saved(at('아는-것-언제.json'))), ['조수님은 마라탕집 옆에 산다.']);
  assert.equal(read('궁금한-것.md'), '고양이. 조수님이 꺼낸 얘기\n');
});

test('대화 흔적까지 지우면 사본에서도 다 빠진다', async (t) => {
  assert.deepEqual(await forgetThroughServer(t, 4691, '', true), {
    meaning: ['오늘 날씨 좋다'],
    episodes: ['드디어 이사했어'],
    reflected: ['일이 막히면 산책을 한다'],
    stated: ['나는 밤에 일해'],
    selfImage: ['너 뭐 해?'],
    people: ['김대리'],
  });
});

test('아는 것만 지울 땐 사본을 그대로 둔다', async (t) => {
  const left = await forgetThroughServer(t, 4692, '', false);
  for (const [key, texts] of Object.entries(left)) assert.equal(texts.length, 2, key);
});

test('page 화면은 뜻 색인이 없어도 지우기가 죽지 않는다', async (t) => {
  const left = await forgetThroughServer(t, 4693, 'page', true);
  assert.deepEqual(left.episodes, ['드디어 이사했어']);
});
