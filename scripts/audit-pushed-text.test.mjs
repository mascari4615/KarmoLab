import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('audit-pushed-text.mjs', import.meta.url));
const modules = fileURLToPath(new URL('../apps/karmolab/node_modules', import.meta.url));
const win = process.platform === 'win32';

/* 가짜 typos. `badword` 가 든 파일이 있으면 진짜처럼 2 로 나감 */
const fakeTypos = '#!/bin/sh\ngrep -rn badword --include="*.*js" . && exit 2\nexit 0\n';

function fixture(t, { typos = !win } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'kl-pushed-text-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const repo = path.join(dir, 'repo');
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  if (typos) {
    writeFileSync(path.join(bin, 'typos'), fakeTypos);
    chmodSync(path.join(bin, 'typos'), 0o755);
  }
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX', 'KL_PUSH_SHA']) delete env[k];
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.hooksPath=', '-c', 'commit.gpgsign=false', ...args],
      { cwd: repo, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const write = (rel, text) => {
    mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    writeFileSync(path.join(repo, rel), text);
  };
  const commit = (files) => {
    for (const [rel, text] of Object.entries(files)) write(rel, text);
    git('add', '-A', '--', ...Object.keys(files));
    git('commit', '-qm', 'x');
    return git('rev-parse', 'HEAD');
  };
  mkdirSync(repo);
  git('init', '-q', '-b', 'main');
  commit({
    '_typos.toml': '', '.gitignore': 'node_modules\n', 'old.mjs': 'const 옛날 = 1; // badword\n',
    'data/identifier-lang-baseline.json': '{"count":0,"byFile":{}}\n',
  });
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  mkdirSync(path.join(repo, 'apps/karmolab'), { recursive: true });
  symlinkSync(modules, path.join(repo, 'apps/karmolab/node_modules'), 'junction');
  if (!typos && !win) symlinkSync(spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim(), path.join(bin, 'git'));
  /* typos 없는 판은 진짜도 안 보이게 git 만 남김 */
  const PATH = typos || win ? [bin, process.env.PATH].join(path.delimiter) : bin;
  const run = (sha) => {
    const r = spawnSync(process.execPath, [script], { cwd: repo, encoding: 'utf8', env: { ...env, PATH, KL_PUSH_SHA: sha } });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  return { commit, write, run };
}

test('이미 있던 것은 안 보고 내가 바꾼 파일이 깨끗하면 통과', { skip: win }, (t) => {
  const f = fixture(t);
  const r = f.run(f.commit({ 'apps/room/a.mjs': "const seen = { '레헬른': 1 }; // 한국어 주석\n", 'apps/room/한글 이름.mjs': 'const ok = 1;\n' }));
  assert.equal(r.code, 0, r.out);
});

test('karmolab 밖 앱의 한글 식별자를 막음', (t) => {
  const f = fixture(t);
  const r = f.run(f.commit({ 'apps/room/a.test.ts': 'const seen = { 레헬른: 1 };\n' }));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /apps\/room\/a\.test\.ts\n\s+1: 레헬른/);
});

test('오탈자를 막음 (typos 의 2 는 못 잼이 아님)', { skip: win }, (t) => {
  const f = fixture(t);
  const r = f.run(f.commit({ 'apps/room/b.mjs': '// badword\n' }));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /b\.mjs/);
});

test('작업 폴더가 아니라 밀 커밋을 읽음', { skip: win }, (t) => {
  const f = fixture(t);
  const sha = f.commit({ 'c.mjs': 'const ok = 1;\n' });
  f.write('c.mjs', 'const 나쁨 = 1; // badword\n');
  assert.equal(f.run(sha).code, 0);
});

test('typos 가 없으면 통과가 아니라 못 쟀다', { skip: win }, (t) => {
  const f = fixture(t, { typos: false });
  const r = f.run(f.commit({ 'd.mjs': 'const ok = 1;\n' }));
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /typos 가 이 기계에 없다/);
});
