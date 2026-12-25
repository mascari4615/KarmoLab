import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { meaningMemory, meaningModel, similarity } from '../dist/index.js';
import { unpack } from '../dist/memory/meaning.js';

/* 정답 세트. 진짜 모델이 낸 벡터를 적어 두고, 담고 꺼내는 것은 진짜 코드로 함.
   모델을 시험에서 띄우지 않아 인터넷이 없어도 돌고 매번 같은 값.
   모델, 앞에 붙이는 글, 문장을 바꿨으면 `node scripts/measure-meaning.mjs --record` 로 다시 적을 것 */
const read = (name) => JSON.parse(readFileSync(new URL(`../test-support/${name}`, import.meta.url), 'utf8'));
const answers = read('meaning-answers.json');
const recorded = read('meaning-vectors.json');
const vector = (text, as) => unpack(recorded.vectors[`${as} ${text}`]);
const pool = (set) => [...set.memories, ...set.chatter, ...set.twice.map(([, again]) => again)];
const fine = (set, answer) => [answer, ...set.twice.filter(([a]) => a === answer).map(([, again]) => again)];

async function filled(set, options = {}) {
  const memory = new meaningMemory({ measure: { model: '적어 둔 벡터', measure: async (text, as) => vector(text, as) }, ...options });
  await memory.store(pool(set).map((text, i) => ({ role: 'sensed', channel: 'web', text, at: i })));
  return memory;
}

test('적어 둔 벡터가 지금 모델과 지금 정답 세트의 것이다', () => {
  assert.equal(recorded.model, `${meaningModel.name} ${meaningModel.dtype} ${meaningModel.asked} ${meaningModel.stored}`, '모델이 바뀌었다. measure-meaning.mjs --record');
  for (const set of [answers.tune, answers.check]) {
    for (const text of pool(set)) assert.ok(`stored ${text}` in recorded.vectors, `벡터 없음: ${text}`);
    for (const text of [...set.asks.map(([ask]) => ask), ...set.nothing]) assert.ok(`asked ${text}` in recorded.vectors, `벡터 없음: ${text}`);
  }
});

for (const [name, set] of [['문턱을 고른 세트', answers.tune], ['확인만 하는 세트', answers.check]]) {
  test(`${name}: 맞는 옛말이 1등인 물음이 셋 중 둘을 넘는다`, () => {
    const first = set.asks.filter(([ask, answer]) => {
      const v = vector(ask, 'asked');
      const [top] = pool(set).map((text) => [text, similarity(v, vector(text, 'stored'))]).sort((a, b) => b[1] - a[1]);
      return fine(set, answer).includes(top[0]);
    }).length;
    assert.ok(first >= 22, `1등 적중 ${first}/${set.asks.length}`);
  });

  test(`${name}: 떠올린 것은 거의 다 맞고, 맞는 것이 없으면 조용하다`, async () => {
    const memory = await filled(set);
    const right = [];
    const wrong = [];
    for (const [ask, answer] of set.asks) {
      const found = (await memory.find(ask, { count: 2 })).map((r) => r.text);
      if (found.some((text) => fine(set, answer).includes(text))) right.push(ask);
      else if (found.length > 0) wrong.push(`${ask} -> ${found}`);
    }
    const noise = [];
    for (const ask of set.nothing) {
      const found = (await memory.find(ask, { count: 2 })).map((r) => r.text);
      if (found.length > 0) noise.push(`${ask} -> ${found}`);
    }
    assert.ok(right.length >= 14, `맞게 떠올린 것 ${right.length}/${set.asks.length}`);
    assert.ok(wrong.length === 0, `틀린 옛말을 떠올림: ${wrong.join(' | ')}`);
    assert.ok(noise.length <= 1, `맞는 것이 없는데 떠올림: ${noise.join(' | ')}`);
  });
}
