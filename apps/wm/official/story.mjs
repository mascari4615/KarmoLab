import { readFileSync } from 'node:fs';
import { site, people, html } from './presentation.mjs';

const { weapons } = JSON.parse(readFileSync(new URL('./data/gameplay.generated.json', import.meta.url), 'utf8'));
const art = site.base + 'assets/';
const head = '<link rel="stylesheet" href="/official/people.css"><script src="/official/js/people.js" type="module"></script>';
// every row is an address on the same page (#ring): without a script the browser itself shows what was picked
const lines = list => `<ul class="told">${list.map(text => `<li>${html(text)}</li>`).join('')}</ul>`;

// the models the three are shown with. Whoever left publication leaves the stage as well
const cast = Object.fromEntries(people.filter(person => person.says).map(person => [person.sees[0], person]));
const sees = person => person.sees.filter(model => cast[model]);

function characters() {
  const page = site.people;
  const portrait = (person, i) => {
    const seen = sees(person), wide = seen.length > 1 ? 1.35 : 1, weapon = weapons.find(({ id }) => id === person.weapon), file = size => `${art}people/${person.id}-${size}.webp`;
    return `<section class="pick person${seen.length > 1 ? ' together' : ''}" id="${person.id}" data-sees="${seen.join(' ')}" aria-labelledby="${person.id}-name">
    <figure class="doll"><img src="${file(640)}" srcset="${file(640)} ${640 * wide}w, ${file(1280)} ${1280 * wide}w" sizes="${seen.length > 1 ? '(min-width: 900px) 62vw, 100vw' : '(min-width: 900px) 79vh, 47vh'}" width="${640 * wide}" height="640" alt="${html(seen.map(model => cast[model].name).join(', '))}"${i ? ' loading="lazy"' : ' fetchpriority="high"'}></figure>
    <div class="about"><h2 id="${person.id}-name">${seen.length > 1 ? `<img src="${art}people/${person.id}-face.webp" width="56" height="56" alt=""> ` : ''}${html(person.name)}</h2>${person.record ? `<p class="line">${html(person.line)}</p>` : ''}${lines(person.facts)}
      ${weapon ? `<h3>${html(page.weapon)}</h3><a class="plate" href="${site.base}wiki/weapons/${weapon.id}/">${html(weapon.name)}</a>` : ''}
      ${person.record ? `<a class="plate more" href="${person.record}">${html(page.record)}</a>` : ''}</div></section>`;
  };
  // what each of them says when pressed, her own public line last
  const voices = Object.fromEntries(Object.entries(cast).map(([model, { name, line, says, own, back }]) => [model, { name, says: [...says, { ...own, text: line }], back }]));
  return { path: 'characters/', section: 'characters', look: 'people', index: true, title: page.title, description: page.description, head,
    listName: page.title, rows: people.map(person => ({ href: '#' + person.id, title: person.name, art: `people/${person.id}-face.webp` })),
    panel: `${people.map(portrait).join('')}<button class="stage" type="button" data-models="${art}people/" hidden></button>
    <p class="talk" aria-live="polite"><b></b> <span></span></p><p class="note">${html(page.stage)}</p>
    <script type="application/json" id="cast">${JSON.stringify(voices).replaceAll('<', '\\u003c')}</script>` };
}

function world() {
  const page = site.world;
  const place = ({ id, title, art: name, facts, wiki }, i) => { const file = size => `${art}world/${name}-${size}.webp`; return `<section class="pick place" id="${html(id)}" aria-labelledby="${html(id)}-name">
    <picture class="scene"><source media="(max-aspect-ratio: 9/10)" srcset="${file('tall')}"><img src="${file(1280)}" srcset="${file(1280)} 1280w, ${file(2560)} 2560w" sizes="100vw" width="2560" height="1440" alt="${html(title)}"${i ? ' loading="lazy"' : ' fetchpriority="high"'}></picture>
    <div class="about plate"><h2 id="${html(id)}-name">${html(title)}</h2>${lines(facts)}<p class="record">${html(page.stage)}</p>${wiki ? `<p class="record"><a href="${site.base}${wiki}">${html(page.record)}</a></p>` : ''}</div></section>`; };
  return { path: 'world/', section: 'world', look: 'places', index: true, title: page.title, description: page.description, head,
    listName: page.title, rows: page.places.map(({ id, title }) => ({ href: '#' + id, title })),
    panel: page.places.map(place).join('') };
}

export const story = () => [characters(), world()];
