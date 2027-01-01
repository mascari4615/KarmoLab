import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, stat, unlink, rmdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizeReleases, selectDownload, sourceRepository, repositoryUrl } from './release-data.mjs';
import { fetchCatalogue, syncReleases } from './sync-releases.mjs';
import { compareCatalogues, checkRelease } from './check-release.mjs';
import { buildNews, releases } from './news.mjs';

const sha = 'a'.repeat(64);
const commit = 'b'.repeat(40);
const marker = (date = '2026-11-29T23:30:00Z', prerelease = false) => `\n<!-- wm:source-commit: ${commit} -->\n<!-- wm:published-at: ${date} -->\n<!-- wm:prerelease: ${prerelease} -->`;
const fixture = (id = 1, tag = 'v1.0.0', extra = {}) => ({ id, tag_name: 'wm-' + tag, name: 'WM ' + tag + ' actual title',
  published_at: '2026-11-29T23:30:00Z', updated_at: '2026-11-30T00:00:00Z', draft: false, prerelease: true,
  html_url: repositoryUrl + '/releases/tag/wm-' + tag, body: 'Generated commit log must not be copied' + marker(extra.published_at || undefined, extra.prerelease),
  assets: [{ id: id * 10, name: tag + '-windows.zip', size: 42, digest: 'sha256:' + sha, state: 'uploaded',
    browser_download_url: repositoryUrl + '/releases/download/wm-' + tag + '/' + tag + '-windows.zip' }], ...extra });
const normalize = (raw, options = {}) => normalizeReleases(raw, { fetchedAt: '2026-11-30T01:00:00Z', ...options });
const manifest = source => ({ schemaVersion: 1, version: source.tag_name.slice(4), tag: source.tag_name.slice(3), status: 'ready',
  channel: 'development', development: true, platform: 'windows-x64', source: { repository: sourceRepository, commit },
  asset: { name: source.assets[0].name, url: source.assets[0].browser_download_url, bytes: 42, sha256: sha },
  diagnostics: { scriptDebugging: false, profilerAutoconnect: false, deviceLogTokenIncluded: false, debugSymbolsIncluded: false },
  verification: { buildResult: 'Succeeded', buildOptions: 1, zipEntryCount: 12 } });

test('release additions, edits, removed assets and future dates flow from source without an allowlist', () => {
  const initial = normalize([fixture()]);
  const future = fixture(2, 'v99.0.0', { published_at: '2030-01-01T00:00:00Z', name: 'Renamed upstream release', assets: [] });
  const changed = fixture(1, 'v1.0.0', { name: 'Edited source title', assets: [] });
  const next = normalize([changed, future]);
  assert.equal(next.releases.length, 2);
  assert.equal(next.releases[0].title, future.name);
  assert.equal(next.releases[1].title, changed.name);
  assert.equal(next.releases[1].tag, 'v1.0.0');
  assert.equal(selectDownload(next), null);
  assert.equal(compareCatalogues(initial, next).length, 2);
  assert.equal(initial.releases[0].date, '2026-11-30');
});

test('only explicitly publishable notes are projected, full block retained, unsafe block withheld', () => {
  const text = '<script>alert(1)</script>\n' + 'exact original notes\n'.repeat(300);
  const source = fixture(1, 'v1', { body: 'INTERNAL-GENERATED\n<!-- wm:public-notes:start -->\n' + text + '<!-- wm:public-notes:end -->\nINTERNAL-TAIL' + marker() });
  const result = normalize([source]);
  assert.equal(result.releases[0].notes, text.trim());
  assert.ok(!JSON.stringify(result).includes('INTERNAL-GENERATED'));
  assert.equal(normalize([source], { forbiddenTerms: ['original notes'] }).releases[0].notesStatus, 'withheld');
  assert.equal(normalize([fixture()]).releases[0].notes, null);
});

test('development download requires exact ready manifest and validated ZIP; unverified prerelease cannot replace stable', () => {
  const stable = fixture();
  const dev = fixture(2, 'v2.0.0-dev.1', { prerelease: true, published_at: '2026-11-30T01:00:00Z' });
  assert.equal(selectDownload(normalize([dev, stable])).version, 'v1.0.0');
  const verified = normalize([dev, stable], { manifests: { [dev.id]: manifest(dev) } });
  assert.equal(selectDownload(verified).version, 'v2.0.0-dev.1');
  assert.equal(selectDownload(verified).isDevelopment, true);
  assert.equal(selectDownload(verified).commit, commit);
  for (const mutate of [m => m.asset.bytes++, m => m.asset.sha256 = 'c'.repeat(64), m => m.status = 'building',
    m => m.source.commit = 'main', m => m.diagnostics.scriptDebugging = true]) {
    const invalid = manifest(dev); mutate(invalid);
    assert.throws(() => normalize([dev, stable], { manifests: { [dev.id]: invalid } }));
  }
});

test('drafts omitted, prerelease history retained, null digest honest, missing and malformed sources fail', () => {
  const old = fixture(2, 'v0.1', { prerelease: true }); old.assets[0].digest = null;
  const result = normalize([fixture(1, 'draft', { draft: true }), old]);
  assert.equal(result.releases.length, 1);
  assert.equal(result.releases[0].prerelease, true);
  assert.equal(result.releases[0].assets[0].sha256, null);
  assert.equal(selectDownload(result), null);
  for (const raw of [[], [fixture(1), fixture(1)], [fixture(1, 'v1', { published_at: null })]]) assert.throws(() => normalize(raw));
  const foreign = fixture(); foreign.assets[0].browser_download_url = 'https://example.com/file.zip';
  assert.throws(() => normalize([foreign]));
});

test('other KarmoLab app releases in the same repository are ignored', () => {
  const app = { ...fixture(7), tag_name: 'launcher-v0.1.44', assets: [{ name: 'setup.exe' }] };
  assert.deepEqual(normalize([app, fixture()]).releases.map(release => release.tag), ['v1.0.0']);
  assert.throws(() => normalize([app]), /No public releases/);
});

test('failed fetch, malformed pagination and missing commit fail instead of publishing fallback records', async () => {
  await assert.rejects(fetchCatalogue({ fetchImpl: async () => ({ ok: false, status: 503 }) }));
  await assert.rejects(fetchCatalogue({ fetchImpl: async () => ({ ok: true, json: async () => ({ error: true }) }) }));
  await assert.rejects(fetchCatalogue({ fetchImpl: async () => ({ ok: true, json: async () => [fixture(1, 'v1.0.0', { body: '' })] }) }), /source commit/);
});

test('real generated catalogue renders every historical release with its files and its original', () => {
  const pages = buildNews();
  for (const release of releases) {
    const page = pages.find(page => page.path === 'updates/' + release.tag + '/');
    assert.ok(page, release.tag + ' is missing from the history');
    assert.ok(page.title.includes(release.tag) && page.under.includes(release.tag), 'The version is not named');
    assert.ok(page.under.includes(release.date));
    assert.ok(page.panel.includes(release.url), 'The original release is not linked');
    for (const asset of release.assets.filter(asset => asset.name.endsWith('.zip'))) assert.ok(page.panel.includes(asset.name), asset.name);
    assert.ok(!page.panel.includes('Generated commit log must not be copied'));
  }
});

test('failed synchronization preserves existing snapshot; identical projection preserves timestamp and file', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'portal-release-test-'));
  const output = pathToFileURL(path.join(directory, 'releases.json'));
  const recorded = normalize([fixture()]);
  await writeFile(output, JSON.stringify(recorded));
  const before = await readFile(output, 'utf8');
  const previousStat = await stat(output);
  try {
    await assert.rejects(syncReleases({ output, fetchImpl: async () => ({ ok: false, status: 503 }) }));
    assert.equal(await readFile(output, 'utf8'), before);
    const same = await syncReleases({ output, fetchImpl: async () => ({ ok: true, json: async () => [fixture()] }) });
    assert.equal(same.fetchedAt, recorded.fetchedAt);
    assert.equal(await readFile(output, 'utf8'), before);
    assert.equal((await stat(output)).mtimeMs, previousStat.mtimeMs);
  } finally {
    await unlink(output);
    await rmdir(directory);
  }
});
