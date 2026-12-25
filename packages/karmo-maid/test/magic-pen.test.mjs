import assert from 'node:assert/strict';
import test from 'node:test';

import { DraftReader, claudePen, mendText, orderText, readSlip } from '../dist/index.js';

const WHOLE = '이름: 눈이 쌓이는 마법\n영창: …차갑게, 천천히.\n뒷말: 치우는 건 네가 해.\n===\nconst snow = toy(8, (d) => d.circle(0, 0, 6, \'#fff\'));\nspell({ seconds: 30, draw(t) { snow(10, t); } });\n';
const read = (text, size = 7, on = {}) => {
  const reader = new DraftReader(on);
  for (let i = 0; i < text.length; i += size) reader.push(text.slice(i, i + size));
  return reader.finish();
};

test('잘게 끊겨 와도 같은 한 벌로 읽힌다', () => {
  for (const size of [1, 3, 11, 9999]) {
    const draft = read(WHOLE, size);
    assert.equal(draft.name, '눈이 쌓이는 마법');
    assert.equal(draft.chant, '…차갑게, 천천히.');
    assert.equal(draft.after, '치우는 건 네가 해.');
    assert.match(draft.code, /^const snow = toy/);
    assert.match(draft.code, /snow\(10, t\); } }\);$/);
  }
});

test('영창은 코드보다 먼저 한 번만 오고, 흘려 준 글자를 이으면 코드 그대로다', () => {
  const order = [];
  let ink = '';
  read(WHOLE, 5, { head: (h) => order.push(h.chant), ink: (p) => { if (ink === '') order.push('ink'); ink += p; } });
  assert.deepEqual(order, ['…차갑게, 천천히.', 'ink']);
  assert.equal(ink.trim(), read(WHOLE).code);
});

test('울타리, 군말, 굵은 글씨가 붙어 와도 벗긴다', () => {
  const messy = '네, 지어 볼게요.\n\n**이름**: 별 마법\n**영창:** 반짝.\n- 뒷말: 응.\n\n===\n```js\nspell({ draw() {} });\n```\n끝!';
  const draft = read(messy);
  assert.equal(draft.name, '별 마법');
  assert.equal(draft.after, '응.');
  assert.equal(draft.code, 'spell({ draw() {} });');
  assert.equal(read('이름: 가\nconst a = 1;\nspell({ draw() {} });').code, 'const a = 1;\nspell({ draw() {} });', '가름줄을 빠뜨려도');
  assert.equal(read('미안, 그건 못 해.').code, '');
});

test('돌리지 않고 글로만 틀린 곳을 짚는다', () => {
  const at = (code) => readSlip({ name: '', chant: '', after: '', code });
  assert.equal(at('spell({ draw() {} });'), null);
  assert.match(at('').message, /코드가 없다/);
  assert.match(at('const a = 1;').message, /spell/);
  assert.match(at(`spell({});${' '.repeat(30_000)}`).message, /너무 길다/);
  const slip = at('const a = 1;\nconst b = ;\nspell({ draw() {} });');
  assert.match(slip.stack, /^마법 2줄: const b = ;/);
  globalThis.touched = 0;
  at('globalThis.touched = 1; spell({ draw() {} });');
  assert.equal(globalThis.touched, 0, '읽기만 하고 돌리지 않아야 한다');
});

test('고칠 때는 지금 판과 바꿀 것을 같이 준다', () => {
  const base = read(WHOLE);
  const text = orderText({ wish: '눈', base, how: '더 크게' });
  assert.match(text, /const snow = toy/);
  assert.match(text, /더 크게/);
  assert.match(orderText({ wish: '눈 내리는 마법', notes: ['밤 11시', ''] }), /^소원: 눈 내리는 마법\n\n참고 .*\n- 밤 11시\n\n\(미리 궁리하지 않는다\./);
  assert.match(mendText({ where: '그리기', message: 'x is not defined', stack: '마법 3줄' }), /x is not defined\n마법 3줄/);
});

test('한 마법 안에서 고칠 때는 같은 자리에 이어 묻는다', async () => {
  const asked = [];
  let closed = 0;
  const live = {
    open: (system) => {
      asked.push(['open', system]);
      return {
        wasWarm: false,
        send: async (text, { onDelta }) => { asked.push(['send', text]); onDelta(WHOLE); return WHOLE; },
        close: () => { closed += 1; },
      };
    },
    warm: (system) => asked.push(['warm', system]),
  };
  const pen = claudePen({ live, model: () => 'sonnet', persona: () => '너는 욘이다', guide: () => '짓는 법' });
  pen.warm();
  const writing = pen.write({ wish: '눈 내리는 마법' });
  assert.equal((await writing.draft).name, '눈이 쌓이는 마법');
  await writing.mend({ where: '그리기', message: '틀렸다' });
  writing.close();
  assert.deepEqual(asked.map(([k]) => k), ['warm', 'open', 'send', 'send'], '고칠 때 새로 열지 않는다');
  assert.equal(asked[1][1], '너는 욘이다\n\n---\n\n짓는 법');
  assert.equal(closed, 1);
});
