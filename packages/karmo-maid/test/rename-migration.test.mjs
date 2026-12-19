import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { moveLegacyHome } from '../dist/index.js';

test('옛 ~/.companion 만 있으면 ~/.karmo-maid 로 통째로 옮긴다', () => {
  const base = mkdtempSync(join(tmpdir(), 'maid-home-'));
  mkdirSync(join(base, '.companion'));
  writeFileSync(join(base, '.companion', 'conversation.jsonl'), 'hi\n');
  assert.equal(moveLegacyHome(base), true);
  assert.equal(existsSync(join(base, '.companion')), false);
  assert.equal(readFileSync(join(base, '.karmo-maid', 'conversation.jsonl'), 'utf8'), 'hi\n');
});

test('새 폴더가 이미 있으면 옛 폴더를 건드리지 않는다', () => {
  const base = mkdtempSync(join(tmpdir(), 'maid-home-'));
  mkdirSync(join(base, '.companion'));
  mkdirSync(join(base, '.karmo-maid'));
  assert.equal(moveLegacyHome(base), false);
  assert.equal(existsSync(join(base, '.companion')), true);
});

test('옮길 것이 없으면 아무것도 만들지 않는다', () => {
  const base = mkdtempSync(join(tmpdir(), 'maid-home-'));
  assert.equal(moveLegacyHome(base), false);
  assert.equal(existsSync(join(base, '.karmo-maid')), false);
});
