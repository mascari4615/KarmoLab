import { readFileSync } from 'node:fs';

const read = name => JSON.parse(readFileSync(new URL('./data/' + name, import.meta.url), 'utf8'));
export const site = read('site.json');
export const labels = site.labels;
const profiles = new Map(read('characters.generated.json').map(profile => [profile.id, profile]));

// Names, lines and summaries come from the canonical character files. The site
// only adds staging. A character withdrawn from publication leaves every page;
// one with its own name in site.json (the voiceless player doll) has no profile.
export const people = site.home.people.order
  .map(id => ({ id, ...site.people.cast[id], ...profiles.get(id) }))
  .filter(person => person.name)
  .map(person => ({ ...person, record: profiles.has(person.id) ? site.base + 'wiki/world/' + person.id + '/' : null }));

export const html = value => String(value).replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

const asset = site.base + 'assets/';

export function icon(name, size = 18) {
  const shapes = {
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    next: '<path d="m9 5 7 7-7 7"/>',
    down: '<path d="m5 9 7 7 7-7"/>',
    open: '<path d="M6 18 18 6M7 6h11v11"/>',
  };
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${shapes[name]}</svg>`;
}

export const more = (href, text, glyph = 'next') => `<a class="text-link" href="${html(href)}">${html(text)} ${icon(glyph, 14)}</a>`;

const illustration = [800, 1440, 810];
const landscape = [960, 1920, 1080];
export function scene(name, alt, { eager = false, className = '' } = {}) {
  if (name.startsWith('game-')) return `<img${className ? ` class="${className}"` : ''} src="${asset}${html(name)}.webp" width="1280" height="678" loading="lazy" alt="${html(alt)}">`;
  const [small, large, height] = name.startsWith('forest-') ? landscape : illustration;
  return `<img${className ? ` class="${className}"` : ''} src="${asset}${html(name)}-${large}.webp" srcset="${asset}${html(name)}-${small}.webp ${small}w, ${asset}${html(name)}-${large}.webp ${large}w" sizes="100vw" width="${large}" height="${height}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} alt="${html(alt)}">`;
}

const figures = { yawn: [807, 900], ring: [776, 820], alisa: [874, 880], fourth: [781, 760] };
export function figure(person) {
  const [width, height] = figures[person.id];
  return `<img src="${asset}figure-${person.id}.webp" width="${width}" height="${height}" loading="lazy" alt="">`;
}
