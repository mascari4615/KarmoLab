import { readFile, writeFile, rename, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { repository, normalizeReleases, selectDownload } from './release-data.mjs';

export async function fetchCatalogue({ fetchImpl = fetch, forbiddenTerms = [], token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN } = {}) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'WM-official-release-sync' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const get = async url => {
    const response = await fetchImpl(url, { headers: url.startsWith('https://api.github.com/') ? headers : {}, signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Release source HTTP ${response.status}`);
    return response.json();
  };
  const releases = [];
  for (let page = 1; ; page++) {
    const batch = await get(`https://api.github.com/repos/${repository}/releases?per_page=100&page=${page}`);
    if (!Array.isArray(batch)) throw new Error('Invalid GitHub release response');
    releases.push(...batch);
    if (batch.length < 100) break;
    if (page >= 100) throw new Error('Release pagination did not terminate');
  }
  const manifests = {}, commits = {};
  for (const release of releases.filter(release => !release.draft)) {
    const commit = await get(`https://api.github.com/repos/${repository}/commits/${encodeURIComponent(release.tag_name)}`);
    if (!/^[a-f0-9]{40}$/i.test(commit.sha)) throw new Error('Cannot resolve release source commit');
    commits[release.tag_name] = commit.sha;
    const manifestAssets = release.assets?.filter(asset => /windows\.manifest\.json$/i.test(asset.name)) || [];
    if (manifestAssets.length > 1) throw new Error('Ambiguous development manifest');
    if (manifestAssets.length) manifests[release.id] = await get(manifestAssets[0].browser_download_url);
  }
  return normalizeReleases(releases, { fetchedAt: new Date().toISOString(), manifests, commits, forbiddenTerms });
}

export async function syncReleases({ output = new URL('./data/releases.generated.json', import.meta.url), ...options } = {}) {
  const catalogue = await fetchCatalogue(options);
  try {
    const previous = JSON.parse(await readFile(output, 'utf8'));
    if (previous.schemaVersion === catalogue.schemaVersion && previous.repository === catalogue.repository
      && JSON.stringify(previous.releases) === JSON.stringify(catalogue.releases)) return previous;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const temporary = new URL(output.href + '.tmp');
  await writeFile(temporary, JSON.stringify(catalogue, null, 2) + '\n');
  await rename(temporary, output);
  return catalogue;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const file = process.env.PORTAL_FORBIDDEN_LIST;
    const forbiddenTerms = file ? (await readFile(file, 'utf8')).split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#')) : [];
    if (file && !forbiddenTerms.length) throw new Error('Public-content guard list is empty');
    const catalogue = await syncReleases({ forbiddenTerms });
    const current = selectDownload(catalogue);
    if (process.argv.includes('--github-output')) {
      if (!current) throw new Error('No verified downloadable Windows release');
      const output = { tag: current.tag, commit: current.commit, isDevelopment: current.isDevelopment };
      if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, Object.entries(output).map(([key, value]) => `${key}=${value}`).join('\n') + '\n');
      console.log(JSON.stringify(output));
    } else console.log(`Synchronized ${catalogue.releases.length} public releases.`);
  } catch (error) {
    console.error(`Release synchronization failed: ${error.message}`);
    process.exitCode = 1;
  }
}
