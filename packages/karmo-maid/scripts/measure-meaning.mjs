#!/usr/bin/env node
/**
 * 뜻으로 찾기가 얼마나 맞히나. 정답 세트 (`test-support/meaning-answers.json`) 로 모델마다 잼
 *
 *   node scripts/measure-meaning.mjs              지금 모델
 *   node scripts/measure-meaning.mjs old e5 now   견주기
 *   node scripts/measure-meaning.mjs --record     지금 모델의 벡터를 시험용으로 다시 적음
 *
 * 모델이나 앞에 붙이는 글, 정답 세트를 바꿨으면 --record 까지. 안 하면 `test/meaning-answers.test.mjs` 가 빨강
 */
import { fork } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { meaningMemory, meaningModel, similarity } from '../dist/index.js';
import { pack } from '../dist/memory/meaning.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const answers = JSON.parse(readFileSync(join(root, 'test-support', 'meaning-answers.json'), 'utf8'));
const MODELS = {
  now: meaningModel,
  old: { name: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2', dtype: 'q8', asked: '', stored: '' },
  e5: { name: 'Xenova/multilingual-e5-small', dtype: 'q8', asked: 'query: ', stored: 'passage: ' },
};

const size = (path) => (existsSync(path) === false ? 0 : statSync(path).isDirectory() ? readdirSync(path).reduce((n, f) => n + size(join(path, f)), 0) : statSync(path).size);
const at = (xs, p) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * p)].toFixed(2);
const pool = (set) => [...set.memories, ...set.chatter, ...set.twice.map(([, again]) => again)];

/** 모델을 진짜와 같은 프로세스로 띄워 문장을 전부 잼 */
async function embedAll(model) {
  const cache = join(dirname(createRequire(import.meta.url).resolve('@huggingface/transformers')), '..', '.cache', model.name);
  const had = size(cache) > 0;
  const start = Date.now();
  const child = fork(join(root, 'dist', 'memory', 'meaning-child.js'), [model.name, model.dtype], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  let lost = () => {};
  child.once('exit', () => lost(new Error(`${model.name} 프로세스가 끝남`)));
  const answer = () => new Promise((done, fail) => { lost = fail; child.once('message', done); });
  const first = await answer();
  if (first.ready !== true) throw new Error(`${model.name}: ${first.failed}`);
  const loaded = Date.now() - start;
  const v = {};
  const t0 = Date.now();
  let count = 0;
  for (const set of [answers.tune, answers.check]) {
    for (const [as, texts] of [['stored', pool(set)], ['asked', [...set.asks.map(([ask]) => ask), ...set.nothing]]]) {
      for (const text of texts) {
        child.send({ id: 1, text: model[as] + text });
        v[`${as} ${text}`] = (await answer()).v;
        count += 1;
      }
    }
  }
  const perLine = (Date.now() - t0) / count;
  const status = `/proc/${child.pid}/status`;
  const memory = existsSync(status) ? `${Math.round(Number(/VmRSS:\s+(\d+)/.exec(readFileSync(status, 'utf8'))[1]) / 1024)}MB` : '못 잼';
  child.kill();
  console.log(`\n== ${model.name} ${model.dtype}`);
  console.log(`받은 크기 ${(size(cache) / 1e6).toFixed(0)}MB, 준비 ${(loaded / 1000).toFixed(1)}초 (${had ? '받아 둔 것' : '받는 시간까지'}), 한 줄 ${perLine.toFixed(0)}ms, 메모리 ${memory}`);
  return v;
}

/** 진짜 기억에 담고 진짜로 물음 */
async function recall(v, set, gap) {
  const memory = new meaningMemory({ measure: { model: 'x', measure: async (text, as) => v[`${as} ${text}`] }, gap });
  await memory.store(pool(set).map((text, i) => ({ role: 'sensed', channel: 'web', text, at: i })));
  let right = 0;
  let wrong = 0;
  for (const [ask, answer] of set.asks) {
    const found = (await memory.find(ask, { count: 2 })).map((r) => r.text);
    const fine = [answer, ...set.twice.filter(([a]) => a === answer).map(([, again]) => again)];
    if (found.some((t) => fine.includes(t))) right += 1;
    else if (found.length > 0) wrong += 1;
  }
  let noise = 0;
  for (const ask of set.nothing) if ((await memory.find(ask, { count: 2 })).length > 0) noise += 1;
  return { right, wrong, noise };
}

const names = process.argv.slice(2).filter((a) => a.startsWith('--') === false);
if (process.argv.includes('--record') && names.length > 0 && names.includes('now') === false) throw new Error('--record 는 지금 모델 (now) 만 적음');
for (const name of names.length > 0 ? names : ['now']) {
  const model = MODELS[name];
  if (model === undefined) throw new Error(`모르는 이름 ${name}. 고를 수 있는 것: ${Object.keys(MODELS).join(', ')}`);
  const v = await embedAll(model);
  // 문턱을 안 정한 모델은 tune 에서 헛것이 하나 이하인 가장 낮은 값. 그 모델이 낼 수 있는 가장 좋은 쪽
  let gap = model.gap ?? 0;
  if (model.gap === undefined) while ((await recall(v, answers.tune, gap)).noise > 1) gap += 0.005;
  for (const [title, set] of [['tune', answers.tune], ['check', answers.check]]) {
    const right = [];
    const other = [];
    let first = 0;
    let old = 0;
    const lines = pool(set);
    for (const [ask, answer] of set.asks) {
      const fine = [answer, ...set.twice.filter(([a]) => a === answer).map(([, again]) => again)];
      const scored = lines.map((text) => [text, similarity(v[`asked ${ask}`], v[`stored ${text}`])]).sort((a, b) => b[1] - a[1]);
      if (fine.includes(scored[0][0])) first += 1;
      for (const [text, s] of scored) (fine.includes(text) ? right : other).push(s);
    }
    for (const ask of set.nothing) if (lines.some((text) => similarity(v[`asked ${ask}`], v[`stored ${text}`]) >= 0.5)) old += 1;
    const r = await recall(v, set, gap);
    console.log(`[${title}] 1등 적중 ${first}/${set.asks.length} | 점수 가운데값: 맞는 말 ${at(right, 0.5)}, 딴 말 ${at(other, 0.5)} (위 5% ${at(other, 0.95)})`);
    console.log(`  넷째보다 ${gap.toFixed(3)} 앞설 때만: 맞게 떠올림 ${r.right}/${set.asks.length}, 틀린 것 ${r.wrong}, 없는 물음에 헛것 ${r.noise}/${set.nothing.length} | 옛 문턱 0.5 면 헛것 ${old}/${set.nothing.length}`);
  }
  if (process.argv.includes('--record') && name === 'now') {
    const file = join(root, 'test-support', 'meaning-vectors.json');
    const lines = Object.entries(v).map(([key, value]) => `    ${JSON.stringify(key)}: "${pack(value)}"`);
    writeFileSync(file, `{\n  "model": ${JSON.stringify(`${model.name} ${model.dtype} ${model.asked} ${model.stored}`)},\n  "vectors": {\n${lines.join(',\n')}\n  }\n}\n`);
    console.log(`적음 ${file} (${lines.length}줄, ${(size(file) / 1024).toFixed(0)}KB)`);
  }
}
