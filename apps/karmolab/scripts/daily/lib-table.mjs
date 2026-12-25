/**
 * 표를 저장하는 한 곳 (TASK-KAR-202)
 *
 * 정답 순서 (`order`) 도 여기서 이어 적음. 순서를 항목 수로 섞던 때는 하나만 늘어도 통째로 새로 섞여
 * 며칠 전 정답이 다시 나왔다 (2026-12-24, 수가 바뀐 9건의 앞뒤 30일에 42번)
 *
 * 받는 시각은 안 가림. 그날 정답은 배포가 앞 표로 지킴 (`hold-today.mjs`)
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const DAY_MS = 86400_000;
export const kstDayKey = (ms) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

/**
 * 새 항목은 이만큼 뒤 자리부터
 * - 이름이 바뀌었거나 빠졌다 돌아온 항목도 여기서는 새 항목. 며칠 전에 나온 것일 수 있음
 * - 받은 표가 늦게 나가도 그 사이 자리가 앞 표와 같아 어제 정답이 다시 안 나옴. 실제로 늦은 것은 최대 38시간
 */
const SETTLE_DAYS = 30;

const hash = (text) => createHash('sha1').update(text).digest().readUInt32BE();

/** `before` 의 순서를 오늘 정답부터 이어받은 `next`. 빠진 항목은 빼고 새 항목은 사이에 끼움 */
export function withOrder(next, before, now) {
  const names = next.items.map((i) => i.name);
  const today = kstDayKey(now);
  const old = before?.order;
  const line = (mode) => {
    /* 새 주제. 이어받을 순서 없음 */
    if (!old) return [...names].sort((a, b) => hash(`${mode}:${a}`) - hash(`${mode}:${b}`));
    /* 엔진과 같은 셈 (`answerOf`). 표에 없는 이름은 건너뜀 */
    const had = new Set(before.items.map((i) => i.name));
    const was = old[mode].filter((n) => had.has(n));
    const days = (Date.parse(today) - Date.parse(old.from)) / DAY_MS;
    const at = ((days % was.length) + was.length) % was.length;
    const kept = [...was.slice(at), ...was.slice(0, at)].filter((n) => names.includes(n));
    for (const name of names.filter((n) => !was.includes(n))) {
      const first = Math.min(SETTLE_DAYS, kept.length);
      kept.splice(first + (hash(`${mode}:${name}`) % (kept.length - first + 1)), 0, name);
    }
    return kept;
  };
  const same = old && [old.attr, old.silhouette].every((l) => l.length === names.length && names.every((n) => l.includes(n)));
  return { ...next, order: same ? old : { from: today, attr: line('attr'), silhouette: line('silhouette') } };
}

export function saveTable(outPath, fetched) {
  const before = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : null;
  const topic = withOrder(fetched, before, Date.now());
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(topic)}\n`);

  const label = `${topic.title} ${topic.items.length}개`;
  if (!before) {
    console.log(`${label} → 새 표`);
    return;
  }

  const was = before.items.length;
  if (was === topic.items.length) {
    console.log(`${label} (항목 수 그대로)`);
    return;
  }

  console.log(`${label}. 항목이 ${was} → ${topic.items.length} 로 바뀌었다. 새 항목은 배포 다음 날부터 고를 수 있고, 정답으로는 ${SETTLE_DAYS}일 뒤부터 나온다.`);

  // 항목이 바뀌었으면 새로 들어온 것의 그림이 살아 있는지 봐야 한다. 깨진 그림 하나면
  // 그게 정답인 날 실루엣 판이 통째로 안 풀린다. 도구가 있어도 안 부르면 없는 것과 같다.
  console.log('   → 다음: npm run check:images (새 항목 그림), npm run gen:og (카드에 개수가 적힌다)');
}
