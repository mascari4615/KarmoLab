// 대화 흔적까지 지우면 그 말의 사본도 같이 지워지나. 뜻 색인, 사건 기억, 되새김

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { EpisodeStore, JsonlFileMemory, reflection } from '../dist/index.js';

const said = (text, at = 1) => ({ role: 'sensed', channel: 'web', text, at });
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
  // 읽고 난 뒤 그 자리가 폴더가 되면 못 적음
  for (const p of [path, path2]) { rmSync(p); mkdirSync(p); }
  episodes.forget('발표');
  reflected.forget('발표');
  assert.equal(complained.mock.callCount(), 2);
  for (const call of complained.mock.calls) assert.match(call.arguments[0], /파일에는 못 적었다/);
});

const files = {
  meaning: ['뜻-색인.json', { model: '옛 모델', lines: [{ text: '마라탕은 매워서 못 먹어', at: 1 }, { text: '오늘 날씨 좋다', at: 2 }] }, (raw) => raw.lines.map((l) => l.text)],
  episodes: ['그때-그-일.json', [{ said: '마라탕 먹고 진짜 고생했어', at: 1, energy: 5 }, { said: '드디어 이사했어', at: 2, energy: 5 }], (raw) => raw.map((e) => e.said)],
  reflected: ['보아-온-것.json', [{ what: '마라탕 얘기는 꼭 밤에 한다', evidence: ['매워'], at: 1 }, { what: '일이 막히면 산책을 한다', evidence: ['좀 걷고 올게'], at: 2 }], (raw) => raw.map((x) => x.what)],
};

/** 진짜 서버를 띄워 지우기 단추가 부르는 주소를 침. 집은 임시 자리라 쓰던 기억은 안 건드림 */
async function forgetThroughServer(t, port, surface, deep) {
  const home = mkdtempSync(join(tmpdir(), 'karmo-maid-forget-'));
  const folder = join(home, '.karmo-maid');
  mkdirSync(folder);
  for (const [name, content] of Object.values(files)) writeFileSync(join(folder, name), JSON.stringify(content));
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
  return Object.fromEntries(Object.entries(files).map(([key, [name, , texts]]) => [key, texts(saved(join(folder, name)))]));
}

test('대화 흔적까지 지우면 사본에서도 다 빠진다', async (t) => {
  assert.deepEqual(await forgetThroughServer(t, 4691, '', true), {
    meaning: ['오늘 날씨 좋다'],
    episodes: ['드디어 이사했어'],
    reflected: ['일이 막히면 산책을 한다'],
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
