/**
 * 하루 한 벌 놀이의 뭉치 파일 (`src/core/*-pool.generated.ts`). 초성 낱말과 타자 문장이 같이 씀
 *
 * 문제를 뭉치 전체로 골라서 하나만 늘어도 그날 문제가 바뀜. 그래서 배포는 `LIVE_POOLS` (지금 나가 있는
 * 뭉치 파일들의 폴더 주소) 를 받아, 뭉치가 바뀌었으면 앞 뭉치를 오늘까지 같이 실음
 * - 언제까지 쓰나는 매일 맞히기 표와 같은 셈 (`daily/hold-today.mjs`)
 * - 그날 문제를 못 지키는 때도 같음. 못 읽으면 경고만 남기고 배포는 나감, 이 단계가 없는 옛 판을 다시 올림
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { holdTable, readLive } from '../daily/hold-today.mjs';

const CORE = fileURLToPath(new URL('../../src/core/', import.meta.url));

/**
 * @param file 파일 이름
 * @param head 뭉치 앞에 적을 줄들
 * @param name 뭉치의 상수 이름
 * @param type 항목의 타입
 * @param write 항목 하나를 한 줄로
 * @param read 여러 줄에서 항목들을 도로 꺼냄
 */
export function poolFile({ file, head, name, type, write, read }) {
  const render = ({ items, held = [] }) => [
    ...head,
    `export const ${name}: readonly ${type}[] = [`,
    ...items.map((item) => `  ${write(item)},`),
    '];',
    '',
    '/** `until` (KST) 까지 쓸 앞 뭉치. 날짜순. 배포만 채움, 저장소에서는 늘 빔 */',
    `export const HELD_POOLS: readonly { until: string; pool: readonly ${type}[] }[] = [`,
    ...held.flatMap((h) => [`  { until: ${JSON.stringify(h.until)}, pool: [`, ...h.table.items.map((item) => `    ${write(item)},`), '  ] },']),
    '];',
    ''
  ].join('\n');

  /** `render` 의 반대. 나가 있는 파일을 `holdTable` 이 읽는 모양으로. `HELD_POOLS` 가 없던 옛 파일도 읽음 */
  const parse = (ts) => {
    const [now, ...rest] = ts.split(/^ {2}\{ until: "([\d-]+)", pool: \[$/m);
    const items = read(now);
    if (!items.length) throw new Error('뭉치 모양이 아님');
    const held = [];
    for (let i = 0; i < rest.length; i += 2) held.push({ until: rest[i], table: { items: read(rest[i + 1]) } });
    return { items, held };
  };

  /** 나갈 뭉치에, 지금 나가 있는 뭉치가 오늘까지 보여 줄 것을 이어 붙임 */
  const hold = async (items, folder, now = Date.now()) => {
    try {
      const live = await readLive(`${folder}/${file}`, parse);
      if (!live) throw new Error('404');
      return holdTable({ items }, live, now);
    } catch (err) {
      console.log(`::warning::${file}: 앞 뭉치를 못 붙임 (${err.message}). 오늘 뭉치가 바뀌었다면 문제가 이 배포 뒤에 바뀜 (lib/daily-pool.mjs)`);
      return { items };
    }
  };

  /** 파일을 씀. 붙인 앞 뭉치를 한 줄로 돌려줌 */
  const save = async (items) => {
    const folder = process.env.LIVE_POOLS;
    const out = folder ? await hold(items, folder) : { items };
    fs.writeFileSync(path.join(CORE, file), render(out));
    if (!folder) return '';
    return out.held ? `. ${out.held.map((h) => `${h.until} 까지 앞 뭉치 ${h.table.items.length}개`).join(', ')}` : '. 붙인 앞 뭉치 없음';
  };

  return { file, render, parse, hold, save };
}

export const wordPool = poolFile({
  file: 'word-pool.generated.ts',
  head: [
    '/* 자동 생성. `node scripts/gen-word-pool.mjs`. 손으로 고치지 마라.',
    ' * 원본은 `data/tool-aliases.json` 이다. 별칭을 고치면 여기도 따라 바뀐다. */',
    'export interface PoolWord {',
    '  word: string;',
    '  /** 이 낱말이 가리키는 도구. 힌트이자, 맞힌 뒤 눌러 볼 곳. */',
    '  tool: string;',
    '}',
    ''
  ],
  name: 'WORD_POOL',
  type: 'PoolWord',
  write: ({ word, tool }) => `{ word: ${JSON.stringify(word)}, tool: ${JSON.stringify(tool)} }`,
  read: (text) => [...text.matchAll(/^ +\{ word: (".*"), tool: (".*") \},$/gm)].map(([, word, tool]) => ({ word: JSON.parse(word), tool: JSON.parse(tool) }))
});

export const typePool = poolFile({
  file: 'type-pool.generated.ts',
  head: [
    '/* 자동 생성. `node scripts/gen-type-pool.mjs`. 손으로 고치지 마라.',
    ' * 원본은 `data/tools-seo.json` 의 도구 설명이다. 도구 설명을 고치면 여기도 따라 바뀐다. */'
  ],
  name: 'TYPE_POOL',
  type: 'string',
  write: (line) => JSON.stringify(line),
  read: (text) => [...text.matchAll(/^ +(".*"),$/gm)].map(([, line]) => JSON.parse(line))
});
