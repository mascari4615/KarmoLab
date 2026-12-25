/**
 * 초성 맞히기 낱말 뭉치. **우리 도구 이름에서** 뽑는다 (해자③ 둘째 게임)
 *
 * 타자 데일리와 같은 원칙이다: 낱말을 손으로 적지 않는다. 사전을 들이면 무거워지고,
 * 손으로 적으면 낡는다.
 *
 * 여기서는 `data/tool-aliases.json`. 도구마다 달리 부르는 이름으로 우리가 이미 골라 둔
 * 한국어 낱말이다. 도구가 늘면 별칭도 늘고(그건 게이트가 강제한다), 그래서 뭉치가 저절로 자란다.
 *
 * 답마다 **그 낱말이 가리키는 도구**가 붙는다. 힌트로 쓸 수 있고, 맞히고 나면 그 도구를
 * 눌러 볼 수도 있다. 놀이가 사이트를 가르치는 자리가 된다.
 *
 * 사용: node scripts/gen-word-pool.mjs   (build 사슬에서 자동)
 *
 * 배포에서는 `WORD_POOL_LIVE` (지금 나가 있는 뭉치 파일의 주소) 를 받아, 뭉치가 바뀌었으면 앞 뭉치를
 * 오늘까지 같이 실음. 문제를 뭉치 전체로 골라서 낱말 하나만 늘어도 그날 문제가 바뀌기 때문
 * - 앞 뭉치를 언제까지 쓰나는 매일 맞히기 표와 같은 셈 (`daily/hold-today.mjs`)
 * - 그날 문제를 못 지키는 때도 같음. 못 읽으면 경고만 남기고 배포는 나감, 이 단계가 없는 옛 판을 다시 올림
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdTable, readLive } from './daily/hold-today.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const aliases = JSON.parse(fs.readFileSync(path.join(root, 'data/tool-aliases.json'), 'utf8')).aliases;
const seo = JSON.parse(fs.readFileSync(path.join(root, 'data/tools-seo.json'), 'utf8')).tools;

const found = new Map(); // 낱말 → 도구 id (먼저 나온 것을 쓴다)
for (const [id, raw] of Object.entries(aliases)) {
  /* 없어진 도구의 기록이 남아 있다. 그 낱말을 내면 맞혀도 갈 곳이 없다. */
  if (seo[id] === undefined) continue;
  const list = Array.isArray(raw) ? raw : String(raw).split(/\s+/);
  for (const word of list) {
    if (/^[가-힣]{2,5}$/.test(word) === false) continue; // 한글 두~다섯 자만
    if (found.has(word)) continue;
    found.set(word, id);
  }
}

const pool = [...found].sort(([a], [b]) => a.localeCompare(b, 'ko'));

if (pool.length < 80) {
  console.error(`[gen-word-pool] 낱말이 ${pool.length}개뿐. 데일리로 쓰기엔 적다 (기준 80)`);
  process.exit(1);
}

const lines = (items, pad) => items.map(({ word, tool }) => `${pad}{ word: ${JSON.stringify(word)}, tool: ${JSON.stringify(tool)} },`);

export const renderPool = ({ items, held = [] }) => [
  '/* 자동 생성. `node scripts/gen-word-pool.mjs`. 손으로 고치지 마라.',
  ' * 원본은 `data/tool-aliases.json` 이다. 별칭을 고치면 여기도 따라 바뀐다. */',
  'export interface PoolWord {',
  '  word: string;',
  '  /** 이 낱말이 가리키는 도구. 힌트이자, 맞힌 뒤 눌러 볼 곳. */',
  '  tool: string;',
  '}',
  '',
  'export const WORD_POOL: readonly PoolWord[] = [',
  ...lines(items, '  '),
  '];',
  '',
  '/** `until` (KST) 까지 쓸 앞 뭉치. 날짜순. 배포만 채움, 저장소에서는 늘 빔 */',
  'export const HELD_POOLS: readonly { until: string; pool: readonly PoolWord[] }[] = [',
  ...held.flatMap((h) => [`  { until: ${JSON.stringify(h.until)}, pool: [`, ...lines(h.table.items, '    '), '  ] },']),
  '];',
  ''
].join('\n');

/** `renderPool` 의 반대. 나가 있는 파일을 `holdTable` 이 읽는 모양으로. `HELD_POOLS` 가 없던 옛 파일도 읽음 */
export function parsePool(ts) {
  const words = (text) => [...text.matchAll(/\{ word: (".*?"), tool: (".*?") \}/g)].map(([, word, tool]) => ({ word: JSON.parse(word), tool: JSON.parse(tool) }));
  const [now, ...rest] = ts.split(/\{ until: "([\d-]+)", pool: \[/);
  const items = words(now);
  if (!items.length) throw new Error('뭉치 모양이 아님');
  const held = [];
  for (let i = 0; i < rest.length; i += 2) held.push({ until: rest[i], table: { items: words(rest[i + 1]) } });
  return { items, held };
}

/** 나갈 뭉치에, 지금 나가 있는 뭉치가 오늘까지 보여 줄 것을 이어 붙임 */
export async function holdPool(items, liveUrl, now = Date.now()) {
  try {
    const live = await readLive(liveUrl, parsePool);
    if (!live) throw new Error('404');
    return holdTable({ items }, live, now);
  } catch (err) {
    console.log(`::warning::초성 낱말: 앞 뭉치를 못 붙임 (${err.message}). 오늘 뭉치가 바뀌었다면 문제가 이 배포 뒤에 바뀜 (gen-word-pool.mjs)`);
    return { items };
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const items = pool.map(([word, tool]) => ({ word, tool }));
  const liveUrl = process.env.WORD_POOL_LIVE;
  const out = liveUrl ? await holdPool(items, liveUrl) : { items };
  fs.writeFileSync(path.join(root, 'src/core/word-pool.generated.ts'), renderPool(out));
  console.log(`[gen-word-pool] 낱말 ${items.length}개 (도구 ${new Set(items.map((p) => p.tool)).size}종) → src/core/word-pool.generated.ts`);
  if (liveUrl) console.log(`[gen-word-pool] ${out.held ? out.held.map((h) => `${h.until} 까지 앞 뭉치 ${h.table.items.length}개`).join(', ') : '붙인 앞 뭉치 없음'}`);
}
