import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { fetchCatalogue } from './sync-releases.mjs';

export function compareCatalogues(recorded, live) {
  const differences = [];
  const before = new Map(recorded.releases.map(release => [release.id, release]));
  const after = new Map(live.releases.map(release => [release.id, release]));
  for (const [id, release] of after) {
    if (!before.has(id)) differences.push('Added release ID ' + id);
    else if (JSON.stringify(before.get(id)) !== JSON.stringify(release)) differences.push('Changed public projection for release ID ' + id);
  }
  for (const id of before.keys()) if (!after.has(id)) differences.push('Removed release ID ' + id);
  return differences;
}
export async function checkRelease({ fetchImpl = fetch } = {}) {
  try {
    const recorded = JSON.parse(await readFile(new URL('./data/releases.generated.json', import.meta.url), 'utf8'));
    const file = process.env.PORTAL_FORBIDDEN_LIST;
    const forbiddenTerms = file ? (await readFile(file, 'utf8')).split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#')) : [];
    if (file && !forbiddenTerms.length) throw new Error('Public-content guard list is empty');
    const live = await fetchCatalogue({ fetchImpl, forbiddenTerms });
    const differences = compareCatalogues(recorded, live);
    if (differences.length) {
      console.error('STALE: run official/sync-releases.mjs before building.');
      differences.forEach(difference => console.error('- ' + difference));
      return 1;
    }
    console.log('PASS: all ' + live.releases.length + ' public release projections match GitHub.');
    return 0;
  } catch (error) {
    console.error('CANNOT-RUN: ' + error.message + '. No release verification completed.');
    return 2;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await checkRelease();
