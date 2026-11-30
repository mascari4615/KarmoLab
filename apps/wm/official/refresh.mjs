import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectDownload } from './release-data.mjs';
import { syncReleases } from './sync-releases.mjs';
import { syncCharacters } from './sync-characters.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const workspace = resolve(here, '../../../..');
const memo = resolve(process.env.KARMODDRINE_MEMO_PATH || join(workspace, 'memo'));
const game = resolve(process.env.PORTAL_GAME_CHECKOUT || join(workspace, 'WitchMendokusai'));
const list = process.env.PORTAL_FORBIDDEN_LIST || join(memo, 'dotfiles/git-hooks/private-names.txt');
for (const input of [join(memo,'wm/design/web-policy.json'),join(game,'.git'),list]) {
  if (!existsSync(input)) throw new Error('Missing source: ' + input + '. Set KARMODDRINE_MEMO_PATH and PORTAL_GAME_CHECKOUT to the canonical checkouts.');
}
const env = {...process.env, KARMODDRINE_MEMO_PATH:memo, PORTAL_FORBIDDEN_LIST:list};
const run = (file, ...args) => execFileSync(process.execPath,[file,...args],{cwd:here,env,stdio:'inherit'});
run('../../karmolab/scripts/build-worldbook.mjs');
syncCharacters(new URL('../../karmolab/data/worldbook.json',import.meta.url));
const forbiddenTerms = readFileSync(list,'utf8').split(/\r?\n/).map(line=>line.trim()).filter(line=>line && !line.startsWith('#'));
if (!forbiddenTerms.length) throw new Error('Empty public-content guard');
const selected = selectDownload(await syncReleases({forbiddenTerms}));
if (!selected) throw new Error('No verified game download');
const ref = 'refs/tags/' + selected.tag;
try {
  execFileSync('git',['-C',game,'rev-parse','--verify',ref],{stdio:'ignore'});
} catch {
  execFileSync('git',['-C',game,'fetch','--no-tags','origin',ref + ':' + ref],{stdio:'inherit'});
}
run('sync-gameplay.mjs',game,selected.tag,selected.commit);
run('build.mjs');
