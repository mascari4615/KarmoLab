import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { moveLegacyHome } from '../dist/index.js';

const fresh = () => mkdtempSync(join(tmpdir(), 'maid-home-'));

test('옛 ~/.companion 만 있으면 ~/.karmo-maid 로 통째로 옮긴다', () => {
  const base = fresh();
  mkdirSync(join(base, '.companion'));
  writeFileSync(join(base, '.companion', 'conversation.jsonl'), 'hi\n');
  assert.equal(moveLegacyHome(base).moved, 1);
  assert.equal(existsSync(join(base, '.companion')), false);
  assert.equal(readFileSync(join(base, '.karmo-maid', 'conversation.jsonl'), 'utf8'), 'hi\n');
});

test('새 폴더가 먼저 생겼어도 합친다. 겹치면 옛 것이 정본, 새 것은 .before-merge 로 남는다', () => {
  const base = fresh();
  mkdirSync(join(base, '.companion', 'hands'), { recursive: true });
  writeFileSync(join(base, '.companion', 'conversation.jsonl'), 'old\n');
  writeFileSync(join(base, '.companion', '서버.log'), 'old log\n');
  mkdirSync(join(base, '.karmo-maid'));
  writeFileSync(join(base, '.karmo-maid', '서버.log'), 'new log\n');
  const r = moveLegacyHome(base);
  assert.equal(r.moved, 3);
  assert.deepEqual(r.kept, ['서버.log']);
  assert.deepEqual(r.failed, []);
  assert.equal(readFileSync(join(base, '.karmo-maid', 'conversation.jsonl'), 'utf8'), 'old\n');
  assert.equal(readFileSync(join(base, '.karmo-maid', '서버.log'), 'utf8'), 'old log\n');
  assert.equal(readFileSync(join(base, '.karmo-maid', '서버.log.before-merge'), 'utf8'), 'new log\n');
  assert.equal(existsSync(join(base, '.karmo-maid', 'hands')), true);
  assert.equal(existsSync(join(base, '.companion')), false);
});

test('옮길 것이 없으면 아무것도 만들지 않는다', () => {
  const base = fresh();
  assert.equal(moveLegacyHome(base).moved, 0);
  assert.equal(existsSync(join(base, '.karmo-maid')), false);
});
