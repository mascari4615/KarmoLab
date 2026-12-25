/**
 * 표를 저장하는 한 곳 (TASK-KAR-202).
 *
 * 항목 수가 바뀌면 정답 순서가 통째로 다시 섞인다 (순열이 항목 수를 씨앗으로 쓴다).
 * 그래도 받는 시각은 안 가린다. 그날 정답은 배포가 앞 표로 지킨다 (`hold-today.mjs`).
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function saveTable(outPath, topic) {
  const before = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : null;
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

  console.log(`${label}. 항목이 ${was} → ${topic.items.length} 로 바뀌었다. 새 항목은 배포 다음 날 문제부터 들어간다.`);

  // 항목이 바뀌었으면 새로 들어온 것의 그림이 살아 있는지 봐야 한다. 깨진 그림 하나면
  // 그게 정답인 날 실루엣 판이 통째로 안 풀린다. 도구가 있어도 안 부르면 없는 것과 같다.
  console.log('   → 다음: npm run check:images (새 항목 그림), npm run gen:og (카드에 개수가 적힌다)');
}
