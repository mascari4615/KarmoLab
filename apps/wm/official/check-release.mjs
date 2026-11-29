import { pathToFileURL } from 'node:url';
import { releases } from './news.mjs';

const repository = 'mascari4615/Witch-Mendokusai';

export function compareRelease(record, live) {
  const differences = [];
  const expect = (field, actual, expected) => {
    if (actual !== expected) differences.push(`${field}: site=${expected}, GitHub=${actual}`);
  };
  expect('tag', live.tag_name, record.version);
  expect('published_at', live.published_at, record.publishedAt);
  expect('draft', live.draft, false);
  expect('prerelease', live.prerelease, false);
  const name = `WitchMendokusai-${record.version}-windows.zip`;
  const asset = live.assets?.find((item) => item.name === name);
  if (!asset) differences.push(`Windows asset missing: ${name}`);
  else {
    expect('asset.state', asset.state, 'uploaded');
    expect('asset.size', asset.size, record.size);
    expect('asset.digest', asset.digest?.toLowerCase(), `sha256:${record.sha256}`);
    expect('asset.url', asset.browser_download_url, `https://github.com/${repository}/releases/download/${record.version}/${name}`);
  }
  return differences;
}

export async function checkRelease() {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'WM-official-release-check' };
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, { headers, signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`GitHub API HTTP ${response.status}`);
    const live = await response.json();
    const differences = compareRelease(releases[0], live);
    if (differences.length) {
      console.error('STALE: on-site download record differs from the latest public GitHub release.');
      for (const difference of differences) console.error(`- ${difference}`);
      console.error('Review the public release and update news.mjs before publishing. This check changes no files.');
      return 1;
    }
    console.log(`PASS: ${live.tag_name}, uploaded Windows ZIP, publication date, URL, ${releases[0].size} bytes and SHA-256 match GitHub.`);
    return 0;
  } catch (error) {
    console.error(`CANNOT-RUN: ${error.message}. No release verification completed; retry with network access. GH_TOKEN is optional for API rate limits.`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await checkRelease();
}
