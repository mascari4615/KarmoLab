/**
 * 매일 맞히기 표의 항목이 늘거나 줄어도 최근 정답이 다시 안 나오는가
 *
 * 순서를 이어 적는 쪽 (`lib-table.mjs`) 과 읽는 쪽 (`daily-engine.ts`) 을 실제 표로 같이 봄
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { withOrder } from './lib-table.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const { outputFiles } = await build({ absWorkingDir: root, entryPoints: ['src/widgets/arcade/games/daily-engine.ts'], bundle: true, write: false, format: 'esm' });
const engine = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const DAY = 86400_000;
const start = Date.parse('2027-01-05T12:00:00+09:00');
const modes = ['', 'silhouette'];
const ids = ['pokemon', 'bluearchive', 'lol', 'genshin'];
const table = (id) => JSON.parse(readFileSync(`${root}data/daily/${id}.json`, 'utf8'));
const added = (t, ...names) => ({ ...t, items: [...names.map((name) => ({ ...t.items[0], name })), ...t.items] });
const removed = (t, ...names) => ({ ...t, items: t.items.filter((i) => !names.includes(i.name)) });
/** `from` 일째부터 `days` 일의 정답 */
const answers = (t, mode, from, days) => Array.from({ length: days }, (_, i) => engine.answerOf(t, new Date(start + (from + i) * DAY), mode).name);

const renamed = (name) => `${name} (개명)`;
/** 매주 표가 바뀌는 석 달. 표마다 받은 날과, 며칠 늦게 쓰이기 시작한 날 */
function season(first, save) {
  const versions = [[0, first]];
  const lags = [1, 2, 7, 3];
  let gone = [];
  for (let week = 1; week <= 12; week += 1) {
    const day = week * 7;
    const was = versions.at(-1)[1];
    const at = new Date(start + day * DAY);
    const [yesterday, today, tomorrow] = [-1, 0, 1].map((d) => engine.answerOf(was, new Date(+at + d * DAY)).name);
    /* 하나 늚, 셋 늚, 오늘과 내일 정답이 빠졌다가 다음 주에 돌아옴, 어제 정답의 이름이 바뀜 */
    const next = [
      () => added(was, `새 항목 ${week}`),
      () => added(was, ...gone, ...['가', '나', '다'].map((n) => `새 항목 ${week}${n}`)),
      () => removed(was, ...(gone = [today, tomorrow])),
      () => added(removed(was, yesterday), renamed(yesterday))
    ][week % 4]();
    versions.push([day + lags[week % 4], save(next, was, +at)]);
  }
  return versions;
}
/** 앞뒤 30일 안에 같은 정답이 다시 나온 횟수 */
function repeats(versions, mode) {
  const last = new Map();
  let count = 0;
  for (let day = 0; day < 13 * 7 + 30; day += 1) {
    const t = versions.findLast(([from]) => from <= day)[1];
    /* 이름이 바뀌어도 같은 항목 */
    const name = answers(t, mode, day, 1)[0].replaceAll(' (개명)', '');
    if (day - last.get(name) <= 30) count += 1;
    last.set(name, day);
  }
  return count;
}

for (const id of ids) {
  test(`${id}: 매주 늘고 줄어도 30일 안에 같은 정답이 다시 안 나옴`, () => {
    for (const mode of modes) assert.equal(repeats(season(table(id), withOrder), mode), 0, mode);
  });

  test(`${id}: 순서에 항목 전부가 한 번씩. 표를 손으로 고쳤으면 npm run fetch:daily`, () => {
    const t = table(id);
    const names = t.items.map((i) => i.name).sort();
    for (const mode of modes) {
      assert.deepEqual([...t.order[mode || 'attr']].sort(), names);
      assert.deepEqual(answers(t, mode, 0, names.length).sort(), names, '한 주기 안에 중복 없음');
    }
  });
}

test('위 횟수가 실제로 재는가. 순서를 안 적으면 다시 나옴', () => {
  const { order, ...bare } = table('genshin');
  assert.ok(order);
  assert.ok(repeats(season(bare, (next) => next), '') > 0);
});

test('새 항목은 30일 동안 정답이 아니고, 한 주기 안에 한 번 나옴. 나머지의 차례는 그대로', () => {
  const was = table('genshin');
  for (let i = 0; i < 50; i += 1) {
    const name = `새 항목 ${i}`;
    const next = withOrder(added(was, name), was, start);
    for (const mode of modes) {
      const lap = answers(next, mode, 0, next.items.length);
      assert.ok(lap.indexOf(name) >= 30, `${name}: ${lap.indexOf(name)}`);
      assert.deepEqual(lap.filter((n) => n !== name), answers(was, mode, 0, was.items.length));
    }
  }
});

test('항목이 그대로면 순서도 그대로. 새 주제는 순서를 새로 지음', () => {
  const was = table('genshin');
  assert.equal(withOrder({ ...was, order: undefined, fetchedAt: '2027-01-05' }, was, start).order, was.order);
  const { order, ...fresh } = was;
  const made = withOrder(fresh, null, start);
  assert.deepEqual([...made.order.attr].sort(), [...order.attr].sort());
  assert.notDeepEqual(made.order.attr, made.order.silhouette);
});

test('손으로 고쳐 순서와 어긋난 표도 문제를 냄. 다음에 저장할 때 순서가 맞춰짐', () => {
  const was = table('genshin');
  const [gone] = answers(was, '', 0, 1);
  const edited = added(removed(was, gone), '손으로 넣음');
  assert.ok(answers(edited, '', 0, 200).every(Boolean));
  const saved = withOrder(edited, edited, start);
  assert.deepEqual([...saved.order.attr].sort(), saved.items.map((i) => i.name).sort());
});
