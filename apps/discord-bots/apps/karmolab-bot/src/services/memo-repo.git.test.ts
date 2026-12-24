/**
 * 진짜 git 으로 memo 올리기와 되감기를 함께 돌린다 (2026-12-24 점검에서 재현한 손실들).
 * 가짜 git 으로는 못 잡았다. 둘을 따로 시험하면 둘 다 통과하고, 이어 돌리면 메모가 지워졌다.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commitAndPushMemoFile, createMemoPushGitRunner, type MemoPushDeps } from './memo-push';
import { createGitRunner, syncMemoOnce } from './memo-sync';

const quiet = { log: () => {}, warn: () => {}, error: () => {} };
const URL = 'https://x-access-token:TOK@github.com/o/r.git';
let base: string, bare: string, memo: string, other: string;

const git = (dir: string, ...args: string[]): string =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8', stdio: 'pipe' });
const write = (dir: string, name: string, body: string): string => {
  const file = path.join(dir, name);
  fs.writeFileSync(file, body);
  return file;
};
/** 다른 컴퓨터가 먼저 올린 상황 */
const ahead = (name = 'theirs.md', body = 'x\n'): void => {
  git(other, 'pull', '-q');
  write(other, name, body);
  git(other, 'add', '.');
  git(other, 'commit', '-qm', `ahead ${name}`);
  git(other, 'push', '-q');
};
const deps = (extra: Partial<MemoPushDeps> = {}): MemoPushDeps => ({ token: 'TOK', memoRepoPath: memo, repoSlug: 'o/r', branch: 'main', logger: quiet, ...extra });
const push = (file: string, extra: Partial<MemoPushDeps> = {}) => commitAndPushMemoFile({}, file, 'bot: note', deps(extra));
const sync = () => syncMemoOnce({ token: 'TOK', memoRepoPath: memo, repoSlug: 'o/r', branch: 'main' }, createGitRunner(), quiet);
const remote = (name: string): string => git(bare, 'show', `main:${name}`);

beforeEach(() => {
  vi.stubEnv('GIT_CONFIG_GLOBAL', os.devNull);
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'memo-repo-'));
  bare = path.join(base, 'bare.git');
  memo = path.join(base, 'memo');
  other = path.join(base, 'other');
  git(base, 'init', '-q', '--bare', '-b', 'main', bare);
  git(base, 'init', '-q', '-b', 'main', memo);
  git(memo, 'config', 'user.name', 't');
  git(memo, 'config', 'user.email', 't@t');
  write(memo, 'a.md', 'a\n');
  write(memo, '그라비티.md', 'x\n');
  git(memo, 'add', '.');
  git(memo, 'commit', '-qm', 'init');
  git(memo, 'config', `url.file://${bare}.insteadOf`, URL);
  git(memo, 'push', '-q', URL, 'HEAD:main');
  git(base, 'clone', '-q', bare, other);
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(base, { recursive: true, force: true });
});

describe('올리기', () => {
  it('원격이 앞서 있어도 추적 파일의 수정이 올라간다', async () => {
    ahead();
    expect((await push(write(memo, 'a.md', 'b\n'))).outcome).toBe('pushed');
    expect(remote('a.md')).toBe('b\n');
  });

  it('상관없는 다른 파일의 미커밋 편집은 그대로 남는다', async () => {
    ahead();
    write(memo, 'a.md', '쓰는 중\n');
    expect((await push(write(memo, '새 메모.md', 'n\n'))).outcome).toBe('pushed');
    expect(fs.readFileSync(path.join(memo, 'a.md'), 'utf8')).toBe('쓰는 중\n');
  });

  it('그 편집이 원격 변경과 겹치면 손대지 않고 미룬다', async () => {
    ahead('a.md', '원격\n');
    write(memo, 'a.md', '쓰는 중\n');
    expect((await push(write(memo, 'n.md', 'n\n'))).outcome).toBe('skipped:race');
    expect(fs.readFileSync(path.join(memo, 'a.md'), 'utf8')).toBe('쓰는 중\n');
    expect(git(memo, 'stash', 'list')).toBe('');
  });

  it('다른 작업이 같은 파일을 먼저 커밋했으면 오류가 아니다', async () => {
    const real = createMemoPushGitRunner();
    const racing = {
      ...real,
      async add(cfg: Parameters<typeof real.add>[0], rel: string) {
        await real.add(cfg, rel);
        git(memo, 'commit', '-qm', 'first', '--', rel);
      },
    };
    expect((await push(write(memo, 'n.md', 'n\n'), { git: racing })).outcome).toBe('pushed');
    expect(remote('n.md')).toBe('n\n');
  });
});

describe('push 에 실패한 메모', () => {
  const failOnce = async (): Promise<string> => {
    const hook = path.join(bare, 'hooks', 'pre-receive');
    fs.writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const file = write(memo, 'note.md', '소중\n');
    expect((await push(file)).outcome).toBe('error');
    fs.rmSync(hook);
    return file;
  };

  it('다시 부르면 올라간다', async () => {
    expect((await push(await failOnce())).outcome).toBe('pushed');
    expect(remote('note.md')).toBe('소중\n');
  });

  it('동기가 지우지 않고 마저 올린다', async () => {
    const file = await failOnce();
    ahead();
    await sync();
    expect(fs.existsSync(file)).toBe(true);
    expect(remote('note.md')).toBe('소중\n');
  });
});

describe('동기', () => {
  it('사람이 만든 안 올라간 커밋은 지우지도 대신 올리지도 않는다', async () => {
    const file = write(memo, 'mine.md', 'm\n');
    git(memo, 'add', '.');
    git(memo, 'commit', '-qm', 'mine');
    ahead();
    await expect(sync()).rejects.toThrow(/안 올라간 커밋 1개/);
    expect(fs.existsSync(file)).toBe(true);
  });

  it('한글 이름 파일도 옛 판 그대로면 되감고, 새 편집이면 멈춘다', async () => {
    git(other, 'pull', '-q');
    write(other, '그라비티.md', 'v2\n');
    git(other, 'commit', '-qam', 'v2');
    git(other, 'push', '-q');
    await sync();
    ahead();
    write(memo, '그라비티.md', 'x\n');
    await sync();
    expect(fs.readFileSync(path.join(memo, '그라비티.md'), 'utf8')).toBe('v2\n');
    ahead('more.md');
    write(memo, '그라비티.md', '새로 씀\n');
    await expect(sync()).rejects.toThrow(/그라비티\.md/);
  });
}, 30_000);
