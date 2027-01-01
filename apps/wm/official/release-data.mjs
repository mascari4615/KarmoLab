// The game repository is private. Its finished releases are copied to public KarmoLab releases tagged wm- (../release-mirror)
export const sourceRepository = 'mascari4615/Witch-Mendokusai';
export const repository = 'mascari4615/KarmoLab';
export const tagPrefix = 'wm-';
export const repositoryUrl = `https://github.com/${repository}`;
export const releasesUrl = `${repositoryUrl}/releases?q=${tagPrefix}v&expanded=true`;
const gameTag = tag => tag.slice(tagPrefix.length);
/** Other apps publish from the same repository */
export const isGameRelease = release => typeof release?.tag_name === 'string' && /^wm-v\d/.test(release.tag_name);
const marked = (body, name, value) => String(body || '').match(new RegExp(`<!--\\s*wm:${name}:\\s*(${value})\\s*-->`, 'i'))?.[1] || null;
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
export const safe = (text, terms) => !/[A-Z]:[\\/]Users[\\/]|-----BEGIN .*PRIVATE KEY-----|\b(?:github_pat_|ghp_|sk-proj-)[A-Za-z0-9_\-]{20,}/i.test(text)
  && !terms.some(term => text.toLowerCase().includes(term.toLowerCase()));
const publicNotes = body => String(body || '').match(/<!--\s*wm:public-notes:start\s*-->([\s\S]*?)<!--\s*wm:public-notes:end\s*-->/i)?.[1].trim() || null;
const localDate = value => new Date(Date.parse(value) + 9 * 3600000).toISOString().slice(0, 10);

export function validateManifest(manifest, release, asset) {
  assert(manifest?.schemaVersion === 1 && manifest.status === 'ready', 'Development manifest is not ready');
  assert(manifest.development === true && manifest.channel === 'development' && manifest.platform === 'windows-x64', 'Invalid development channel');
  assert(manifest.tag === gameTag(release.tag_name) && manifest.version === manifest.tag.replace(/^v/, ''), 'Manifest release mismatch');
  assert(release.prerelease === true, 'Development artifact must be a prerelease');
  assert(manifest.asset?.name === asset.name && manifest.asset.url === asset.browser_download_url && manifest.asset.bytes === asset.size, 'Manifest asset mismatch');
  assert(/^[a-f0-9]{64}$/i.test(manifest.asset.sha256) && asset.digest?.toLowerCase() === `sha256:${manifest.asset.sha256.toLowerCase()}`, 'Manifest digest mismatch');
  assert(manifest.source?.repository?.toLowerCase().replace(/^https:\/\/github.com\//, '').replace(/\.git$/, '') === sourceRepository.toLowerCase(), 'Manifest source repository mismatch');
  assert(/^[a-f0-9]{40}$/i.test(manifest.source.commit), 'Manifest source commit missing');
  assert(manifest.diagnostics?.scriptDebugging === false && manifest.diagnostics.profilerAutoconnect === false && manifest.diagnostics.deviceLogTokenIncluded === false, 'Unsafe development diagnostics');
  assert(manifest.diagnostics.debugSymbolsIncluded === false, 'Development debug symbols must be excluded');
  assert(manifest.verification?.buildResult === 'Succeeded' && manifest.verification.buildOptions === 1
    && Number.isSafeInteger(manifest.verification.zipEntryCount) && manifest.verification.zipEntryCount > 0, 'Development build verification missing');
  return { schemaVersion: 1, version: manifest.version, tag: manifest.tag, status: manifest.status, channel: manifest.channel,
    platform: manifest.platform, development: true, source: { repository: sourceRepository, commit: manifest.source.commit, ref: manifest.source.ref || null, baseRef: manifest.source.baseRef || null },
    ci: { runUrl: manifest.ci?.runUrl || null }, asset: { name: asset.name, url: asset.browser_download_url, bytes: asset.size, sha256: manifest.asset.sha256.toLowerCase() } };
}

export function normalizeReleases(raw, { fetchedAt, manifests = {}, forbiddenTerms = [] } = {}) {
  assert(Array.isArray(raw) && raw.length > 0, 'GitHub release catalogue is empty');
  assert(timestamp(fetchedAt), 'Release fetch timestamp missing');
  const ids = new Set();
  const tags = new Set();
  const releases = [];
  for (const source of raw) {
    if (source.draft || !isGameRelease(source)) continue;
    const tag = gameTag(source.tag_name), commit = marked(source.body, 'source-commit', '[a-f0-9]{40}')?.toLowerCase();
    assert(commit, 'Release source commit missing');
    // when the game came out, not when it was copied
    const publishedAt = marked(source.body, 'published-at', '[0-9TZ:.-]+');
    assert(timestamp(publishedAt), 'Release original publication timestamp missing');
    // every copy is a GitHub prerelease so that releases/latest stays with KarmoLab; the real kind is in the body
    const kind = marked(source.body, 'prerelease', 'true|false');
    assert(kind, 'Release original kind missing');
    const prerelease = kind === 'true';
    assert(Number.isSafeInteger(source.id) && !ids.has(source.id), 'Invalid or duplicate release ID');
    assert(typeof source.tag_name === 'string' && source.tag_name && !tags.has(source.tag_name), 'Invalid or duplicate release tag');
    assert(timestamp(source.published_at), 'Release publication timestamp missing');
    assert(safe(source.tag_name + String(source.name || ''), forbiddenTerms), 'Release metadata failed public-content guard');
    ids.add(source.id); tags.add(source.tag_name);
    const assets = (source.assets || []).map(asset => {
      assert(asset.state === 'uploaded' && Number.isSafeInteger(asset.id) && Number.isSafeInteger(asset.size) && asset.size > 0, 'Incomplete release asset');
      assert(safe(asset.name, forbiddenTerms), 'Asset metadata failed public-content guard');
      const url = new URL(asset.browser_download_url);
      assert(url.protocol === 'https:' && url.hostname === 'github.com' && url.pathname.toLowerCase().startsWith(`/${repository.toLowerCase()}/releases/download/`), 'Unexpected release asset destination');
      return { id: asset.id, name: asset.name, url: asset.browser_download_url, bytes: asset.size,
        sha256: /^sha256:[a-f0-9]{64}$/i.test(asset.digest || '') ? asset.digest.slice(7).toLowerCase() : null,
        platform: /windows.*\.zip$/i.test(asset.name) ? 'windows' : null };
    });
    const manifestSource = manifests[source.id];
    let developmentManifest = null;
    if (manifestSource) {
      const asset = source.assets.find(asset => asset.name === manifestSource.asset?.name);
      assert(asset, 'Manifest ZIP missing from release');
      developmentManifest = validateManifest(manifestSource, { ...source, prerelease }, asset);
      assert(developmentManifest.source.commit === commit, 'Manifest source does not match resolved release tag');
      assets.find(item => item.name === developmentManifest.asset.name).platform = developmentManifest.platform;
    }
    const notes = publicNotes(source.body);
    const notesAllowed = notes !== null && safe(notes, forbiddenTerms);
    const record = { id: source.id, version: tag, tag, title: String(source.name || tag).replace(/^WM /, ''),
      publishedAt, updatedAt: source.updated_at || source.published_at, date: localDate(publishedAt),
      prerelease, url: source.html_url, commit,
      notes: notesAllowed ? notes : null, notesStatus: notes === null ? 'source-only' : notesAllowed ? 'published' : 'withheld', assets, developmentManifest };
    assert(record.url?.toLowerCase().startsWith(`${repositoryUrl.toLowerCase()}/releases/tag/`), 'Unexpected release source URL');
    assert(safe(JSON.stringify(record), forbiddenTerms), 'Release projection failed public-content guard');
    releases.push(record);
  }
  assert(releases.length > 0, 'No public releases found');
  releases.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.id - a.id);
  return { schemaVersion: 1, repository, fetchedAt, releases };
}

export function selectDownload(catalogue) {
  const candidates = catalogue.releases.flatMap(release => {
    const manifest = release.developmentManifest;
    const asset = manifest ? release.assets.find(asset => asset.name === manifest.asset.name)
      : !release.prerelease ? release.assets.find(asset => asset.platform === 'windows' && asset.sha256) : null;
    return asset ? [{ version: release.version, tag: release.tag, commit: release.commit, isDevelopment: Boolean(manifest), release, asset }] : [];
  });
  return candidates[0] || null;
}
