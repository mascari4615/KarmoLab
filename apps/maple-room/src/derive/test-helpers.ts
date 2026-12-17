import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DayPoint, MemberInput, RoomInput } from './common.ts';
import { buildRoom, isSeasonCharacter, type BuildOptions } from './exp.ts';

// 시험 전용 도우미 (*.test.ts 만 부름). 고정 자료는 apps/maple-room/fixtures/
const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures');
/** 넥슨 원본 응답 고정 자료 (fixtures/nexon/) */
export const fixture = (name: string): any => JSON.parse(fs.readFileSync(path.join(fixtures, 'nexon', name), 'utf-8'));

/** 모의 방 (60일, 6명) 깊은 복사 */
export const demoInput = (): RoomInput => JSON.parse(fs.readFileSync(path.join(fixtures, 'demo-room.json'), 'utf-8'));
export const SEASON_START = '2026-10-01';
export const seasonOpts: BuildOptions = { virtualStart: (m: MemberInput) => isSeasonCharacter(m, SEASON_START) };
export const demoRoom = (opts: BuildOptions = {}) => buildRoom(demoInput(), { ...seasonOpts, ...opts });
export const member = (input: RoomInput, name: string): MemberInput => input.members.find((m) => m.name === name)!;

/** 짧은 멤버: [날짜, 레벨, %, 전투력?] */
export function mk(name: string, rows: Array<[string, number, number | null, number?]>, extra: Partial<MemberInput> = {}): MemberInput {
  return {
    id: `id-${name}`,
    name,
    series: rows.map(([d, lv, rate, power]): DayPoint => ({ d, lv, rate, power: power ?? null, union: null })),
    ...extra,
  };
}

/** 심볼 원본 응답을 복사해 지역별로 (레벨, 성장치) 를 바꿈 */
export function bumpSymbols(raw: any, changes: Record<string, { level?: number; growth?: number }>): any {
  const copy = structuredClone(raw);
  for (const s of copy.symbol) {
    const region = String(s.symbol_name).split(':').slice(1).join(':').trim();
    const c = changes[region];
    if (!c) continue;
    if (c.level != null) s.symbol_level = c.level;
    if (c.growth != null) s.symbol_growth_count = c.growth;
  }
  return copy;
}

export function bumpHexa(raw: any, changes: Record<string, number>): any {
  const copy = structuredClone(raw);
  for (const c of copy.character_hexa_core_equipment) if (changes[c.hexa_core_name] != null) c.hexa_core_level = changes[c.hexa_core_name];
  return copy;
}
