#!/usr/bin/env node
/**
 * 구운 묶음에서 뜻 기억이 정말 켜지나. 빈 폴더에서 시작해 라이브러리와 모델을 진짜로 받음 (300MB 안팎)
 *
 *   node scripts/check-meaning-pack.mjs <묶음 폴더> <받을 폴더>
 *   node scripts/check-meaning-pack.mjs <묶음 폴더> <받을 폴더> --again   이미 받은 뒤. 또 받으면 실패
 *
 * 인터넷과 남의 서버에 기대므로 npm test 에 안 넣음. Windows 에서는 karmo-maid.yml 이 main 에 밀릴 때 돌림
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [pack, folder] = process.argv.slice(2, 4).map((path) => resolve(path));
const { meaningMemory, measureWithSmallModel } = await import(pathToFileURL(join(pack, 'dist', 'index.js')).href);
const answers = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'test-support', 'meaning-answers.json'), 'utf8')).check;
const size = (path) => (statSync(path).isDirectory() ? readdirSync(path).reduce((n, f) => n + size(join(path, f)), 0) : statSync(path).size);

const stay = setInterval(() => {}, 1000);
const start = Date.now();
let failed = false;
const measure = measureWithSmallModel({ folder, log: (m) => { console.log(`[뜻] ${m}`); if (m.includes('낱말로만') || (process.argv.includes('--again') && m.includes('받는 중'))) failed = true; } });
while (await measure.measure('준비됐나', 'asked') === null || failed) {
  if (failed || Date.now() - start > 10 * 60_000) { console.error('뜻 기억이 안 켜졌거나 다시 받음'); process.exit(1); }
  await new Promise((done) => setTimeout(done, 500));
}
console.log(`켜지기까지 ${((Date.now() - start) / 1000).toFixed(0)}초, 받은 폴더 ${(size(folder) / 1e6).toFixed(0)}MB, ${process.platform} ${process.arch}, Node ${process.version}`);

const memory = new meaningMemory({ measure });
const lines = [...answers.memories, ...answers.chatter, ...answers.twice.map(([, again]) => again)];
await memory.store(lines.map((text, at) => ({ role: 'sensed', channel: 'web', text, at })));
let right = 0;
let noise = 0;
const t0 = Date.now();
for (const [ask, answer] of answers.asks) {
  const fine = [answer, ...answers.twice.filter(([a]) => a === answer).map(([, again]) => again)];
  if ((await memory.find(ask, { count: 2 })).some((r) => fine.includes(r.text))) right += 1;
}
for (const ask of answers.nothing) if ((await memory.find(ask, { count: 2 })).length > 0) noise += 1;
console.log(`맞게 떠올림 ${right}/${answers.asks.length}, 없는 물음에 헛것 ${noise}/${answers.nothing.length}, 물음 하나 ${Math.round((Date.now() - t0) / (answers.asks.length + answers.nothing.length))}ms`);
clearInterval(stay);
process.exit(right >= 13 && noise <= 2 ? 0 : 1);
