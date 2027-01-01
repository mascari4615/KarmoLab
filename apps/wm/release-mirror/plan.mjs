import { repository, safe, sourceRepository, tagPrefix, validateManifest } from '../official/release-data.mjs';

const NOTES = /<!--\s*wm:public-notes:start\s*-->[\s\S]*?<!--\s*wm:public-notes:end\s*-->/i;
// 이름 규칙이 생기기 전의 세 판
const OLD_FILES = { 'v0.0.1': 'WitchMendokusai.zip', 'v0.0.2': 'WM.zip', 'v0.0.3': 'WM_v0.0.3.zip' };
const manifestName = tag => `WitchMendokusai-${tag}-windows.manifest.json`;
// 개발판은 태그로 가림 (v1.2.3-dev.1). manifest 가 보증하는 것은 windows zip 뿐이라 apk 는 정식 판만
const isDevelopment = tag => /^v\d+\.\d+\.\d+-/.test(tag);
const playerNames = tag => OLD_FILES[tag] ? [OLD_FILES[tag]]
  : [`WitchMendokusai-${tag}-windows.zip`, ...(isDevelopment(tag) ? [] : [`WitchMendokusai-${tag}-android.apk`])];
const VERSION = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export const publicTag = tag => tagPrefix + tag;
export const isManifest = (release, asset) => asset.name === manifestName(release.tag_name);
/** 그 판의 정해진 이름만. 디버그 기호 묶음처럼 다른 zip 이 붙어도 나가지 않음 */
export const publicAssets = release => (release.assets || []).filter(asset => asset.state === 'uploaded'
  && [...playerNames(release.tag_name), manifestName(release.tag_name)].includes(asset.name));
export const publicUrl = (tag, name) => `https://github.com/${repository}/releases/download/${publicTag(tag)}/${name}`;

/** 공개할 판 고르기. 빌드가 아직 안 붙은 판은 세지 않음 */
export function selectReleases(releases, wanted) {
  const ready = releases.filter(release => !release.draft && VERSION.test(release.tag_name) && publicAssets(release).some(asset => playerNames(release.tag_name).includes(asset.name)))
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
    source: { ...pick(manifest.source, ['commit']), repository: sourceRepository },
    diagnostics: pick(manifest.diagnostics, ['scriptDebugging', 'profilerAutoconnect', 'deviceLogTokenIncluded', 'debugSymbolsIncluded']),
    verification: pick(manifest.verification, ['buildResult', 'buildOptions', 'zipEntryCount']),
    asset: { ...pick(manifest.asset, ['name', 'bytes', 'sha256']), url: publicUrl(manifest.tag, manifest.asset.name) } };
}

/** 개발판은 manifest 가 안전하다고 말할 때만 공개. 디버그 설정, 기기 토큰, 디버그 기호, 다른 파일이면 멈춤. 정식 판은 manifest 가 없음 */
export function checkedManifest(release, manifest, commit, forbiddenTerms) {
  const tag = release.tag_name;
  if (!OLD_FILES[tag] && isDevelopment(tag) !== (release.prerelease === true)) throw new Error(`${tag}: tag and prerelease flag disagree`);
  if (!manifest) {
    if (isDevelopment(tag)) throw new Error(`${tag}: development build has no manifest`);
    return null;
  }
  const result = publicManifest(manifest);
  const asset = publicAssets(release).find(item => item.name === `WitchMendokusai-${tag}-windows.zip`);
  if (!asset) throw new Error(`${tag}: manifest has no matching build`);
  validateManifest(result, { ...release, tag_name: publicTag(tag) }, { ...asset, browser_download_url: publicUrl(tag, asset.name) });
  if (result.source.commit.toLowerCase() !== commit.toLowerCase()) throw new Error(`${tag}: manifest commit does not match the tag`);
  if (!safe(JSON.stringify(result), forbiddenTerms)) throw new Error(`${tag}: manifest failed the content guard`);
  return result;
}
