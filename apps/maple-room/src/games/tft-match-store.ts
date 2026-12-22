/**
 * 받은 판의 상세를 디스크에 남김. 끝난 판은 바뀌지 않으므로 다시 받지 않는다 (재시작, 배포 뒤에도).
 * 판 하나가 파일 하나: <data>/tft-matches/<판 번호>.json. Riot 응답을 그대로 담음.
 * 참가자 식별값 (puuid) 은 받은 키의 것이라 키를 바꾸면 어댑터가 새로 받아 덮어씀
 */
import fs from 'node:fs';
import path from 'node:path';
import type { TftMatchDto } from './tft/types.ts';

export interface MatchStore {
  read(id: string): TftMatchDto | undefined;
  write(id: string, match: unknown): void;
}

/** 파일 이름이 되는 값이라 판 번호 모양만 받음 */
const ID = /^[A-Za-z0-9_-]{3,64}$/;

export function createMatchStore(dir: string): MatchStore {
  let warned = false;
  return {
    read(id) {
      if (!ID.test(id)) return undefined;
      try {
        const match = JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8'));
        return Array.isArray(match?.info?.participants) ? match : undefined;
      } catch {
        return undefined;
      }
    },
    write(id, match) {
      if (!ID.test(id)) return;
      const file = path.join(dir, `${id}.json`);
      try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(`${file}.tmp`, JSON.stringify(match));
        fs.renameSync(`${file}.tmp`, file);
      } catch (error) {
        // 남기지 못해도 기록은 받아야 함. 한 번만 알림
        if (!warned) console.error('[maple-room] TFT: 판 상세를 저장하지 못함', (error as NodeJS.ErrnoException).code);
        warned = true;
      }
    },
  };
}
