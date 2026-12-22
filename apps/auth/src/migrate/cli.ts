// npm run migrate -- forward --state <옛 장부> --data <auth 데이터 폴더> --social <새 사회 파일> [--write]
// npm run migrate -- reverse --data <auth 데이터 폴더> --social <사회 파일> --out <옛 모양 파일> [--write]
import { parseArgs } from 'node:util';
import { migrate } from './migrate.ts';
import { reverse } from './reverse.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    state: { type: 'string' },
    data: { type: 'string' },
    social: { type: 'string' },
    out: { type: 'string' },
    write: { type: 'boolean', default: false },
  },
});

function need(name: 'state' | 'data' | 'social' | 'out'): string {
  const value = values[name];
  if (!value) throw new Error(`--${name} 필요`);
  return value;
}

const mode = positionals[0];
if (mode !== 'forward' && mode !== 'reverse') throw new Error('첫 인자는 forward 또는 reverse');
const report =
  mode === 'forward'
    ? migrate({ stateFile: need('state'), dataDir: need('data'), socialFile: need('social'), write: values.write })
    : reverse({ dataDir: need('data'), socialFile: need('social'), outFile: need('out'), write: values.write });

console.log(JSON.stringify(report, null, 2));
if (!values.write) console.log('미리 보기. 실제로 쓰려면 --write');
if (report.errors.length) process.exitCode = 1;
