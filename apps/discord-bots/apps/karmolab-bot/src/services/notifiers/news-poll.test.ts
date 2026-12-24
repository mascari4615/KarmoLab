import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, expect, it, vi } from 'vitest';

const root = vi.hoisted(() => ({ dir: '' }));
vi.mock('../../paths', async (orig) => {
  root.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'news-poll-'));
  return { ...(await orig<object>()), PKG_ROOT: root.dir };
});
const later = <T>(ms: number, value: T): Promise<T> => new Promise((r) => setTimeout(() => r(value), ms));
vi.mock('../sources/hacker-news', () => ({ fetchHnTopStories: () => later(5, [{ id: 1 }]), buildHnEmbed: () => 'hn' }));
vi.mock('../sources/geeknews', () => ({ fetchGnTopStories: () => later(8, [{ id: 'a' }]), buildGnEmbed: () => 'gn' }));
import { startNewsNotifier, stopNewsNotifier } from './news';

afterAll(() => fs.rmSync(root.dir, { recursive: true, force: true }));

it('소스 셋을 같이 돌려도 서로의 보냄 기록을 지우지 않는다', async () => {
  vi.stubEnv('KARMOLAB_BOT_NEWS_CHANNEL_ID', '1');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  let posts = 0;
  const send = async (): Promise<void> => {
    await later(10, null);
    posts++;
  };
  const client = { channels: { fetch: async () => ({ isSendable: () => true, send }) } };
  const news = () => ({ getKeywords: () => ['k'], fetchFreshArticle: async () => ({ title: '기사', link: 'https://x/1', keyword: 'k' }) });
  const state = (): Record<string, string[]> => JSON.parse(fs.readFileSync(path.join(root.dir, 'data', 'news-notifier-state.json'), 'utf8'));
  startNewsNotifier(client as never, news as never, 'y');
  stopNewsNotifier();
  await vi.waitFor(() => expect(posts).toBe(3));
  await vi.waitFor(() => {
    const s = state();
    expect([s.sentKeys.length, s.sentHnKeys.length, s.sentGnKeys.length]).toEqual([1, 1, 1]);
  });
  vi.unstubAllEnvs();
});
