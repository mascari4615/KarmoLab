/**
 * 뭉치가 바뀌어 나가도 그날 (KST) 문제는 그대로인가. 초성 낱말과 타자 문장
 *
 * 배포가 붙이는 앞 뭉치 (`lib/daily-pool.mjs`) 부터 게임이 그날 내는 문제 (`core/dailycho.ts`, `core/dailytype.ts`) 까지 한 줄로 봄
 * 뭉치는 저장소의 실제 뭉치
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { typePool, wordPool } from './lib/daily-pool.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const kst = (day, time) => new Date(`${day}T${time}:00+09:00`);

for (const { game, pool, extra } of [
  { game: 'dailycho', pool: wordPool, extra: { word: '새낱말', tool: 'text' } },
  { game: 'dailytype', pool: typePool, extra: '새로 들어온 문장 하나를 맨 앞에 끼워 넣습니다.' }
]) {
  const committed = readFileSync(join(root, 'src/core', pool.file), 'utf8');
  const { items } = pool.parse(committed);
  const added = [extra, ...items];
  const removed = items.slice(1);

  /** 이 뭉치 파일이 실린 사이트에서, 그 시각에 나오는 문제 (초성은 답까지) */
  const site = async (ts) => {
    const out = await build({
      absWorkingDir: root, bundle: true, write: false, format: 'esm', logLevel: 'silent',
      entryPoints: [`src/core/${game}.ts`],
      plugins: [{ name: 'pool', setup: (b) => b.onLoad({ filter: /-pool\.generated\.ts$/ }, () => ({ contents: ts, loader: 'ts' })) }]
    });
    const core = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
    return (at) => core.run('today', { at: at.toISOString(), answers: '없음' });
  };

  /** 지금 나가 있는 사이트 흉내. `live.ts` 가 없으면 404 */
  const serve = async (t) => {
    const live = {};
    const server = createServer((req, res) => {
      const found = live.ts && req.url === `/core/${pool.file}`;
      res.writeHead(found ? 200 : 404).end(found ? live.ts : '');
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    t.after(() => server.close());
    const folder = `http://127.0.0.1:${server.address().port}/core`;
    /** 배포 한 번. 나간 파일이 다음 배포가 읽을 파일 */
    const deploy = async (next, at) => (live.ts = pool.render(await pool.hold(next, folder, +at)));
    return { live, deploy };
  };

  for (const [name, next] of [['늘어난', added], ['줄어든', removed]]) {
    test(`${game}: ${name} 뭉치가 낮에 나가도 그날 문제는 그대로, 다음 날부터 새 뭉치`, async (t) => {
      const { live, deploy } = await serve(t);
      /* 앞 뭉치 자리가 없던 옛 파일. 이 고침이 처음 배포되는 날의 모습 */
      live.ts = committed.slice(0, committed.indexOf('/** `until`'));
      assert.ok(!live.ts.includes('HELD_POOLS'));
      const before = await site(`${live.ts}\nexport const HELD_POOLS = [];`);
      const fresh = await site(pool.render({ items: next }));
      const now = await site(await deploy(next, kst('2026-12-29', '14:00')));

      assert.notEqual(fresh(kst('2026-12-29', '14:00')), before(kst('2026-12-29', '14:00')), '붙잡지 않으면 문제가 달라지는 뭉치여야 잰 것');
      for (const time of ['00:00', '14:00', '23:59']) assert.equal(now(kst('2026-12-29', time)), before(kst('2026-12-29', time)), time);
      assert.notEqual(fresh(kst('2026-12-30', '00:00')), before(kst('2026-12-30', '00:00')));
      for (const day of ['2026-12-30', '2026-12-31', '2027-01-01']) assert.equal(now(kst(day, '00:00')), fresh(kst(day, '00:00')), day);
    });
  }

  test(`${game}: 하루에 두 번 바뀌어도 그날은 처음 문제, 날이 지난 뒤 배포에서 앞 뭉치가 빠짐`, async (t) => {
    const { live, deploy } = await serve(t);
    live.ts = committed;
    const before = await site(committed);
    await deploy(added, kst('2026-12-29', '10:00'));
    const second = await site(await deploy(removed, kst('2026-12-29', '15:00')));
    assert.equal(second(kst('2026-12-29', '20:00')), before(kst('2026-12-29', '20:00')));
    assert.equal(second(kst('2026-12-30', '00:00')), (await site(pool.render({ items: removed })))(kst('2026-12-30', '00:00')));
    assert.equal(await deploy(removed, kst('2026-12-30', '09:00')), pool.render({ items: removed }));
  });

  test(`${game}: 자정 직전에 짓기 시작한 배포는 자정을 넘겨 나가도 그날 문제가 그대로`, async (t) => {
    const { live, deploy } = await serve(t);
    live.ts = committed;
    const before = await site(committed);
    /* 저녁에 한 번, 자정 직전에 또 한 번 */
    const evening = await site(await deploy(added, kst('2026-12-29', '20:00')));
    const late = await site(await deploy(removed, kst('2026-12-29', '23:58')));
    assert.equal(late(kst('2026-12-29', '23:59')), before(kst('2026-12-29', '23:59')));
    assert.equal(late(kst('2026-12-30', '00:03')), evening(kst('2026-12-30', '00:03')));
  });

  test(`${game}: 뭉치가 그대로면 파일도 그대로. 저장소의 파일에는 앞 뭉치가 없음`, async (t) => {
    const { live, deploy } = await serve(t);
    live.ts = committed;
    assert.equal(await deploy(items, kst('2026-12-29', '14:00')), committed);
    assert.deepEqual(pool.parse(committed).held, []);
  });

  test(`${game}: 나가 있는 뭉치를 못 읽으면 경고를 남기고 새 뭉치만 나감`, async (t) => {
    const { live, deploy } = await serve(t);
    const said = t.mock.method(console, 'log', () => {});
    for (const ts of [undefined, '<html></html>']) {
      live.ts = ts;
      assert.equal(await deploy(added, kst('2026-12-29', '14:00')), pool.render({ items: added }));
    }
    assert.deepEqual(said.mock.calls.map((c) => c.arguments[0].startsWith(`::warning::${pool.file}`)), [true, true]);
  });
}

test('배포가 뭉치를 만드는 단계에 지금 나가 있는 파일들의 폴더 주소를 줌', () => {
  const steps = readFileSync(join(root, '../../.github/workflows/pages-deploy.yml'), 'utf8').split(/^      - (?=name:|uses:)/m);
  const step = steps.find((s) => s.includes('run: npm run build:artifacts'));
  /* 올리는 프로젝트 (`karmolab-$app`, lab) 와 싣는 자리 (`apps/karmolab/`) 가 이 주소와 맞나 */
  assert.match(step, /^ +LIVE_POOLS: https:\/\/karmolab-lab\.pages\.dev\/apps\/karmolab\/src\/core$/m);
  assert.ok(steps.some((s) => s.includes('rsync -a --exclude \'node_modules\' apps/karmolab/ apps/blog/_site/apps/karmolab/')));
  assert.ok(steps.some((s) => s.includes('--project-name "karmolab-$app"')));
  assert.match(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts['build:artifacts'], /gen:type-pool .*gen:word-pool .*node build\.mjs/);
});
