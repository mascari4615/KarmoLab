import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const git = (...args) => execFileSync('git', args, {cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf8'}).trim();
const site = read('./data/site.json');
const {schemaVersion, repository, releases} = read('./data/releases.generated.json');
const hash = createHash('sha256');
function include(input) { hash.update(JSON.stringify(input)).update('\n'); }
include({schemaVersion, repository, releases});
include(read('./data/characters.generated.json'));
const worldbook = read('../../karmolab/data/worldbook.json');
include(worldbook.docs.filter(record => record.kind === 'world').map(({updated, ...record}) => record));
for (const path of ['apps/wm/official', 'apps/wm/package-lock.json', 'apps/karmolab/fonts/pretendard', 'apps/karmolab/css/pretendard.css', '.github/workflows/deploy-wm-official.yml']) include(git('rev-parse', 'HEAD:' + path));
if (process.env.PORTAL_FORBIDDEN_LIST) include(readFileSync(process.env.PORTAL_FORBIDDEN_LIST, 'utf8'));
const fingerprint = hash.digest('hex');
const state = { fingerprint, tag: process.env.PORTAL_GAME_TAG, gameCommit: process.env.PORTAL_GAME_COMMIT };
if (process.argv.includes('--write')) {
  writeFileSync(new URL('../dist-official/official/source-state.json', import.meta.url), JSON.stringify(state) + '\n');
} else {
  const url = new URL(site.base + 'source-state.json', site.origin);
  url.searchParams.set('check', Date.now());
  let previous;
  try {
    const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(15000)});
    if (response.ok) previous = (await response.json()).fingerprint;
  } catch (error) { console.warn('Previous published revision unavailable: ' + error.message); }
  const changed = previous !== fingerprint;
  console.log(changed ? 'Public sources or site renderer changed.' : 'Public site already matches the sources.');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'changed=' + changed + '\n');
}
