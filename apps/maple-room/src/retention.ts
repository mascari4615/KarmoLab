/**
 * 서버에 남는 파일의 보관 기한. 고객센터 KarmoGG 부록의 표와 같은 값 (apps/help site.json).
 * - 접속 기록: 데이터 폴더 access/access-<KST 날짜>.log. 서비스 출력 (nssm stdout.log) 은 크기로만 나뉘어 날짜로 못 지우므로 따로 씀
 * - 깨진 저장본: 읽기 실패 때 옆에 남긴 <이름>.json.corrupt-<ms> (store.ts, votes.ts, social.ts)
 * - 옛 서비스 출력: nssm 이 나눈 stdout-*.log, stderr-*.log. 접속 기록을 떼기 전 줄이 들어 있음. 쓰는 중인 stdout.log 는 안 건드림
 * - 정리된 방의 보관 파일은 store.ts pruneArchive
 */
import fs from 'node:fs';
import path from 'node:path';
import { kstDate } from './collect/nexon.ts';

export const FILE_KEEP_DAYS = 30;
const KEEP_MS = FILE_KEEP_DAYS * 86400e3;
const ACCESS_FILE = /^access-(\d{4}-\d{2}-\d{2})\.log$/;
const CORRUPT_FILE = /\.json\.corrupt-(\d{13})$/;
const ROTATED_FILE = /^(?:stdout|stderr)-.+\.log$/;

const codeOf = (error: unknown): string => (error as NodeJS.ErrnoException).code ?? 'unknown';

/** 접속 기록 한 줄 쓰기. 비동기로 덧붙이고 실패는 오류 코드만 (요청 처리를 막지 않음) */
export function accessLogTo(dir: string, now: () => number = Date.now): (line: string) => void {
  fs.mkdirSync(dir, { recursive: true });
  return (line) =>
    fs.appendFile(path.join(dir, `access-${kstDate(now())}.log`), line + '\n', (error) => {
      if (error) console.error('[maple-room] 접속 기록 쓰기 실패:', codeOf(error));
    });
}

/** dir 에서 expired 가 참인 파일만 삭제. 폴더가 없으면 0 */
function prune(dir: string, expired: (name: string) => boolean): number {
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch (error) {
    if (codeOf(error) !== 'ENOENT') console.error('[maple-room] 기한 정리, 폴더 읽기 실패:', codeOf(error));
    return 0;
  }
  let removed = 0;
  for (const name of names) {
    try {
      if (!expired(name)) continue;
      fs.rmSync(path.join(dir, name));
      removed += 1;
    } catch (error) {
      console.error('[maple-room] 기한 정리, 지우기 실패:', codeOf(error));
    }
  }
  return removed;
}

export interface RetentionDirs {
  dataDir: string;
  accessDir: string;
  /** 서비스 출력 폴더. 운영에서만 */
  serviceLogDir?: string | null;
}

/** 30일 된 파일 완전 삭제. 서버 시작 때와 한 시간마다. 지운 수를 돌려줌 */
export function pruneOldFiles({ dataDir, accessDir, serviceLogDir }: RetentionDirs, now = Date.now()): number {
  const cutDay = kstDate(now - KEEP_MS);
  const cutMs = now - KEEP_MS;
  let removed = prune(accessDir, (name) => (ACCESS_FILE.exec(name)?.[1] ?? '9999') <= cutDay);
  removed += prune(dataDir, (name) => Number(CORRUPT_FILE.exec(name)?.[1] ?? Infinity) <= cutMs);
  if (serviceLogDir) removed += prune(serviceLogDir, (name) => ROTATED_FILE.test(name) && fs.statSync(path.join(serviceLogDir, name)).mtimeMs <= cutMs);
  if (removed) console.log(`[maple-room] ${FILE_KEEP_DAYS}일 지난 기록 파일 ${removed}개 삭제`);
  return removed;
}
