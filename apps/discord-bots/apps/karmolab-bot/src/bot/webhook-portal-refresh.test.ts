import { createHmac } from 'node:crypto';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ refresh: vi.fn(async () => ({ outcome: 'failed', httpStatus: 403 })), send: vi.fn(async () => ({})) }));
vi.mock('../services/wm-portal-refresh', () => ({ refreshWmPortalFromWebhook: mocks.refresh }));
vi.mock('../services/webhook-routes', () => ({ getChannelsForRepo: () => ['CHANNEL'] }));
vi.mock('../services/notification-services', () => ({ notificationServices: { deliver: (_id: string, send: () => unknown) => Promise.resolve(send()) } }));
vi.mock('../services/digest-webhook', () => ({ isDigestCommit: () => false, handleDigestCommit: vi.fn() }));
import { createGithubWebhookApp } from './webhook';

let server: Server | undefined;
afterEach(async () => {
  if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
  server = undefined; vi.unstubAllEnvs(); vi.clearAllMocks();
});
async function sendPush(signature?: string) {
  const app = createGithubWebhookApp({ on: vi.fn(), channels: { fetch: async () => ({ isSendable: () => true, send: mocks.send }) } } as never, { getMessage: () => 'GitHub' } as never);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server!.once('listening', resolve));
  const body = JSON.stringify({ repository: { full_name: 'mascari4615/memo' }, ref: 'refs/heads/main', commits: [{ id: 'abc1234', message: 'fix: public profile', url: 'https://github.com/mascari4615/memo/commit/abc1234', added: [], removed: [], modified: ['wm/design/characters/yawn.md'] }] });
  const signed = signature === 'valid' ? 'sha256=' + createHmac('sha256', 'test-only-secret').update(body).digest('hex') : signature;
  return fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/webhook/github`, { method: 'POST', headers: {
    'Content-Type': 'application/json', 'x-github-event': 'push', 'x-github-delivery': 'test-delivery', ...(signed ? { 'x-hub-signature-256': signed } : {}),
  }, body });
}
describe('actual webhook signature boundary for portal refresh', () => {
  it('passes explicit verified state while dispatch failure does not break existing notification', async () => {
    vi.stubEnv('KARMOLAB_BOT_GITHUB_WEBHOOK_SECRET', 'test-only-secret');
    expect((await sendPush('valid')).status).toBe(200);
    expect(mocks.refresh).toHaveBeenCalledWith(expect.objectContaining({ signatureVerified: true, deliveryId: 'test-delivery' }));
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
  it('rejects invalid raw-body signature before any dispatch or notification', async () => {
    vi.stubEnv('KARMOLAB_BOT_GITHUB_WEBHOOK_SECRET', 'test-only-secret');
    expect((await sendPush('sha256=invalid')).status).toBe(401);
    expect(mocks.refresh).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
  });
  it('keeps existing unsigned notification compatibility but never marks it verified', async () => {
    vi.stubEnv('KARMOLAB_BOT_GITHUB_WEBHOOK_SECRET', '');
    expect((await sendPush()).status).toBe(200);
    expect(mocks.refresh).toHaveBeenCalledWith(expect.objectContaining({ signatureVerified: false }));
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
});
