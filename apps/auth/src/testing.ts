// 시험 전용 도우미
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';

/** 임시 폴더. DB 를 닫은 뒤 지워지도록 정리는 프로세스 끝에 (Windows 는 열린 파일을 못 지움) */
const made: string[] = [];
process.on('exit', () => {
  for (const dir of made) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // 닫지 않은 DB 가 남은 폴더는 OS 임시 정리에 맡김
    }
  }
});

export function tempDir(_t?: TestContext): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'karmo-auth-'));
  made.push(dir);
  return dir;
}
