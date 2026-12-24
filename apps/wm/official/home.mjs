import { homeNews, currentDownload, changes } from './news.mjs';
import { site, labels, people, html, icon, more, scene, figure } from './presentation.mjs';

const root = site.base;
const { hero, game, people: cast, places, news, join } = site.home;
const fill = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (_, key) => html(values[key]));

function opening() {
  return `<section class="opening" aria-labelledby="game-title">
    <div class="room"><div class="room-stage">${scene(hero.art, hero.alt, { eager: true, className: 'room-art' })}<span class="lamp" aria-hidden="true"></span><span class="lamp lantern" aria-hidden="true"></span></div></div>
    <div class="opening-copy">
      <h1 id="game-title"><span class="sr-only">${html(site.name)}</span><img src="${root}assets/${html(site.art.logo)}" width="760" height="321" alt=""></h1>
      <p class="premise">${html(hero.premise)}</p>
      <p class="genre">${html(hero.genre)}</p>
      <div class="actions"><a class="primary" href="${root}download/">${icon('download')}${html(currentDownload?.isDevelopment ? labels.devDownload : labels.legacyDownload)}</a><a class="secondary" href="#game">${html(hero.more)} ${icon('down', 16)}</a></div>
    </div>
  </section>`;
}

function outside(facts) {
  const [lead, ...rest] = game.moments.map(moment => ({ ...moment, title: fill(moment.title, { minutes: facts.bossSeconds / 60 }) }));
  const moment = (entry, className) => `<article class="moment ${className}">${scene('game-' + entry.art, entry.alt)}<div><h3>${entry.title}</h3><p>${html(entry.text)}</p></div></article>`;
  return `<section class="outside" id="game" aria-labelledby="game-heading">
    <div class="doorway"><div class="doorway-view">${scene(game.art, game.alt)}</div></div>
    <div class="outside-copy"><h2 id="game-heading">${html(game.title)}</h2><p>${html(game.lead)}</p></div>
    <div class="moments">${moment(lead, 'moment-lead')}${rest.map(entry => moment(entry, '')).join('')}</div>
    <div class="outside-foot"><p>${html(game.status)}</p>${more(root + game.guidePath, game.guide)}${more(root + 'wiki/', game.wiki)}<small>${html(game.captures)}</small></div>
  </section>`;
}

function household() {
  return `<section class="household" aria-labelledby="people-heading">
    <div class="household-head"><h2 id="people-heading">${html(cast.title)}</h2><p>${html(cast.lead)}</p></div>
    <ul class="table">${people.map(person => `<li class="seat seat-${person.id}"><a class="seat-figure" href="${root}characters/#${person.id}" tabindex="-1" aria-hidden="true">${figure(person)}</a>
      <div class="seat-copy"><h3><a href="${root}characters/#${person.id}">${html(person.name)}</a></h3><p class="line${person.record ? '' : ' silent'}">${html(person.line)}</p><p>${html(person.relation)}</p></div></li>`).join('')}</ul>
    <p class="household-more">${more(root + 'characters/', cast.more)}</p>
  </section>`;
}

function neighbourhood() {
  return `<section class="neighbourhood" aria-labelledby="places-heading">${scene(places.art, places.alt)}
    <div class="note"><h2 id="places-heading">${html(places.title)}</h2><p>${html(places.lead)}</p>
      <ol>${places.stops.map(([name, text]) => `<li><h3>${html(name)}</h3><p>${html(text)}</p></li>`).join('')}</ol>${more(root + 'world/', places.more)}</div>
  </section>`;
}

const day = value => `<time datetime="${html(value)}">${html(value.replaceAll('-', '.'))}</time>`;
function lately() {
  const latest = homeNews.find(entry => entry.kind === 'update');
  const rows = homeNews.filter(entry => entry !== latest && entry.summary).slice(0, 3);
  return `<section class="lately" aria-labelledby="news-heading">
    <div class="lately-head"><h2 id="news-heading">${html(news.title)}</h2><p>${more(root + 'news/', news.all)}${more(root + 'updates/', news.updates)}</p></div>
    <div class="lately-body">${latest ? `<article class="latest"><h3><a href="${html(latest.href)}">${html(latest.title)}</a></h3>${day(latest.date)}<ul>${changes(latest.release).map(line => `<li>${html(line)}</li>`).join('')}</ul></article>` : ''}
    <div class="rows">${rows.map(entry => `<a href="${html(entry.href)}"><strong>${html(entry.title)}</strong><span>${html(entry.summary)}</span>${day(entry.date)}</a>`).join('')}</div></div>
  </section>`;
}

function arrival() {
  const size = currentDownload ? `<p>${fill(join.size, { mb: Math.round(currentDownload.asset.bytes / 1e6) })}. ${html(join.download)}</p>` : '';
  return `<section class="arrival" aria-labelledby="join-heading">
    <div class="arrival-art">${scene(join.art, join.alt)}<p class="shout" lang="ko">${html(join.quote)}</p></div>
    <div class="arrival-body"><div><h2 id="join-heading">${html(join.title)}</h2>${size}<a class="primary" href="${root}download/">${icon('download')}${html(currentDownload?.isDevelopment ? labels.devDownload : labels.legacyDownload)}</a>
      <p class="world-door" data-play-status="${html(site.links.status)}" data-closed="${html(join.worldClosed)}"><span>${html(join.world)}</span> ${more(site.links.game, labels.game)}</p></div>
      <div id="follow"><h2>${html(join.followTitle)}</h2><p>${html(join.follow)}</p><ul class="follow">${[['youtube', join.youtube], ['devlog', join.devlog], ['feed', join.feed]].map(([key, name]) => `<li><a href="${html(site.links[key])}">${html(name)} ${icon('open', 15)}</a></li>`).join('')}</ul></div></div>
  </section>`;
}

export function home(facts) {
  return { path: '', section: 'home', title: site.name, description: site.home.description,
    body: opening() + outside(facts) + household() + neighbourhood() + lately() + arrival() };
}
