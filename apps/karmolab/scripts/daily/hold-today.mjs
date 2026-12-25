/**
 * 배포 직전, 바뀐 표에 오늘까지 쓸 앞 표를 붙임. 그날 정답은 그대로, 새 표는 다음 날 문제부터
 *
 *   node scripts/daily/hold-today.mjs <나갈 표 폴더> <지금 나가 있는 표 폴더의 주소>
 *
 * 왜 있나: 정답은 표 전체로 고른다 (`daily-engine.ts`). 항목이 하나만 늘어도 그날 정답이 바뀌는데
 * 표를 언제 받을지도, 그 표가 언제 나갈지도 정할 수 없음 (예약은 늦고, 받은 커밋은 배포를 안 부름)
 *
 * 왜 받을 때가 아니라 배포할 때인가: 받은 날에 적용 시작일을 적어 두면 그날을 넘겨 나간 표가 또 낮에
 * 바뀜. 실제로 절반이 다음 날 이후에 나갔다 (2026-12-24, 14번 중 7번). 나가는 순간은 배포만 앎
 *
 * 저장소의 표는 안 건드림. 붙은 앞 표는 나갈 폴더에만 있고, 날이 지난 뒤 첫 배포에서 빠짐
 *
 * 못 지키는 때: 지금 나가 있는 표를 끝내 못 읽음 (경고만 남기고 배포는 나감), 이 단계가 없는 옛 판을 다시 올림
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

/**
 * 이 단계부터 사이트에 나갈 때까지 날이 바뀔 수 있음. 실측 최대 53초 (2026-12-24, 배포 60번)
 * 초성 낱말 (`gen-word-pool.mjs`) 은 짓기 시작할 때 붙여서 최대 198초 (2026-12-25, 배포 200번)
 * 자정 전 이 시간 안에 나가는 새 표는 하루 더 뒤 문제부터
 */
const DEPLOY_MARGIN_MS = 10 * 60 * 1000;

const kstDayKey = (ms) => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);

/** 문제를 정하는 것만 견줌. 받은 날짜 (`fetchedAt`) 는 매주 바뀌지만 정답과 무관 */
const sameTable = (a, b) => JSON.stringify([a.fields, a.items]) === JSON.stringify([b.fields, b.items]);

/** 나갈 표 `next` 에, 지금 나가 있는 표 `live` 가 오늘까지 보여 줄 것을 이어 붙임 */
export function holdTable(next, live, now) {
  const { held: liveHeld = [], ...table } = live;
  /* 같은 날 두 번째 배포. 첫 배포가 붙인 앞 표를 이어받음 */
  const held = liveHeld.filter((h) => h.until >= kstDayKey(now));
  const until = kstDayKey(now + DEPLOY_MARGIN_MS);
  if (!sameTable(live, next) && !held.some((h) => h.until >= until)) held.push({ until, table });
  return held.length ? { ...next, held } : next;
}

const parseTable = (text) => {
  const live = JSON.parse(text);
  if (!live.fields?.length || !live.items?.length) throw new Error('표 모양이 아님');
  return live;
};

/** 지금 나가 있는 표. 없으면 (새 주제) null, 끝내 못 읽으면 던짐 */
export async function readLive(url, parse = parseTable) {
  for (let left = 3; ; left -= 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parse(await res.text());
    } catch (err) {
      if (left <= 1) throw err;
      await sleep(3000);
    }
  }
}

async function main([dir, liveUrl]) {
  if (!dir || !liveUrl) throw new Error('쓰는 법: hold-today.mjs <나갈 표 폴더> <지금 나가 있는 표 폴더의 주소>');
  /* 표 하나가 틀어져도 배포는 안 세움. 게임 하나 때문에 사이트 전체가 멈추면 안 됨. 대신 경고를 남김 */
  const warn = (why) => console.log(`::warning::${why}. 오늘 표가 바뀌었다면 정답이 이 배포 뒤에 바뀜 (hold-today.mjs)`);
  let found = 0;
  /** 표 하나. 한 일을 한 줄로 돌려줌 */
  const hold = async (file) => {
    const live = await readLive(`${liveUrl}/${file}`);
    if (!live) return '새 주제. 붙일 앞 표 없음';
    found += 1;
    const next = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    const out = holdTable(next, live, Date.now());
    if (out === next) return '바뀐 것 없음';
    writeFileSync(join(dir, file), `${JSON.stringify(out)}\n`);
    return `${out.held.map((h) => `${h.until} 까지 앞 표 ${h.table.items.length}개`).join(', ')}, 그 뒤 새 표 ${next.items.length}개`;
  };
  const files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json');
  await Promise.all(files.map((file) => hold(file).then(
    (did) => console.log(`${file}: ${did}`),
    (err) => warn(`${file}: 앞 표를 못 붙임 (${err.message})`)
  )));
  if (!found) warn(`나가 있는 표를 하나도 못 찾음. 주소가 맞는지 볼 것 (${liveUrl})`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
