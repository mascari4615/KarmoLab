/**
 * 2026-12-20 이름 통일 (companion -> karmo-maid) 의 일회성 옮기기
 *
 * 기억 폴더 `~/.companion` -> `~/.karmo-maid`. 새 폴더가 없고 옛 폴더만 있을 때 통째로 이동
 * 둘 다 있으면 그대로 (새 쪽이 정본)
 *
 * 삭제 시점: MOIS, MOIS2, MOIS3 에 `~/.companion` 이 하나도 없을 때 (이 파일과 부르는 곳)
 */
import { existsSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const LEGACY_HOME = '.companion';
export const HOME_DIR = '.karmo-maid';

/** 옮겼으면 true. 옮길 것이 없거나 새 폴더가 이미 있으면 false. */
export function moveLegacyHome(base: string = homedir()): boolean {
  const from = join(base, LEGACY_HOME);
  const to = join(base, HOME_DIR);
  if (existsSync(to) || !existsSync(from)) return false;
  renameSync(from, to);
  return true;
}
