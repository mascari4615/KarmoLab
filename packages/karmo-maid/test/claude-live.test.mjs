import assert from 'node:assert/strict';
import test from 'node:test';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { LiveClaude, LiveUnsupported, claudeCliBrain } from '../dist/index.js';

/* 가짜 CLI. 진짜와 같은 한 줄 JSON 을 주고받고, 받은 것을 전부 파일에 적어 둠
   셔뱅으로 띄우므로 윈도우에서는 건너뜀 */
const skip = process.platform === 'win32' ? '셔뱅 스크립트를 못 띄움' : false;
const folder = mkdtempSync(join(tmpdir(), 'claude-live-'));
const diary = join(folder, 'heard.jsonl');
const fake = (name, body) => {
  const path = join(folder, name);
  writeFileSync(path, `#!/usr/bin/env node\n${body}`);
  chmodSync(path, 0o755);
  return path;
};
const talker = fake('talker.mjs', `
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
const note = (o) => appendFileSync(${JSON.stringify(diary)}, JSON.stringify({ pid: process.pid, ...o }) + '\\n');
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
note({ args: process.argv.slice(2) });
const at = process.argv.indexOf('--system-prompt');
let system = at < 0 ? null : process.argv[at + 1];
let turn = 0;
createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  note({ got: m });
  if (m.type === 'control_request') { if (m.request.subtype === 'initialize') system = m.request.systemPrompt; out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id } }); return; }
  turn += 1;
  const say = (typeof m.message.content === 'string' ? m.message.content : m.message.content.at(-1).text);
  if (say.includes('거절')) { out({ type: 'result', subtype: 'success', is_error: true, result: '한도에 걸렸다' }); return; }
  if (say.includes('묵묵')) return;
  for (const piece of [turn + '번째 ', system ?? '없음']) out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: piece } } });
  out({ type: 'stream_event', event: { type: 'message_delta', delta: { stop_reason: 'end_turn' } } });
  setTimeout(() => out({ type: 'result', subtype: 'success', is_error: false, result: '뒷정리' }), 60);
});`);
const oldOne = fake('old.mjs', `process.stderr.write("error: unknown option '--input-format'"); process.exit(1);`);
const heard = () => readFileSync(diary, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
/* 연 것은 시험이 끝나면 다 닫음. 안 닫으면 가짜 CLI 가 남아 시험이 안 끝남 */
const opened = [];
const make = (command, o = {}) => {
  const live = new LiveClaude({ command, cwd: folder, model: () => 'haiku', ...o });
  const open = live.open.bind(live);
  live.open = (...a) => {
    const session = open(...a);
    opened.push(session);
    return session;
  };
  return live;
};
test.afterEach(() => { for (const session of opened.splice(0)) session.close(); });

test('깨워 둔 것에 나중에 정한 시스템 글이 들어간다', { skip }, async () => {
  const live = make(talker);
  live.warm();
  const pieces = [];
  const session = live.open('너는 욘이다');
  assert.equal(session.wasWarm, true);
  assert.equal(await session.send('안녕', { onDelta: (c) => pieces.push(c) }), '1번째 너는 욘이다');
  assert.deepEqual(pieces, ['1번째 ', '너는 욘이다'], '조각이 오는 대로 넘어와야 한다');
  // 뒷정리 (result) 를 안 기다리고 바로 또 물어도 앞 답의 꼬리를 새 답으로 착각하지 않음
  assert.equal(await session.send('또'), '2번째 너는 욘이다');
});

test('깨워 둔 것이 없으면 새로 띄우고, 뒤에서 하는 일은 깨워 둔 것을 안 가로챈다', { skip }, async () => {
  const live = make(talker);
  const cold = live.open('가');
  assert.equal(cold.wasWarm, false);
  assert.equal(await cold.send('안녕'), '1번째 가');
  live.warm();
  const work = live.open(undefined, { fresh: true });
  assert.equal(work.wasWarm, false);
  assert.equal(live.open('나').wasWarm, true, '사람 말 몫은 그대로 남아 있어야 한다');
});

test('모델을 바꾸면 깨워 둔 채로 바꿔 끼우고 나서 말한다', { skip }, async () => {
  let model = 'haiku';
  const live = make(talker, { model: () => model });
  live.warm();
  model = 'sonnet';
  const session = live.open('바꿔 끼움');
  assert.equal(session.wasWarm, true);
  assert.equal(await session.send('안녕'), '1번째 바꿔 끼움');
  const rows = readFileSync(diary, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const pid = rows.find((r) => r.got?.request?.systemPrompt === '바꿔 끼움').pid;
  assert.deepEqual(rows.filter((r) => r.pid === pid && r.got !== undefined).map((r) => r.got.request?.model ?? r.got.request?.subtype ?? r.got.type), ['sonnet', 'initialize', 'user']);
  session.close();
  live.rest();
});

test('안 쓰면 스스로 잠든다', { skip }, async () => {
  const live = make(talker, { idleMs: 60 });
  live.warm();
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(live.open('가').wasWarm, false);
});

test('거절당하면 까닭이 그대로 온다. 옛 길로 물러설 일은 아니다', { skip }, async () => {
  const live = make(talker);
  await assert.rejects(live.open('가').send('거절'), (e) => e.message.includes('한도에 걸렸다') && !(e instanceof LiveUnsupported));
  assert.equal(live.usable, true);
});

test('대답이 없으면 정한 시간에 끊는다', { skip }, async () => {
  await assert.rejects(make(talker).open('가').send('묵묵', { timeoutMs: 300 }), /300ms 안에/);
});

test('이 방식을 모르는 옛 CLI 는 한 번 겪고 다시 안 부른다', { skip }, async () => {
  const live = make(oldOne);
  await assert.rejects(live.open('가').send('안녕'), LiveUnsupported);
  assert.equal(live.usable, false);
  assert.throws(() => live.open('가'), LiveUnsupported);
});

test('없는 명령이어도 죽지 않고 물러설 수 있게 알린다', async () => {
  await assert.rejects(make(join(folder, '없는-것')).open('가').send('안녕'), LiveUnsupported);
});

test('띄우는 자리에서 바로 터져도 죽지 않는다. 귀띔 하나에 프로그램이 통째로 죽었다', async () => {
  // 글 가운데 \0 이 있으면 spawn 이 신호가 아니라 그 자리에서 던짐. 윈도우에서 파일이 잠겼을 때와 같은 길
  const live = make('없는\0것');
  assert.doesNotThrow(() => live.warm());
  await assert.rejects(live.open('가').send('안녕'), LiveUnsupported);
});

test('지금만 못 띄운 것이면 잠깐 뒤에 다시 해 본다', async () => {
  const live = make(join(folder, '없는-것'), { retryMs: 40 });
  await assert.rejects(live.open('가').send('안녕'), LiveUnsupported);
  assert.equal(live.usable, false);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(live.usable, true);
});

test('아주 긴 시스템 글은 명령줄이 아니라 깨운 뒤에 넣는다. 윈도우 명령줄에는 길이 끝이 있다', { skip }, async () => {
  const long = '가'.repeat(13_000);
  const before = heard().length;
  const session = make(talker).open(long);
  await session.send('안녕');
  session.close();
  const rows = heard().slice(before);
  assert.equal(JSON.stringify(rows.find((r) => r.args !== undefined).args).includes('가가가'), false);
  assert.equal(rows.find((r) => r.got?.request?.subtype === 'initialize').got.request.systemPrompt, long);
});

test('두뇌는 화면 그림을 말과 같은 묶음으로 보낸다', { skip }, async () => {
  const picture = join(folder, 'screen.png');
  writeFileSync(picture, 'png');
  const brain = claudeCliBrain({ command: talker });
  const answer = await brain.think({
    sensation: { channel: 'web', kind: 'text', text: '뭐 보여?', at: 0 }, recent: [],
    character: { name: '욘', instruction: '너는 욘이다' }, seeing: { imagePath: picture, text: '메모장' },
  });
  assert.match(answer, /너는 욘이다/);
  const { content } = heard().findLast((l) => l.got?.type === 'user').got.message;
  assert.deepEqual(content[0], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: Buffer.from('png').toString('base64') } });
  assert.match(content[1].text, /메모장/);
  assert.doesNotMatch(content[1].text, /now\.png/, '붙여 보냈으면 읽으라고 시키지 않는다');
});
