import { describe, it, expect, vi } from 'vitest';
import { createWmPortalRefresh, shouldRefreshWmPortal } from './wm-portal-refresh';

const release = (action = 'published') => ({ action, repository: { full_name: 'Mascari4615/Witch-Mendokusai' }, release: { id: 1, draft: false } });
const memo = (file: string, key = 'modified') => ({ repository: { full_name: 'mascari4615/memo' }, ref: 'refs/heads/main', commits: [{ added: [], modified: [], removed: [], [key]: [file] }] });

describe('signed WM portal upstream signals', () => {
  it('requires verified signature and exact release repository/actions/public state', () => {
    for (const action of ['published', 'edited', 'deleted', 'unpublished', 'prereleased', 'released']) {
      expect(shouldRefreshWmPortal('release', release(action), true)).toBe(true);
      expect(shouldRefreshWmPortal('release', release(action), false)).toBe(false);
    }
    expect(shouldRefreshWmPortal('release', { ...release(), repository: { full_name: 'other/repo' } }, true)).toBe(false);
    expect(shouldRefreshWmPortal('release', { ...release(), release: { id: 1, draft: true } }, true)).toBe(false);
    expect(shouldRefreshWmPortal('release', { ...release(), release: {} }, true)).toBe(false);
    expect(shouldRefreshWmPortal('release', release('created'), true)).toBe(false);
    expect(shouldRefreshWmPortal('ping', release(), true)).toBe(false);
  });
  it('matches only main memo public-source paths and removed paths; truncated lists request safe reconciliation', () => {
    for (const file of ['wm/design/characters/yawn.md', 'wm/design/world/places/forest.md', 'wm/design/web-policy.json', 'dotfiles/git-hooks/private-names.txt']) {
      for (const key of ['added', 'modified', 'removed']) expect(shouldRefreshWmPortal('push', memo(file, key), true)).toBe(true);
    }
    for (const file of ['wm/private.md', 'wm/design/world/picture.png', 'diary/day.md', 'wm/design/world/../private.md']) {
      expect(shouldRefreshWmPortal('push', memo(file), true)).toBe(false);
    }
    expect(shouldRefreshWmPortal('push', { ...memo('wm/design/characters/yawn.md'), ref: 'refs/heads/dev' }, true)).toBe(false);
    expect(shouldRefreshWmPortal('push', { ...memo('elsewhere.md'), size: 2 }, true)).toBe(true);
    expect(shouldRefreshWmPortal('push', { ...memo('elsewhere.md'), commits: undefined }, true)).toBe(true);
    expect(shouldRefreshWmPortal('push', { ...memo('elsewhere.md'), deleted: true, size: 2 }, true)).toBe(false);
  });
  it('uses existing credential for fixed dispatch only, forwards no upstream payload, deduplicates deliveries', async () => {
    const post = vi.fn(async () => new Response(null, { status: 204 }));
    const refresh = createWmPortalRefresh({ env: { GH_TOKEN: 'test-only-placeholder' }, fetchImpl: post });
    const signal = { event: 'release', payload: { ...release(), workflow: 'evil.yml', ref: 'dev', secret: 'untrusted' }, signatureVerified: true, deliveryId: 'delivery-1' };
    expect(await refresh(signal)).toEqual({ outcome: 'dispatched' });
    expect(await refresh(signal)).toEqual({ outcome: 'duplicate' });
    expect(post).toHaveBeenCalledTimes(1);
    const [url, init] = post.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.github.com/repos/mascari4615/KarmoLab/actions/workflows/mirror-wm-release.yml/dispatches');
    await refresh({ event: 'push', payload: memo('wm/design/characters/yawn.md'), signatureVerified: true, deliveryId: 'delivery-2' });
    expect((post.mock.calls[1] as unknown as [string])[0]).toBe('https://api.github.com/repos/mascari4615/KarmoLab/actions/workflows/deploy-wm-official.yml/dispatches');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"ref":"main"}');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer test-only-placeholder' });
    expect(JSON.stringify(init)).not.toContain('untrusted');
  });
  it('does not make a request without auth, secret verification or matching source', async () => {
    const post = vi.fn();
    const signal = { event: 'release', payload: release(), signatureVerified: true };
    expect(await createWmPortalRefresh({ env: {}, fetchImpl: post })(signal)).toEqual({ outcome: 'unconfigured' });
    const refresh = createWmPortalRefresh({ env: { MEMO_GITHUB_PAT: 'test-only-placeholder' }, fetchImpl: post });
    expect(await refresh({ ...signal, signatureVerified: false })).toEqual({ outcome: 'ignored' });
    expect(await refresh({ ...signal, event: 'ping' })).toEqual({ outcome: 'ignored' });
    expect(post).not.toHaveBeenCalled();
  });
  it('returns failures safely without poisoning retry or propagating upstream details', async () => {
    const post = vi.fn().mockResolvedValueOnce(new Response('private error body', { status: 403 })).mockRejectedValueOnce(new Error('private transport error')).mockResolvedValue(new Response(null, { status: 204 }));
    const refresh = createWmPortalRefresh({ env: { GH_TOKEN: 'test-only-placeholder' }, fetchImpl: post });
    const signal = { event: 'release', payload: release(), signatureVerified: true, deliveryId: 'retry' };
    expect(await refresh(signal)).toEqual({ outcome: 'failed', httpStatus: 403 });
    expect(await refresh(signal)).toEqual({ outcome: 'failed' });
    expect(await refresh(signal)).toEqual({ outcome: 'dispatched' });
  });
});
