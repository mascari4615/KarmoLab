/** 상태를 잃던 자리들의 회귀 (2026-12-24 점검). 못 읽은 파일을 빈 것으로 덮지 않는다 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameDataService } from './gamedata';
import { ServerStatsRecorder } from './server-stats';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'state-loss-'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('게임 재화', () => {
  it('깨진 파일을 빈 목록으로 덮지 않는다', () => {
    const file = path.join(dir, 'gamedata-state.json');
    fs.writeFileSync(file, '{"1":{"money":999');
    const game = new GameDataService(dir);
    game.loadUsers();
    game.saveGameData();
    expect(fs.readFileSync(file, 'utf8')).toBe('{"1":{"money":999');
  });

  it('옛 자리의 재화를 이어받아 새 자리에 적는다', () => {
    fs.writeFileSync(path.join(dir, 'gamedata.json'), '{"1":{"money":7}}');
    const game = new GameDataService(dir);
    game.loadUsers();
    game.saveGameData();
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'gamedata-state.json'), 'utf8'))['1'].money).toBe(7);
  });
});

it('서버 통계: 못 읽은 원본은 옆에 남긴다', () => {
  const file = path.join(dir, 'stats-state.json');
  const key = new ServerStatsRecorder(file).shareKey('g');
  const cut = fs.readFileSync(file, 'utf8').slice(0, -20);
  fs.writeFileSync(file, cut);
  new ServerStatsRecorder(file).shareKey('g2');
  const aside = fs.readdirSync(dir).find((f) => f.includes('.broken-'));
  expect(fs.readFileSync(path.join(dir, aside!), 'utf8')).toContain(key);
});
