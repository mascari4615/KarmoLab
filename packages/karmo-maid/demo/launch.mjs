/**
 * 채팅 창을 한 줄로 켠다.
 *
 *   npm run page           일 방 (코딩 CLI)
 *   npm run page:talk      말 방 (곁에)
 *   npm run page:preview   가짜 미리보기
 *   npm run page:grok      그록 강제 + 일
 */
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
/** io 저장소. 우산 뿌리로 두면 memo/private 까지 손이 간다. */
const ioRoot = join(here, '..', '..', '..');

/** 자격 있는 진짜 두뇌. 미리보기는 사람이 고를 때만. */
export function readyBrain(env = process.env) {
  const home = env.GROK_HOME?.trim() || join(homedir(), '.grok');
  if (existsSync(join(home, 'auth.json'))) return 'grok';
  return 'claude';
}

export function launchEnv(argv, env = process.env) {
  const preview = argv.includes('preview');
  const grok = argv.includes('grok');
  const talk = argv.includes('talk');
  const brain = preview
    ? 'preview'
    : grok
      ? 'grok'
      : (env.KARMO_MAID_BRAIN?.trim() || readyBrain(env));
  const tools = preview || talk
    ? 'talk'
    : (env.KARMO_MAID_TOOLS?.trim() || (brain === 'preview' ? 'talk' : 'work'));
  return {
    ...env,
    KARMO_MAID_SURFACE: 'page',
    KARMO_MAID_BRAIN: brain,
    KARMO_MAID_TOOLS: tools,
    KARMO_MAID_WORK_DIR: env.KARMO_MAID_WORK_DIR?.trim() || ioRoot,
    KARMO_MAID_MEMORY_FILE: env.KARMO_MAID_MEMORY_FILE?.trim() || join(homedir(), '.karmo-maid', 'page.jsonl'),
    KARMO_MAID_DESKTOP: env.KARMO_MAID_DESKTOP ?? '0',
    KARMO_MAID_NUDGE: env.KARMO_MAID_NUDGE ?? '0',
    KARMO_MAID_SCREEN_MS: env.KARMO_MAID_SCREEN_MS ?? '0',
    KARMO_MAID_OPEN: env.KARMO_MAID_OPEN ?? '1',
  };
}

const argv = process.argv.slice(2);
if (argv.includes('--print-env')) {
  const e = launchEnv(argv);
  process.stdout.write(JSON.stringify({
    KARMO_MAID_SURFACE: e.KARMO_MAID_SURFACE,
    KARMO_MAID_BRAIN: e.KARMO_MAID_BRAIN,
    KARMO_MAID_TOOLS: e.KARMO_MAID_TOOLS,
    KARMO_MAID_MEMORY_FILE: e.KARMO_MAID_MEMORY_FILE,
    KARMO_MAID_WORK_DIR: e.KARMO_MAID_WORK_DIR,
  }) + '\n');
  process.exit(0);
}

const child = spawn(process.execPath, [join(here, 'face.mjs')], {
  cwd: join(here, '..'),
  env: launchEnv(argv),
  stdio: 'inherit',
  windowsHide: true,
});
child.on('exit', (code) => process.exit(code ?? 1));
