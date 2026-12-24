// 시험 실행기: fast (기본) / slow / all
// - *.slow.test.ts = 시뮬레이션 같은 무거운 시험, 평소 npm test 제외
// - fast 예산 초과 = 실패 처리, 느린 시험 재유입 방지
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const mode = process.argv[2] ?? 'fast';
// 예산 30초: 측정값 14초 (한가한 PC) ~ 22초 (게임이 도는 PC), 무거운 시뮬레이션 (65초대) 이 다시 들어오면 잡히는 값
const FAST_BUDGET_MS = Number(process.env.FAST_TEST_BUDGET_MS ?? 30000);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const all = walk('src').filter((p) => p.endsWith('.test.ts'));
const isSlow = (p) => p.endsWith('.slow.test.ts');
const files = mode === 'slow' ? all.filter(isSlow) : mode === 'all' ? all : all.filter((p) => !isSlow(p));

const started = Date.now();
// 개발 PC 의 실제 키를 물려받으면 가짜 저장소가 진짜 게임사 서버에 묻고 시험 결과도 달라짐
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(RIOT|NEXON|STEAM)_/i.test(k)));
const run = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit', env });
const elapsed = Date.now() - started;
console.log(`[tests] mode=${mode} files=${files.length} elapsed=${(elapsed / 1000).toFixed(1)}s`);

if (run.status !== 0) process.exit(run.status ?? 1);
if (mode === 'fast' && elapsed > FAST_BUDGET_MS) {
  console.error(`[tests] fast 시험이 ${FAST_BUDGET_MS / 1000}초 예산을 넘음: 무거운 시험은 *.slow.test.ts 로 이름을 바꿔 npm run test:slow 로 뺀다`);
  process.exit(2);
}
