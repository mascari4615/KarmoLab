import { repository, safe, sourceRepository, tagPrefix } from '../official/release-data.mjs';

const NOTES = /<!--\s*wm:public-notes:start\s*-->[\s\S]*?<!--\s*wm:public-notes:end\s*-->/i;
const MANIFEST = /windows\.manifest\.json$/i;
const PLAYER = /\.(?:zip|apk)$/i;
const VERSION = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export const publicTag = tag => tagPrefix + tag;
export const isManifest = asset => MANIFEST.test(asset.name);
export const publicAssets = release => (release.assets || []).filter(asset => asset.state === 'uploaded' && (PLAYER.test(asset.name) || isManifest(asset)));

/** 공개할 판 고르기. 빌드가 아직 안 붙은 판은 세지 않음 */
export function selectReleases(releases, wanted) {
  const ready = releases.filter(release => !release.draft && VERSION.test(release.tag_name) && publicAssets(release).some(asset => PLAYER.test(asset.name)))
    .sort((a, b) => b.published_at.localeCompare(a.published_at));
  if (wanted === 'all') return ready;
  const found = wanted === 'latest' ? ready.slice(0, 1) : ready.filter(release => release.tag_name === wanted);
  if (!found.length) throw new Error(`No downloadable WM release for ${wanted}`);
  return found;
}

/** 공개 본문. 표시된 공개 노트, 원래 날짜와 종류, 커밋 번호만. 나머지 본문은 비공개 커밋 목록이라 버림 */
export function publicBody(release, commit) {
  if (!/^[a-f0-9]{40}$/i.test(commit)) throw new Error('Cannot resolve WM release commit');
  const notes = String(release.body || '').match(NOTES)?.[0];
  return [notes, `<!-- wm:source-commit: ${commit.toLowerCase()} -->`, `<!-- wm:published-at: ${release.published_at} -->`,
    `<!-- wm:prerelease: ${release.prerelease === true} -->`].filter(Boolean).join('\n\n') + '\n';
}

export const publicTitle = release => `WM ${release.name || release.tag_name}`;

/** 공개 저장소에 올라가는 글자 전부. 금칙어나 개인 경로가 있으면 올리지 않음 */
export function guardPublic(release, body, forbiddenTerms) {
  const text = [publicTitle(release), body, ...publicAssets(release).map(asset => asset.name)].join('\n');
  if (!safe(text, forbiddenTerms)) throw new Error(`${release.tag_name}: public text failed the content guard`);
}

/** manifest 는 사이트가 쓰는 칸만. 새 칸이 생겨도 저절로 공개되지 않음 */
export function publicManifest(manifest) {
  if (!manifest?.asset?.name) throw new Error('Invalid WM manifest');
  const pick = (value, keys) => Object.fromEntries(keys.filter(key => value?.[key] !== undefined).map(key => [key, value[key]]));
  return { ...pick(manifest, ['schemaVersion', 'version', 'tag', 'status', 'channel', 'development', 'platform', 'unityVersion', 'builtAtUtc']),
    source: { ...pick(manifest.source, ['commit', 'ref', 'baseRef']), repository: sourceRepository },
    diagnostics: pick(manifest.diagnostics, ['scriptDebugging', 'profilerAutoconnect', 'deviceLogTokenIncluded', 'debugSymbolsIncluded']),
    verification: pick(manifest.verification, ['buildResult', 'buildOptions', 'zipEntryCount']),
    asset: { ...pick(manifest.asset, ['name', 'bytes', 'sha256']), url: `https://github.com/${repository}/releases/download/${publicTag(manifest.tag)}/${manifest.asset.name}` } };
}
