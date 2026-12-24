import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ai = vi.hoisted(() => ({ prompts: [] as string[], during: () => {}, reply: '요약본' }));
vi.mock('@karmo/ai/node', () => ({
  generateAssistantText: async (_env: unknown, prompt: string) => {
    ai.prompts.push(prompt);
    await new Promise((r) => setImmediate(r));
    ai.during();
    return { text: ai.reply };
  },
}));
import { isoWeekKey, MemoryService } from './memory-service';

let dir: string, memory: MemoryService;
const put = (name: string, body: string): void => fs.writeFileSync(path.join(dir, 'characters', 'y', 'memory', name), body);
const read = (name: string): string => fs.readFileSync(path.join(dir, 'characters', 'y', 'memory', name), 'utf8');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  // 2026-12-24 목요일 낮 (KST)
  vi.setSystemTime(new Date('2026-12-24T03:00:00Z'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
  ai.prompts = [];
  ai.during = () => {};
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-'));
  memory = new MemoryService(dir, 'y');
  memory.initialize();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

it('ISO 주. 연초의 며칠은 지난해 마지막 주다', () => {
  expect(isoWeekKey(new Date('2027-01-01T03:00:00Z'))).toBe('2026-W53');
  expect(isoWeekKey(new Date('2027-01-04T03:00:00Z'))).toBe('2027-W01');
  expect(isoWeekKey(new Date('2025-12-29T03:00:00Z'))).toBe('2026-W01');
});

it('요약을 기다리는 동안 덧붙은 기억이 살아남는다', async () => {
  put('user.md', `# u\n${'가'.repeat(4100)}`);
  ai.during = () => memory.appendHotMemory('고양이 이름은 나비');
  await memory.checkAndGenerateSummaries();
  expect(read('user.md')).toContain('요약본');
  expect(read('user.md')).toContain('고양이 이름은 나비');
});

it('겹쳐 불러도 한 번만 만든다', async () => {
  put('logs/2026-12-23.md', 'log');
  await Promise.all([memory.checkAndGenerateSummaries(), memory.checkAndGenerateSummaries()]);
  expect(ai.prompts.filter((p) => p.includes('2026-12-23의 대화 기록'))).toHaveLength(1);
  expect(read('self.md').match(/- \[2026-12-23\]/g)).toHaveLength(1);
});

describe('묶는 범위', () => {
  it('주간은 지난주 월요일부터 일요일까지', async () => {
    for (const day of ['13', '14', '20', '21']) put(`daily/2026-12-${day}.md`, `그날${day}`);
    await memory.checkAndGenerateSummaries();
    const weekly = ai.prompts.find((p) => p.includes('2026-W51 한 주간'))!;
    expect(weekly).toMatch(/그날14[\s\S]*그날20/);
    expect(weekly).not.toMatch(/그날13|그날21/);
  });

  it('월간은 그 달의 주만', async () => {
    for (const week of ['44', '45', '48', '49']) put(`weekly/2026-W${week}.md`, `주${week}`);
    await memory.checkAndGenerateSummaries();
    const monthly = ai.prompts.find((p) => p.includes('2026-11 한 달간'))!;
    expect(monthly).toMatch(/주45[\s\S]*주48/);
    expect(monthly).not.toMatch(/주44|주49/);
  });
});
