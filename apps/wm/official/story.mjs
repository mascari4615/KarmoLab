import { site, labels, people, html, icon, more, scene, figure } from './presentation.mjs';

const paragraphs = list => list.map(text => `<p>${html(text)}</p>`).join('');
const lead = page => `<header class="story-head"><h1>${html(page.title)}</h1><p>${html(page.lead)}</p></header>`;

function characters() {
  const page = site.people;
  const portrait = person => `<section class="portrait portrait-${person.id}" id="${person.id}" aria-labelledby="${person.id}-name">
    ${person.scene ? `<div class="portrait-art">${scene(person.scene, person.alt)}</div>` : `<div class="portrait-figure">${figure(person)}</div>`}
    <div class="portrait-copy"><div><h2 id="${person.id}-name">${html(person.name)}</h2><p class="summary">${html(person.summary)}</p><p class="line${person.record ? '' : ' silent'}">${html(person.line)}</p></div>
      <div>${paragraphs(person.story)}${person.meet ? `<p class="meet"><span>${html(person.meetTitle)}</span> <q>${html(person.meet)}</q></p>` : ''}${person.record ? more(person.record, page.record) : ''}</div></div>
  </section>`;
  return { path: 'characters/', section: 'characters', title: page.title, description: page.description,
    body: `<div class="story">${lead(page)}${people.map(portrait).join('')}</div>` };
}

function world() {
  const page = site.world;
  const place = entry => `<section class="place" id="${html(entry.id)}" aria-labelledby="${html(entry.id)}-name">${scene(entry.art, entry.alt)}<div><h2 id="${html(entry.id)}-name">${html(entry.title)}</h2>${paragraphs(entry.text)}${entry.quote ? `<p class="line">${html(entry.quote)}</p>` : ''}</div></section>`;
  const [star, planet, moon] = page.sky.labels.map(html);
  const sky = `<svg class="orbit" viewBox="0 0 600 252" role="img" aria-label="${star}, ${planet}, ${moon}">
    <defs><linearGradient id="day" x1="0" x2="1"><stop offset=".3" stop-color="#f6dc9a"/><stop offset=".62" stop-color="#5d6f8d"/></linearGradient></defs>
    <circle cx="98" cy="118" r="92" fill="#ffd88a"/><path d="M204 118H286" stroke="#ffd88a" stroke-width="2" stroke-dasharray="3 9" stroke-linecap="round"/>
    <circle cx="410" cy="118" r="62" fill="url(#day)"/><circle cx="410" cy="118" r="112" fill="none" stroke="#fff4dc" stroke-opacity=".35"/><circle cx="489" cy="39" r="13" fill="#efe6d6"/>
    <g fill="#fff4dc" font-size="19"><text x="98" y="242" text-anchor="middle">${star}</text><text x="410" y="210" text-anchor="middle">${planet}</text><text x="514" y="44">${moon}</text></g></svg>`;
  return { path: 'world/', section: 'world', title: page.title, description: page.description,
    body: `<div class="story">${lead(page)}${page.places.map(place).join('')}
      <section class="book"><h2>${html(page.book.title)}</h2><p>${html(page.book.text)}</p></section>
      <section class="sky">${sky}<div><h2>${html(page.sky.title)}</h2><p>${html(page.sky.text)}</p>${more(site.links.atlas, page.sky.link)}${more(site.base + 'wiki/world/', page.record)}</div></section></div>` };
}

// Served by the router in place of a gateway error while the game server is off.
export const closed = { path: 'play-closed', section: '', title: site.closed.title, description: site.closed.description,
  body: `<section class="closed">${scene('yawn-night', site.home.hero.alt, { eager: true })}<div><h1>${html(site.closed.title)}</h1>
    <p data-play-status="${html(site.links.status)}" data-open="${html(site.closed.open)}"><span>${html(site.closed.text)}</span> <a class="primary" hidden href="${html(site.links.game)}">${html(site.closed.enter)}</a></p>
    <p>${html(site.closed.meanwhile)}</p><div class="actions"><a class="secondary" href="${site.base}characters/">${html(site.closed.people)}</a><a class="secondary" href="${site.base}download/">${icon('download')}${html(labels.devDownload)}</a></div></div></section>` };

export const story = () => [characters(), world()];
