import { readFileSync } from 'node:fs';

const read = name => JSON.parse(readFileSync(new URL('./data/' + name, import.meta.url), 'utf8'));
export const site = read('site.json');
export const labels = site.labels;
const profiles = new Map(read('characters.generated.json').map(profile => [profile.id, profile]));
export const scenes = site.home.scenes.filter(art => profiles.has(art.id)).map(art => {
  const profile = profiles.get(art.id);
  return { ...art, name: profile.name, line: profile.line, href: site.base + 'wiki/world/' + art.id + '/' };
});

export const html = value => String(value).replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function navName(id) {
  const section = site.sections.find(([key]) => key === id);
  if (!section) throw new Error('Unknown section ' + id);
  return section[2];
}
