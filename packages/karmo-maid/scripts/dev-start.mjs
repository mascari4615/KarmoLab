#!/usr/bin/env node
/* KarmoMaid 개발판 시작. 런처의 개발판 버튼이 부름 (karmo-launch.json 의 dev 칸, 2026-12-20)
 * 작업 폴더의 소스를 그대로 띄움: TS 빌드 (dist), 창 프로그램 빌드 (cargo 가 있을 때), 서버.
 * - cmd 가 아니라 node: 저장소의 .cmd 는 LF 로 받아져 한글과 겹치면 cmd 가 줄을 잘못 끊음
 * - 창 프로그램은 방금 구운 debug 판을 KARMO_MAID_WINDOW_EXE 로 못박음. 안 그러면 서버가 release 판이나 이웃 저장소 것을 먼저 집음
 * - 런처는 터미널 없이 띄움 (KARMO_MAID_CONSOLE=hidden). 막히면 알림 창. 빌드 기록은 %TEMP%\karmo-maid-dev-build.log */
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(pkg, '..', '..');
const log = join(tmpdir(), 'karmo-maid-dev-build.log');
const hidden = process.env.KARMO_MAID_CONSOLE === 'hidden';

function stop(message) {
  if (hidden) {
    const text = message.replace(/'/g, "''");
    spawnSync('powershell', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', `Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('${text}', 'KarmoMaid 개발판') | Out-Null`], { windowsHide: true });
  } else {
    console.error(message);
  }
  process.exit(1);
}

/** 한 단계. 출력은 기록 파일에. 명령이 없으면 null */
function step(name, cmd, args, env = process.env) {
  appendFileSync(log, `\n[${new Date().toISOString()}] ${name}\n`);
  const r = spawnSync(cmd, args, { cwd: pkg, env, encoding: 'utf8', windowsHide: true, shell: process.platform === 'win32' && cmd === 'npm' });
  if (r.error && r.error.code === 'ENOENT') return null;
  appendFileSync(log, `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? String(r.error) : ''}\n`);
  // 셸로 띄운 npm 은 없어도 ENOENT 가 아니라 셸 오류로 끝남
  if (r.status !== 0 && /is not recognized|not found/i.test(r.stderr ?? '')) return null;
  return r.status === 0;
}

writeFileSync(log, `KarmoMaid 개발판 빌드 ${pkg}\n`);
/* 의존성: 이 패키지는 npm workspace 가 아니라 제 package-lock 을 가짐. 공유 checkout 은 아무도 npm install 을 안 해
   tsc 가 없어 첫 개발판 실행이 TS 빌드에서 멈췄음 (2026-12-20). 없거나 lock 이 더 새로우면 설치 */
const installed = join(pkg, 'node_modules', '.package-lock.json');
const lock = join(pkg, 'package-lock.json');
if (!existsSync(installed) || (existsSync(lock) && statSync(lock).mtimeMs > statSync(installed).mtimeMs)) {
  const deps = step('의존성 설치', 'npm', ['install', '--no-audit', '--no-fund']);
  if (deps === null) stop('npm 이 없어 KarmoMaid 개발판을 못 빌드했다. Node.js 를 깔아 줘.');
  if (deps !== true) stop(`KarmoMaid 개발판 의존성 설치 실패. 기록: ${log}`);
}
const ts = step('TS 빌드', 'npm', ['run', 'build']);
if (ts === null) stop('npm 이 없어 KarmoMaid 개발판을 못 빌드했다. Node.js 를 깔아 줘.');
if (ts !== true) stop(`KarmoMaid 개발판 TS 빌드 실패. 기록: ${log}`);

const target = join(repo, 'apps', 'karmolab-tauri', 'target');
const built = step('창 프로그램 빌드', 'cargo', ['build', '--manifest-path', join(repo, 'apps', 'karmolab-tauri', 'src-tauri-karmo-maid', 'Cargo.toml'), '--bin', 'karmo-maid'], { ...process.env, CARGO_TARGET_DIR: target });
if (built === false) stop(`KarmoMaid 개발판 창 프로그램 빌드 실패. 기록: ${log}`);
const exe = join(target, 'debug', 'karmo-maid.exe');
const env = existsSync(exe) ? { ...process.env, KARMO_MAID_WINDOW_EXE: exe } : process.env;

const server = spawn(process.execPath, [join(pkg, 'demo', 'face.mjs')], { cwd: pkg, env, stdio: 'inherit', windowsHide: true });
server.on('exit', (code) => {
  if (code !== 0 && code !== null) stop(`KarmoMaid 개발판 서버가 멈췄다 (${code}). 기록: ${join(homedir(), '.karmo-maid', '서버.log')}`);
  process.exit(code ?? 0);
});