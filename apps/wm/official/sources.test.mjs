import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { syncCharacters } from './sync-characters.mjs';

const official = fileURLToPath(new URL('.', import.meta.url));
const read = path => JSON.parse(readFileSync(path, 'utf8'));

test('one public character source edit reaches the homepage, character page and wiki in the normal build', () => {
  const folder = mkdtempSync(join(tmpdir(), 'wm-source-build-'));
  try {
    const app = join(folder, 'apps/wm');
    const dest = join(app, 'official');
    cpSync(official, dest, {recursive: true, filter: path => !/(?:^|[/\\])\.wrangler(?:[/\\]|$)/.test(path)});
    for (const shared of ['fonts/pretendard', 'fonts/pretendard-OFL.txt', 'css/pretendard.css']) cpSync(new URL('../../karmolab/' + shared, import.meta.url), join(folder, 'apps/karmolab', shared), {recursive: true});
    symlinkSync(fileURLToPath(new URL('../node_modules', import.meta.url)), join(app, 'node_modules'));
    const book = join(folder,'apps/karmolab/data/worldbook.json');
    mkdirSync(join(folder, 'apps/karmolab/data'), {recursive:true});
    const source = read(new URL('../../karmolab/data/worldbook.json', import.meta.url));
    const id = read(join(dest, 'data/site.json')).people.order[0];
    source.docs = source.docs.filter(doc => !doc.id.startsWith('characters/'));
    const record = { id: 'characters/' + id };
    source.docs.push(record);
    const name = 'Archive Keeper';
    const line = 'Only one source & one line.';
    const secretDraft = 'local-draft-field-must-stay-private';
    record.visibility = 'public';
    record.body = ['# ' + name, secretDraft, '"' + line + '" <!-- wm-public-quote -->', '## 공식 사이트 소개', 'Reader', 'Collects pressed leaves.', '<!-- /wm-public-profile -->', secretDraft].join('\n');
    const newcomer = 'new-public-character';
    source.docs.push({ ...record, id: 'characters/' + newcomer, body: record.body.replace(name, 'New Archivist') });
    source.docs.push({ id: 'characters/draft-only', visibility: 'public', body: '# Draft only' });
    writeFileSync(book, JSON.stringify(source));
    const profiles = pathToFileURL(join(dest, 'data/characters.generated.json'));
    syncCharacters(book, profiles);
    execFileSync(process.execPath,[join(dest,'build.mjs')],{stdio:'pipe'});
    const output = join(app,'dist-official/official');
    const home = readFileSync(join(output,'index.html'),'utf8');
    const article = readFileSync(join(output,'wiki/world',id,'index.html'),'utf8');
    assert.ok(home.includes(name) && home.includes('Only one source &amp; one line.'));
    assert.ok(article.includes(name) && article.includes('Collects pressed leaves.'));
    assert.ok(read(join(output,'wiki-search.json')).entries.some(entry => entry.title.includes(name)));
    const characters = readFileSync(join(output,'characters/index.html'),'utf8');
    assert.ok(characters.includes(name) && characters.includes('Only one source &amp; one line.'));
    assert.ok(![home,characters,article,readFileSync(profiles,'utf8')].some(text => text.includes(secretDraft)));
    const newcomerPage = readFileSync(join(output, 'wiki/world', newcomer, 'index.html'), 'utf8');
    assert.ok(newcomerPage.includes('New Archivist') && !newcomerPage.includes(newcomer + '.webp'));
    assert.ok(read(join(output,'wiki-search.json')).entries.some(entry => entry.title.includes('New Archivist')));
    assert.ok(!home.includes('New Archivist') && !characters.includes('New Archivist'));
    assert.ok(!read(profiles).some(character => character.id === 'draft-only'));
    record.visibility = 'private';
    writeFileSync(book, JSON.stringify(source));
    syncCharacters(book, profiles);
    assert.ok(!read(profiles).some(character => character.id === id));
  } finally { rmSync(folder,{recursive:true,force:true}); }
});

test('presentation modules do not contain authored Korean content or embedded release facts', () => {
  for (const file of readdirSync(official, {recursive: true}).filter(name => /\.m?js$/.test(name) && !/\.test\.mjs$|^test-|^sync-/.test(name))) {
    const source = readFileSync(join(official,file),'utf8');
    assert.doesNotMatch(source, /[가-힣]|\bv\d+\.\d+\.\d+\b/i, file);
  }
});
