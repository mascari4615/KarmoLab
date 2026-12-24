import { readFileSync } from 'node:fs';
import { site, people, html, icon } from './presentation.mjs';
import { changes, currentDownload, megabytes, releases } from './news.mjs';
import { STEPS } from './stage/steps.js';
import { SHAPES } from './stage/shapes.js';

/* The game's title screen. Every screen is a <section> with its words in it, and an answer to a screen lies inside that screen.
   data/home.json says which screens there are; names, quotes, places and news come from where they are kept.
   In "cells", "!" marks the first thing to do, "~" the first one on a phone, "@" the doll or the thing in the picture it belongs to; "flags" are planted there. */
const data = JSON.parse(readFileSync(new URL('./data/home.json', import.meta.url), 'utf8')), W = data.words;
const cast = new Map(people.map(person => [person.id, person])), places = new Map(site.world.places.map(place => [place.id, place]));
const here = person => !person || cast.has(person);
const screens = data.screens.filter(screen => here(screen.needs)), ids = new Set(screens.map(screen => screen.id));
const fill = text => text.replace('{{stage}}', site.people.stage).replace('{{size}}', currentDownload ? megabytes(currentDownload.asset) : '').replace('{{releases}}', site.links.releases);
const pieces = list => list.length > 1 ? list.map(text => `<span>${html(text)}</span>`).join(' ') : html(list[0]);
const art = site.base + 'assets/scenes/', still = (step, shape) => STEPS[step].place === 'film' ? art + step + (shape === 'wide' ? '' : '-tall') + '.webp' : `${art}${STEPS[step].still || step}-${shape}.webp`;

const TALL = '(max-aspect-ratio: 899/1000)', film = (shape, media) => [['.av1', 'av01.0.08M.08'], ['', 'avc1.640028']].map(([kind, codec]) => `<source src="${art}fight${shape}${kind}.mp4" type='video/mp4; codecs="${codec}"'${media ? ` media="${media}"` : ''}>`).join('');

function cell(entry) {
  const [, name, sign, mark] = typeof entry === 'string' ? entry.match(/^(\w+)([!~]?)(?:@(\w+))?$/) : [], c = name ? { ...data.cells[name], first: sign === '!', tall: sign === '~', mark } : entry, page = c.section && section(c.section), to = page ? site.base + page[1] : c.to;
  if (!here(c.who) || to[0] === '#' && !ids.has(to.slice(1))) return '';
  const text = c.text || page?.[2] || (c.who ? cast.get(c.who).name : places.get(c.place).title);
  return `<a class="plate${c.small ? ' two' : ''}${c.first ? ' first' : ''}" href="${html(fill(to))}"${c.do ? ` data-do="${c.do}"` : ''}${c.mark ? ` data-mark="${c.mark}"` : ''}${c.tall ? ' data-tall' : ''}${name === 'wake' ? ' data-wake' : ''}${/^\{\{/.test(to) ? ' rel="noopener"' : ''}>${c.icon ? icon(c.icon) : ''}${html(text)}${c.small ? `<small>${html(fill(c.small))}</small>` : ''}</a>`;
}
function about(what) {
  if (!what || !here(what.who)) return '';
  const [title, body] = what === 'changes' ? [W.changes, currentDownload ? changes(currentDownload.release).map(line => `<p>${html(line)}</p>`).join('') : '']
    : what.who ? [cast.get(what.who).name, `<p>${pieces(what.facts ? what.facts.map(n => cast.get(what.who).facts[n]) : cast.get(what.who).facts.slice(0, 2))}</p>`] : [places.get(what.place).title, `<p>${pieces(places.get(what.place).facts)}</p>`];
  return `<div class="info"><h2>${html(title)}</h2>${body}</div>`;
}
const words = line => line.text || cast.get(line.who).line;
const spoken = line => `<p class="line" data-who="${data.dolls[line.who]}"${line.act ? ` data-act="${html(JSON.stringify(line.act))}"` : ''}><b>${html(cast.get(line.who).name)}</b> <span>${html(words(line))}</span></p>`;
const escape = (href, text, glyph) => `<a class="esc" href="${href}">${html(text)} <kbd>${html(W.key)}</kbd><i>${icon(glyph)}</i></a>`;
const section = id => site.sections.find(([key]) => key === id);

function pin(screen) {
  const title = screen.id === 'title', links = (screen.sections || []).map(id => `<a class="plate" href="${site.base}${section(id)[1]}">${html(section(id)[2])}</a>`).join('');
  return `<div class="pin">${title ? `<h1><img src="${site.base}assets/${html(site.art.logo)}" alt="" width="760" height="306"><span class="sr">${html(site.name)}</span></h1><p class="kind">${html(data.kind)}</p>` : ''}
${screen.say ? `<div class="where"><h2>${html(screen.say.title)}</h2><p>${pieces(screen.say.text)}</p></div>` : ''}${screen.note ? `<p class="note">${html(fill(screen.note))}</p>` : ''}${screen.dark ? `<p class="dark"><b>${html(cast.get(screen.dark).name)}</b> ${pieces(cast.get(screen.dark).facts)}</p>` : ''}${(screen.lines || []).filter(line => here(line.who)).map(spoken).join('')}
${screen.flags ? `<nav class="flags">${screen.flags.map(cell).filter(Boolean).map(link => `<span class="flag">${link}</span>`).join('')}</nav>` : ''}<nav class="cells${title ? ' start' : ''}"${title ? ` data-play="${html(W.play)}" data-status="${html(site.links.status)}" data-game="${html(site.links.game)}"` : ''}>${about(screen.about)}${screen.cells.map(cell).join('')}${links}</nav>${title ? '' : screen.in ? escape('#' + screen.in, W.back, 'back') : escape('#menu', W.menu, 'list')}</div>`;
}
// a screen is called what the cell that leads there is called
function named({ id }) { const c = Object.values(data.cells).find(c => c.to === '#' + id), name = id === 'title' ? site.name : c && here(c.who) && (c.who ? cast.get(c.who).name : c.place ? places.get(c.place).title : c.text); return name ? ` aria-label="${html(name)}"` : ''; }
const scene = screen => `<section id="${screen.id}" data-step="${screen.step}"${named(screen)}${screen.id === 'title' ? ' class="is"' : ''}>${pin(screen)}${screens.filter(inner => inner.in === screen.id).map(scene).join('\n')}</section>`;

function menu() {
  const tile = (look, tag) => ([id, glyph, small]) => { const [, path, name] = section(id); return `<a class="plate${look}${tag && id === data.menu.big[0][0] ? ' first' : ''}" href="${site.base}${path}">${icon(glyph)}<b>${html(name)}</b>${small ? `<small>${html(small)}</small>` : ''}</a>`; };
  return `<section id="menu" data-over><div class="pin"><div class="where"><h2>${html(W.menu)}</h2></div><a class="here" href="#title" tabindex="-1" aria-hidden="true"><i></i></a>
<nav class="tiles">${data.menu.big.map(tile(' big', true)).join('')}${data.menu.small.map(tile('')).join('')}${data.menu.low.map(name => cell(name).replace('class="plate', 'class="plate low')).join('')}</nav>${escape('#title', W.close, 'close')}</div></section>`;
}

// what a doll says when she is touched. "who" alone is her own line from the character files
function pokes() {
  const turns = list => list.filter(turn => turn.every(([who]) => here(who))).map(turn => turn.map(([who, text]) => [data.dolls[who], words({ who, text })]));
  const own = set => Object.fromEntries(Object.entries(set).filter(([who]) => here(who)).map(([who, list]) => [data.dolls[who], turns(list)]).filter(([, list]) => list.length));
  return { names: Object.fromEntries(Object.entries(data.dolls).filter(([who]) => here(who)).map(([who, doll]) => [doll, cast.get(who).name])), ...Object.fromEntries(Object.entries(data.pokes).map(([where, set]) => [where, own(set)])), alone: turns([data.alone])[0] || [], away: data.away };
}

// Without scripts every scene is one full picture with its words on it, and an answer lies over its scene
const backs = shape => screens.map(screen => `#${screen.id}>.pin{background-image:url(${still(screen.step, shape)})}`).join('');
const plain = () => `<noscript><style>main{position:relative}main section>section{display:none;position:absolute;inset:0}main section>section:target{display:block}.esc kbd{display:none}.first small{color:inherit!important}.pin{background:#14141a center/cover no-repeat}.view,.fade,.here{display:none}#menu>.pin{background:#14141a}.pin:has(>.line)::before{content:"";position:absolute;inset:auto 0 0;height:45%;background:linear-gradient(transparent,rgb(22 19 28/.7) 62%,rgb(22 19 28/.88))}${backs('wide')}@media (max-aspect-ratio:899/1000){${backs('tall-m')}main .pin{display:flex;flex-direction:column;justify-content:flex-end;box-sizing:border-box;padding:0 20px 20px}main .pin>.line,main .pin>.note,main .pin>.flags,main .pin>.cells{position:relative;inset:auto!important}main .pin>.line{margin:0 0 12px!important;font-size:20px!important}main .pin>.note{order:1;margin-bottom:10px}main .pin>.flags{order:2;grid-template-columns:repeat(3,1fr);margin-bottom:6px}main .pin>.cells{order:3}.first:has(+[data-tall]){background:var(--plate)!important;color:#fff!important}[data-tall]{background:var(--amber)!important;color:var(--on-amber)!important}[data-tall] small{color:inherit!important}}</style></noscript>`;

export function home() {
  const head = `<script>document.documentElement.classList.add('js')</script>${plain()}`;
  const sources = SHAPES.filter(([, media]) => media).map(([shape, media]) => `<source media="${media}" srcset="${still('title', shape)}">`).join('');
  return { path: '', section: 'home', title: data.title, description: data.description, head, body: `<body class="home">
<div class="view" aria-hidden="true"><picture>${sources}<img class="still on" alt="" fetchpriority="high" src="${still('title', 'wide')}"></picture><img class="still" alt=""><canvas></canvas><video muted playsinline preload="none">${film('-tall', TALL)}${film('')}</video><div class="heavy"><i></i><i></i></div><div class="glow"></div><div class="lids"><i></i><i></i></div></div><div class="fade" aria-hidden="true"></div>
<p class="talk" aria-live="polite"><b></b><span></span></p>
<main id="main">
${screens.filter(screen => !screen.in).map(scene).join('\n\n')}

${menu()}</main>
<script>{const s=location.hash.length>1&&document.getElementById(decodeURIComponent(location.hash.slice(1)));if(s&&s.matches('main section')){document.getElementById('title').classList.remove('is');s.classList.add('is')}}</script><script type="application/json" id="pokes">${JSON.stringify(pokes()).replaceAll('<', '\\u003c')}</script><script type="module" src="${site.base}js/page.js" onerror="document.documentElement.classList.remove('js');document.head.insertAdjacentHTML('beforeend',document.querySelector('noscript').textContent)"></script></body>` };
}
