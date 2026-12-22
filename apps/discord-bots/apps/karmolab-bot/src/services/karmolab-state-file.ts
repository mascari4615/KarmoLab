/** `data/` 의 JSON 상태 파일 하나. 읽기 실패와 없음을 가르고, 옆에 다 쓴 뒤 갈아끼운다. */
import fs from 'fs';
import path from 'path';

/** 없으면 null. 있는데 못 읽으면 던짐 (빈 것으로 알고 덮어쓰지 않게) */
export function readStateFile<T>(file: string): T | null {
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf-8').replace(/^\uFEFF/, '')) as T;
}

export function writeStateFile(file: string, state: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmp, file);
}
