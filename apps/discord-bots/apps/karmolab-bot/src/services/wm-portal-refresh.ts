// 게임 릴리스는 공개 복사를 먼저. 복사가 끝나면 그 워크플로가 사이트 배포를 부름
const endpoint = (event: unknown): string => `https://api.github.com/repos/mascari4615/KarmoLab/actions/workflows/${event === 'release' ? 'mirror-wm-release.yml' : 'deploy-wm-official.yml'}/dispatches`;
const releaseActions = new Set(['published', 'edited', 'deleted', 'unpublished', 'prereleased', 'released']);
type ObjectValue = Record<string, unknown>;
const object = (value: unknown): ObjectValue => value && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : {};
const publicMemoPath = (value: unknown): boolean => typeof value === 'string' && !value.includes('\\')
  && !value.split('/').some(part => part === '..' || part === '.') && (
  /^wm\/design\/(?:characters|world)\/.+\.md$/.test(value)
  || value === 'wm/design/web-policy.json' || value === 'dotfiles/git-hooks/private-names.txt'
);

export function shouldRefreshWmPortal(event: unknown, value: unknown, signatureVerified: boolean): boolean {
  if (!signatureVerified) return false;
  const payload = object(value);
  const repository = object(payload.repository).full_name;
  if (typeof repository !== 'string') return false;
  const repo = repository.toLowerCase();
  if (event === 'release' && repo === 'mascari4615/witch-mendokusai') {
    const release = object(payload.release);
    return typeof payload.action === 'string' && releaseActions.has(payload.action)
      && Number.isSafeInteger(release.id) && release.draft === false;
  }
  if (event !== 'push' || repo !== 'mascari4615/memo' || payload.ref !== 'refs/heads/main' || payload.deleted === true) return false;
  const commits = Array.isArray(payload.commits) ? payload.commits : [];
  const incomplete = !Array.isArray(payload.commits) || commits.length >= 2048
    || (typeof payload.size === 'number' && payload.size > commits.length)
    || (typeof payload.distinct_size === 'number' && payload.distinct_size > commits.length);
  if (incomplete) return true;
  for (const commit of commits) {
    const row = object(commit);
    if (!['added', 'modified', 'removed'].every(key => Array.isArray(row[key]))) return true;
    if (['added', 'modified', 'removed'].some(key => (row[key] as unknown[]).some(publicMemoPath))) return true;
  }
  return false;
}

interface Signal { event: unknown; payload: unknown; signatureVerified: boolean; deliveryId?: string }
interface Result { outcome: 'ignored' | 'duplicate' | 'unconfigured' | 'dispatched' | 'failed'; httpStatus?: number }

export function createWmPortalRefresh({ env = process.env, fetchImpl = fetch }: { env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch } = {}) {
  const deliveries = new Map<string, number>();
  return async ({ event, payload, signatureVerified, deliveryId }: Signal): Promise<Result> => {
    if (!shouldRefreshWmPortal(event, payload, signatureVerified)) return { outcome: 'ignored' };
    const token = env.GH_TOKEN?.trim() || env.MEMO_GITHUB_PAT?.trim();
    if (!token) return { outcome: 'unconfigured' };
    const now = Date.now();
    for (const [id, time] of deliveries) if (now - time > 10 * 60 * 1000) deliveries.delete(id);
    if (deliveryId && deliveries.has(deliveryId)) return { outcome: 'duplicate' };
    if (deliveryId) deliveries.set(deliveryId, now);
    while (deliveries.size > 256) deliveries.delete(deliveries.keys().next().value!);
    try {
      const response = await fetchImpl(endpoint(event), { method: 'POST', headers: {
        Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'karmolab-bot', 'Content-Type': 'application/json',
      }, body: JSON.stringify({ ref: 'main' }), signal: AbortSignal.timeout(10000) });
      if (response.status === 204) return { outcome: 'dispatched' };
      if (deliveryId) deliveries.delete(deliveryId);
      return { outcome: 'failed', httpStatus: response.status };
    } catch {
      if (deliveryId) deliveries.delete(deliveryId);
      return { outcome: 'failed' };
    }
  };
}

export const refreshWmPortalFromWebhook = createWmPortalRefresh();
