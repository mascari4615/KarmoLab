import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const site = JSON.parse(readFileSync(new URL('./data/site.json', import.meta.url)));
const output = new URL('./data/characters.generated.json', import.meta.url);
const plain = (text) => Boolean(text?.trim()) && !/[<>{}\r\n]/u.test(text);

export function readPublicCharacter(id, source) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('Invalid character ID');
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const name = lines.find(line => line.startsWith('# '))?.match(/^# ([^()]+?)(?:\s+\([^)]+\))?$/)?.[1]?.trim();
  const tagged = lines.filter(line => line.endsWith('<!-- wm-public-quote -->'));
  const line = tagged[0]?.match(/"([^"]+)"[^"]*<!-- wm-public-quote -->$/)?.[1];
  const start = lines.indexOf('## 공식 사이트 소개');
  const end = lines.indexOf('<!-- /wm-public-profile -->', start + 1);
  if (start < 0 || end <= start || tagged.length !== 1) throw new Error('Missing or ambiguous public fields for ' + id);
  const [summary, ...paragraphs] = lines.slice(start + 1, end).map(s => s.trim()).filter(Boolean);
  if (!paragraphs.length || ![name,line,summary,...paragraphs].every(plain)) throw new Error('Invalid public profile for ' + id);
  return { id, name, line, summary, paragraphs };
}

export function syncCharacters(worldbook, target = output) {
  const {docs} = JSON.parse(readFileSync(worldbook, 'utf8'));
  const pages = new Map(docs.filter(doc => doc.visibility === 'public').map(doc => [doc.id, doc]));
  const characters = site.home.scenes.flatMap(({id}) => {
    const doc = pages.get('characters/' + id);
    return doc ? [readPublicCharacter(id, doc.body)] : [];
  });
  if (new Set(characters.map(c => c.id)).size !== characters.length) throw new Error('Duplicate character');
  const next = new URL(target.href + '.tmp');
  writeFileSync(next, JSON.stringify(characters, null, 2) + '\n');
  renameSync(next, target);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.argv[2]) throw new Error('Usage: node sync-characters.mjs <worldbook.json>');
  syncCharacters(process.argv[2]);
}
