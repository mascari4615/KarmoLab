import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adoptOldEnv } from '../src/env-file.mjs';

test('옛 폴더의 .env 는 새 자리가 비었을 때만 옮겨 옴', async (t) => {
  const apps = await mkdtemp(join(tmpdir(), 'karmo-files-'));
  t.after(() => rm(apps, { recursive: true }));
  const [old, app] = [join(apps, 'files'), join(apps, 'karmo-files')];
  await mkdir(old);
  await mkdir(app);
  assert.equal(await adoptOldEnv(app), join(app, '.env'));
  assert.equal(existsSync(join(app, '.env')), false);

  await writeFile(join(old, '.env'), 'A=1');
  await adoptOldEnv(app);
  assert.equal(await readFile(join(app, '.env'), 'utf8'), 'A=1');
  assert.equal(existsSync(join(old, '.env')), false);

  await writeFile(join(old, '.env'), 'A=2');
  await adoptOldEnv(app);
  assert.equal(await readFile(join(app, '.env'), 'utf8'), 'A=1');
});
