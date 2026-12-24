#!/usr/bin/env node
/**
 * 밀 커밋이 바꾼 파일의 오탈자와 한글 식별자. push 전에 몇 초로 판정 (2026-12-24)
 *
 * 최근 verify 빨강 60판 중 41판이 이 둘. push 전 검사는 `apps/karmolab` 만 펼쳐 봐서
 * 다른 앱 (maple-room, newyear) 의 것은 CI 에서야 드러남.
 * 작업 폴더가 아니라 커밋을 읽음. 남이 만들다 만 파일로 내 push 를 막지 않기 위함.
 *
 * 사용: KL_PUSH_SHA=<sha> node scripts/audit-pushed-text.mjs   (없으면 HEAD)
 * 나감값: 0 = 없음 / 1 = 있음 / 2 = 못 쟀다(CANNOT-RUN)
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { countsNames, hangulIdentifiers } from './lib/hangul-identifiers.mjs';

/* 훅이 물려준 git 변수는 다른 저장소를 가리킬 수 있음 */
const env = { ...process.env };
for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[k];

const cannotRun = (why) => {
  console.log(`[pushed-text] CANNOT-RUN: ${why}`);
  process.exit(2);
};
const git = (args, cwd, input) => {
  const r = spawnSync('git', args, { cwd, env, input, maxBuffer: 512 * 1024 * 1024 });
  if (r.status !== 0) cannotRun(`git ${args[0]} 실패. ${String(r.stderr ?? r.error).trim().split('\n')[0]}`);
  return r.stdout;
};

const root = git(['rev-parse', '--show-toplevel'], process.cwd()).toString().trim();
const sha = git(['rev-parse', '--verify', `${process.env.KL_PUSH_SHA || 'HEAD'}^{commit}`], root).toString().trim();
const base = git(['merge-base', 'origin/main', sha], root).toString().trim();
const changed = git(['diff', '--name-only', '-z', '--diff-filter=ACMRT', base, sha], root)
  .toString().split('\0').filter(Boolean);
if (!changed.length) {
  console.log('[pushed-text] 바뀐 파일 없음');
  process.exit(0);
}

let red = false;
let blind = false;
const work = mkdtempSync(path.join(tmpdir(), 'kl-pushed-text-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

/* 오탈자. 제외 목록이 경로로 적혀 있어 같은 경로로 펼침. 설정도 밀 커밋의 것 */
const wanted = changed.includes('_typos.toml') ? changed : [...changed, '_typos.toml'];
/* 링크(120000)와 서브모듈(160000)은 읽을 글이 아님 */
const blobs = git(['ls-tree', '-r', '-z', sha, '--', ...wanted.map((f) => `:(literal)${f}`)], root).toString().split('\0')
  .map((l) => /^100\d{3} blob ([0-9a-f]+)\t([\s\S]+)$/.exec(l)).filter(Boolean);
/* 파일마다 git 을 띄우면 윈도우에서 하나에 400ms. 한 프로세스로 전부 받음 */
const packed = git(['cat-file', '--batch'], root, blobs.map(([, id]) => `${id}\n`).join(''));
let at = 0;
for (const [, , rel] of blobs) {
  const headEnd = packed.indexOf(10, at);
  const size = Number(packed.toString('utf8', at, headEnd).split(' ').pop());
  if (headEnd < 0 || !Number.isSafeInteger(size)) cannotRun(`${rel} 을 커밋에서 못 읽었다`);
  const to = path.join(work, rel);
  mkdirSync(path.dirname(to), { recursive: true });
  writeFileSync(to, packed.subarray(headEnd + 1, headEnd + 1 + size));
  at = headEnd + 1 + size + 1;
}
const typos = spawnSync('typos', ['.'], { cwd: work, env, encoding: 'utf8' });
if (typos.error) {
  blind = true;
  console.log('[pushed-text] 오탈자는 못 쟀다. typos 가 이 기계에 없다 (CI 가 본다)');
} else if (typos.status === 2) {
  red = true;
  console.error(`[pushed-text] 오탈자:\n${typos.stdout.trim()}`);
  console.error('  → 고치거나, 오타가 아니면 `_typos.toml` 에 까닭과 함께 등록');
} else if (typos.status !== 0) {
  blind = true;
  console.log(`[pushed-text] 오탈자는 못 쟀다. typos exit ${typos.status}. ${typos.stderr.trim().split('\n')[0]}`);
}

/* 한글 식별자. 베이스라인이 있는 파일은 그만큼 봐줌 */
let ts;
try {
  ts = createRequire(import.meta.url)(path.join(root, 'apps/karmolab/node_modules/typescript/lib/typescript.js'));
} catch {
  blind = true;
  console.log('[pushed-text] 한글 식별자는 못 쟀다. apps/karmolab 의 TypeScript 가 없다 (npm ci)');
}
if (ts) {
  const allowed = JSON.parse(readFileSync(path.join(root, 'data/identifier-lang-baseline.json'), 'utf8')).byFile ?? {};
  for (const [, , rel] of blobs.filter(([, , f]) => countsNames(f))) {
    const hits = hangulIdentifiers(ts, rel, readFileSync(path.join(work, rel), 'utf8'));
    if (hits.length <= (allowed[rel] ?? 0)) continue;
    red = true;
    console.error(`[pushed-text] 한글 식별자 ${hits.length}개: ${rel}`);
    for (const h of hits.slice(0, 5)) console.error(`  ${h.line}: ${h.name}`);
    console.error("  → 영문 이름으로. 자료 열쇠면 따옴표로 감싼다 ({ '가': 1 })");
  }
}

if (red) process.exit(1);
if (blind) process.exit(2);
console.log(`[pushed-text] OK. 바뀐 파일 ${changed.length}개에 오탈자, 한글 식별자 없음`);
