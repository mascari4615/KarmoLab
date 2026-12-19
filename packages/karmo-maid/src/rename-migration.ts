/**
 * 2026-12-20 이름 통일 (companion -> karmo-maid) 의 일회성 옮기기
 *
 * 기억 폴더 `~/.companion` -> `~/.karmo-maid`
 * - 새 폴더가 없으면 통째로 이동
 * - 새 폴더가 이미 있으면 (시험이나 지킴이가 먼저 만든 경우) 항목별로 합침. 겹치는 항목은 옛 쪽이 정본,
 *   새 쪽 것은 `<이름>.before-merge` 로 남김. 다 옮긴 옛 폴더는 삭제
 * - 실패 (다른 프로세스가 쥔 파일 등) 는 시작을 막지 않음. 다음 시작 때 다시 시도
 *
 * 삭제 시점: MOIS, MOIS2, MOIS3 에 `~/.companion` 이 하나도 없을 때 (이 파일과 부르는 곳)
 */
import { existsSync, readdirSync, renameSync, rmdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const LEGACY_HOME = '.companion';
export const HOME_DIR = '.karmo-maid';

export interface HomeMove {
  /** 옮긴 항목 수 (통째로 옮겼으면 1) */
  moved: number;
  /** 새 쪽에 있던 것을 `.before-merge` 로 비켜 둔 항목 */
  kept: string[];
  /** 못 옮긴 항목과 이유 */
  failed: string[];
}

/** 옛 기억 폴더를 새 자리로. 옮길 것이 없으면 moved 0 */
export function moveLegacyHome(base: string = homedir()): HomeMove {
  const from = join(base, LEGACY_HOME);
  const to = join(base, HOME_DIR);
  const result: HomeMove = { moved: 0, kept: [], failed: [] };
  if (!existsSync(from)) return result;
  try {
    if (!existsSync(to)) {
      renameSync(from, to);
      result.moved = 1;
      return result;
    }
    for (const name of readdirSync(from)) {
      const src = join(from, name);
      const dst = join(to, name);
      try {
        if (existsSync(dst)) {
          renameSync(dst, `${dst}.before-merge`);
          result.kept.push(name);
        }
        renameSync(src, dst);
        result.moved++;
      } catch (e) {
        result.failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (readdirSync(from).length === 0) rmdirSync(from);
  } catch (e) {
    result.failed.push(e instanceof Error ? e.message : String(e));
  }
  return result;
}
