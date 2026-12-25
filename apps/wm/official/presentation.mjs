import { readFileSync } from 'node:fs';
import { icon } from './icons.mjs';

const read = name => JSON.parse(readFileSync(new URL('./data/' + name, import.meta.url), 'utf8'));
export { icon };
export const site = read('site.json');
export const labels = site.labels;
const profiles = new Map(read('characters.generated.json').map(profile => [profile.id, profile]));

// Names and quotes come from the canonical character files. A character withdrawn
// from publication leaves every page; the player's doll has no profile and no voice.
export const people = site.people.order
  .map(id => ({ id, ...site.people.cast[id], ...profiles.get(id) }))
  .filter(person => person.name)
  .map(person => ({ ...person, record: profiles.has(person.id) ? site.base + 'wiki/world/' + person.id + '/' : null }));

export const html = value => String(value).replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const link = (href, text) => `<a href="${html(href)}"${/^https?:/.test(href) ? ' rel="noopener"' : ''}>${html(text)}</a>`;
export const go = (href, text, glyph) => `<a class="plate go" href="${html(href)}">${glyph ? icon(glyph) : ''}${html(text)}</a>`;
// [[name, value]] with values already escaped by the caller
export const facts = rows => `<dl class="facts">${rows.map(([name, value]) => `<div><dt>${html(name)}</dt><dd>${value}</dd></div>`).join('')}</dl>`;

/* One of the game's full screen windows as a page: its name, the tabs of its kinds, a list, and what is picked.
   page: { path, section, heading, tabs: [{icon, text, href, on}], count, rows: [{href, title, note, art, on}], tools, panel, listName, look }
   The first page of a window or of a kind (index) shows its list on a narrow screen and is named after it; every other page shows what was picked. */
export function windowOf(page) {
  const [, home, name] = site.sections.find(([id]) => id === page.section) || ['', null, site.name], first = page.path === home, bare = !page.rows;
  const title = first ? `<h1 class="name">${html(name)}</h1>` : `<p class="name"><a href="${home === null ? '/' : site.base + home}">${html(name)}</a></p>`;
  const others = site.sections.map(([id, path, text]) => `<a href="${site.base}${path}"${id === page.section ? ` aria-current="${first ? 'page' : 'true'}"` : ''}>${html(text)}</a>`).join('');
  const tabs = page.tabs?.length ? `<nav class="tabs" aria-label="${html(name)}">${page.tabs.map(tab => `<a href="${html(tab.href)}"${tab.on ? ' aria-current="true"' : ''}>${icon(tab.icon)}${html(tab.text)}</a>`).join('')}</nav>` : '';
  const picture = page.aside ? `<figure class="picture"><img src="${site.base}assets/${html(page.aside.art)}" alt=""><figcaption>${html(page.aside.alt)}</figcaption></figure>` : '';
  const rows = bare ? picture : `<div class="side"><p class="count">${page.count || ''}</p>${page.tools || ''}<nav class="rows" aria-label="${html(page.listName || name)}">${page.rows.map(row => `<a class="plate row${row.on ? ' on' : ''}" href="${html(row.href)}"${row.on ? ' aria-current="page"' : ''}>${row.art ? `<img src="${site.base}assets/${html(row.art)}" alt="" width="112" height="112">` : ''}<span>${html(row.title)}</span>${row.note ? `<small>${html(row.note)}</small>` : ''}</a>`).join('')}</nav></div><script>${keep}</script>`;
  const back = bare || page.index ? '' : `<a class="return" href="${html(page.back || site.base + home)}">${icon('back')}${html(labels.list)}</a>`;
  const own = first || page.index;
  const top = page.heading ? (own ? `<h2 class="title">${html(page.heading)}</h2>` : `<h1>${html(page.heading)}</h1>`) + (page.under ? `<p class="under">${page.under}</p>` : '') : '';
  return `<body class="window ${bare ? 'bare' : page.index ? 'index' : 'detail'}${page.look ? ' ' + page.look : ''}"><a class="skip" href="#main">${html(labels.skip)}</a>
<header class="bar">${title}<nav class="others" aria-label="${html(labels.menu)}">${others}</nav><a class="close" href="/"><span>${html(labels.close)}</span><i>${icon('close')}</i><b class="sr">${html(labels.toTitle)}</b></a></header>${tabs}
<main id="main">${page.index && !first ? `<h1 class="sr">${html(page.listName)}</h1>` : ''}${rows}<article class="plate panel" tabindex="-1">${back}${top}${page.panel}</article></main>
<nav class="foot-nav" aria-label="${html(labels.menu)}">${others}</nav></body>`;
}
// the list keeps its place while the picked page changes, before the first paint
const keep = "(()=>{const l=document.currentScript.previousElementSibling.querySelector('.rows'),k='rows:'+document.querySelector('.name').textContent+l.children.length,o=l.querySelector('.on');try{l.scrollTop=sessionStorage.getItem(k)||0;addEventListener('pagehide',()=>sessionStorage.setItem(k,l.scrollTop))}catch{}if(o&&(o.offsetTop-l.offsetTop<l.scrollTop||o.offsetTop-l.offsetTop+o.offsetHeight>l.scrollTop+l.clientHeight))l.scrollTop=o.offsetTop-l.offsetTop-l.clientHeight/2})()";
