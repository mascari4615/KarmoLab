import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeReleases, selectDownload } from '../official/release-data.mjs';
import { checkedManifest, guardPublic, publicAssets, publicBody, publicManifest, publicTag, selectReleases } from './plan.mjs';

const commit = 'b'.repeat(40), sha = 'a'.repeat(64);
const release = (tag, date, extra = {}) => ({ id: 1, tag_name: tag, name: tag, draft: false, prerelease: false, published_at: date,
  body: 'feat: 비공개 커밋 제목', assets: [{ id: 1, name: `WitchMendokusai-${tag}-windows.zip`, size: 42, state: 'uploaded' }], ...extra });

test('latest skips drafts and versions whose build is not attached; exact tag must be downloadable', () => {
  const list = [release('v1.0.0', '2026-01-01'), release('v1.1.0', '2026-02-01'), release('v1.2.0', '2026-03-01', { assets: [] }), release('v1.3.0', '2026-04-01', { draft: true })];
  assert.deepEqual(selectReleases(list, 'latest').map(r => r.tag_name), ['v1.1.0']);
  assert.deepEqual(selectReleases(list, 'all').map(r => r.tag_name), ['v1.1.0', 'v1.0.0']);
  assert.throws(() => selectReleases(list, 'v1.2.0'));
  assert.throws(() => selectReleases(list, 'v1.0.0; rm'));
});

test('only player files leave the private repository, and the body drops everything but marked notes', () => {
  const source = release('v1.0.0', '2026-01-01', { body: 'feat: 비공개 커밋 제목\n<!-- wm:public-notes:start -->\n공개 글\n<!-- wm:public-notes:end -->\nSource: x' });
  source.assets.push({ name: 'symbols.pdb', state: 'uploaded' }, { name: 'unity.log', state: 'uploaded' }, { name: 'WitchMendokusai-v1.0.0-symbols.zip', state: 'uploaded' }, { name: 'Idle.apk', state: 'uploaded' });
  assert.deepEqual(publicAssets(source).map(a => a.name), ['WitchMendokusai-v1.0.0-windows.zip']);
  const body = publicBody(source, commit);
  assert.ok(body.includes('공개 글') && body.includes(commit));
  assert.ok(!body.includes('비공개') && !body.includes('Source:'));
  assert.ok(!publicBody(release('v1.0.0', '2026-01-01'), commit).includes('비공개'));
  assert.throws(() => publicBody(source, 'main'));
  assert.throws(() => guardPublic(source, body, ['공개 글']), /content guard/);
  guardPublic(source, body, ['없는 말']);
});

test('a mirrored development release is accepted by the official site with its original version and date', () => {
  const tag = 'v0.0.10-dev.1', name = `WitchMendokusai-${tag}-windows.zip`, original = '2026-01-01T00:00:00Z';
  const manifest = publicManifest({ schemaVersion: 1, version: tag.slice(1), tag, status: 'ready', channel: 'development', development: true, platform: 'windows-x64',
    source: { repository: 'https://github.com/mascari4615/Witch-Mendokusai', commit }, ci: { runUrl: 'https://github.com/private/run' },
    asset: { name, url: 'https://github.com/mascari4615/Witch-Mendokusai/old', bytes: 42, sha256: sha },
    diagnostics: { scriptDebugging: false, profilerAutoconnect: false, deviceLogTokenIncluded: false, debugSymbolsIncluded: false },
    verification: { buildResult: 'Succeeded', buildOptions: 1, zipEntryCount: 2 } });
  assert.equal(manifest.ci, undefined);
  assert.equal(publicManifest({ ...manifest, buildMachine: 'x' }).buildMachine, undefined);
  const mirrored = { ...release(tag, '2027-01-02T00:00:00Z', { prerelease: true }), tag_name: publicTag(tag), name: `WM ${tag}`, body: publicBody(release(tag, original, { prerelease: true }), commit),
    html_url: `https://github.com/mascari4615/KarmoLab/releases/tag/${publicTag(tag)}`,
    assets: [{ id: 1, name, size: 42, state: 'uploaded', digest: `sha256:${sha}`, browser_download_url: manifest.asset.url }] };
  const picked = selectDownload(normalizeReleases([mirrored], { fetchedAt: '2027-01-02T00:00:00Z', manifests: { 1: manifest } }));
  assert.equal(picked.tag, tag);
  assert.equal(picked.commit, commit);
  assert.equal(picked.release.publishedAt, original);
  assert.match(picked.asset.url, /KarmoLab\/releases\/download\/wm-v0\.0\.10-dev\.1\//);
});

test('a stable version stays downloadable although its public copy is a GitHub prerelease', () => {
  const tag = 'v1.0.0', source = release(tag, '2026-01-01T00:00:00Z'), name = source.assets[0].name;
  const copy = { ...source, prerelease: true, tag_name: publicTag(tag), body: publicBody(source, commit), html_url: `https://github.com/mascari4615/KarmoLab/releases/tag/${publicTag(tag)}`,
    assets: [{ id: 1, name, size: 42, state: 'uploaded', digest: `sha256:${sha}`, browser_download_url: `https://github.com/mascari4615/KarmoLab/releases/download/${publicTag(tag)}/${name}` }] };
  const picked = selectDownload(normalizeReleases([copy], { fetchedAt: '2027-01-02T00:00:00Z' }));
  assert.equal(picked.tag, tag);
  assert.equal(picked.release.prerelease, false);
});

test('a development build leaves only with a manifest that proves it safe', () => {
  const tag = 'v0.0.10-dev.1', name = `WitchMendokusai-${tag}-windows.zip`;
  const source = release(tag, '2026-01-01T00:00:00Z', { prerelease: true, assets: [{ id: 1, name, size: 42, state: 'uploaded', digest: `sha256:${sha}` }] });
  const manifest = { schemaVersion: 1, version: tag.slice(1), tag, status: 'ready', channel: 'development', development: true, platform: 'windows-x64',
    source: { commit, ref: 'refs/heads/private-work', baseRef: 'private-base' }, asset: { name, bytes: 42, sha256: sha },
    diagnostics: { scriptDebugging: false, profilerAutoconnect: false, deviceLogTokenIncluded: false, debugSymbolsIncluded: false },
    verification: { buildResult: 'Succeeded', buildOptions: 1, zipEntryCount: 2 } };
  const check = (change = {}, terms = []) => checkedManifest(source, { ...manifest, ...change }, commit, terms);
  assert.ok(!JSON.stringify(check()).includes('private'));
  assert.throws(() => checkedManifest(source, null, commit, []), /no manifest/);
  assert.throws(() => check({ status: 'building' }), /not ready/);
  for (const key of Object.keys(manifest.diagnostics)) assert.throws(() => check({ diagnostics: { ...manifest.diagnostics, [key]: true } }));
  assert.throws(() => check({ asset: { ...manifest.asset, sha256: 'c'.repeat(64) } }), /digest/);
  assert.throws(() => check({ source: { commit: 'd'.repeat(40) } }), /commit/);
  assert.throws(() => check({ unityVersion: 'secret-name' }, ['secret-name']), /content guard/);
  assert.equal(checkedManifest(release('v1.0.0', '2026-01-01'), null, commit, []), null);
});

test('a development build cannot pass as stable, and its unattested apk stays private', () => {
  const tag = 'v1.0.0-dev.1', zip = `WitchMendokusai-${tag}-windows.zip`;
  const assets = name => [zip, name].map((item, id) => ({ id, name: item, size: 1, state: 'uploaded' }));
  assert.throws(() => checkedManifest(release(tag, '2026-01-01'), null, commit, []), /disagree/);
  assert.throws(() => checkedManifest(release('v1.0.0', '2026-01-01', { prerelease: true }), null, commit, []), /disagree/);
  assert.deepEqual(publicAssets(release(tag, '2026-01-01', { prerelease: true, assets: assets(`WitchMendokusai-${tag}-android.apk`) })).map(a => a.name), [zip]);
  assert.equal(publicAssets(release('v1.0.0', '2026-01-01', { assets: [{ name: 'WitchMendokusai-v1.0.0-android.apk', state: 'uploaded' }] })).length, 1);
});
