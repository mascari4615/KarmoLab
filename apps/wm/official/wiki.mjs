import { existsSync, readFileSync } from 'node:fs';
import { site, html, link, facts, icon } from './presentation.mjs';
import { validateGameplay, validateEditorial, validateCharacters, recordDisplayNames } from './wiki-data.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const kinds = ['weapons', 'evolutions', 'enemies', 'items', 'crafts', 'buildings'];
const head = `<link rel="stylesheet" href="${site.base}wiki.css"><script src="${site.base}wiki.js" type="module"></script>`;
const route = path => { if (!/^wiki\/(?:[a-z0-9-]+\/)*$/.test(path)) throw new Error('Invalid wiki route'); return site.base + path; };
const clock = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const fill = (text, lookup) => String(text).replace(/\{\{([\w.]+)\}\}/g, (_, key) => {
  const value = lookup(key);
  if (value === undefined || value === null || typeof value === 'object') throw new Error(`Missing wiki fact: ${key}`);
  return String(value);
});
const unmark = value => value.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '').replace(/^>\s*/, '').trim();
const table = (heads, rows, look) => `<table${look ? ` class="${look}"` : ''}><thead><tr>${heads.map(name => `<th scope="col">${html(name)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const list = items => `<ul class="plain">${items.map(item => `<li>${item}</li>`).join('')}</ul>`;
const heading = text => `<h2>${html(text)}</h2>`;

export function buildWikiData(input = {}) {
  const data = { ...validateGameplay(input.gameplay ?? read('./data/gameplay.generated.json')) };
  const editorial = validateEditorial(input.editorial ?? read('./data/wiki-editorial.json'));
  const characters = validateCharacters(input.characters ?? read('./data/characters.generated.json'));
  const worldbook = input.worldbook ?? read('../../karmolab/data/worldbook.json');
  if (!Array.isArray(worldbook?.docs) || typeof worldbook.generatedAt !== 'string') throw new Error('Invalid public world source');
  const { obtain } = editorial;
  // who sells, owns or drops what is not part of the synced records; it was read by hand from one revision of the game
  if (obtain.commit !== data.provenance.commit) console.warn('wiki-editorial.json: "obtain" describes another game revision, read it again');
  // the furnace writes its recipe on what goes in, so what the records call the result is the material
  data.crafts = data.crafts.map(craft => { const [out] = craft.items, made = obtain.melted?.includes(craft.id) && data.items.find(item => item.id === out.itemId); return made ? { ...craft, name: made.name, resultItemId: made.id, resultAmount: out.amount, items: [{ itemId: craft.resultItemId, amount: craft.resultAmount }] } : craft; });

  const say = (key, values = {}) => {
    if (typeof editorial.labels[key] !== 'string') throw new Error(`Missing wiki label: ${key}`);
    return fill(editorial.labels[key], name => values[name]);
  };
  const fact = text => fill(text, key => key.split('.').reduce((value, part) => value?.[part], data));
  const titles = new Map([...editorial.categories, ['guide', say('guide')], ['world', say('world')]]);

  // ---- when an enemy comes
  const seen = enemy => Math.min(...data.waves.filter(wave => wave.enemyIds.includes(enemy.id)).map(wave => wave.start), ...data.events.filter(event => event.enemyId === enemy.id).map(event => event.seconds));
  function spans(enemy) {
    const joined = [];
    for (const { start, end } of data.waves.filter(wave => wave.enemyIds.includes(enemy.id)).sort((a, b) => a.start - b.start)) {
      const last = joined.at(-1);
      if (last && start <= last.end) last.end = Math.max(last.end, end); else joined.push({ start, end });
    }
    return joined.map(({ start, end }) => end > data.dungeon.duration ? clock(start) : `${clock(start)} ~ ${clock(end)}`);
  }

  // ---- names: two records with one name must stay two entries
  const names = {};
  const twin = (category, record) => {
    const same = data[category].filter(other => other.name === record.name).map(seen);
    return category === 'enemies' && same.length > 1 && same.every(Number.isFinite) && new Set(same).size === same.length ? clock(seen(record)) : record.id;
  };
  for (const category of kinds) names[category] = recordDisplayNames(data[category], (name, id) => say('duplicateName', { name, id: twin(category, data[category].find(record => record.id === id)) }), [titles.get(category)]);
  names.world = recordDisplayNames(characters, (name, id) => say('duplicateName', { name, id }), [say('world')]);
  const to = (category, id) => {
    if (!names[category].has(id)) throw new Error(`Missing public record: ${category} ${id}`);
    return link(route(`wiki/${category}/${id}/`), names[category].get(id));
  };
  const absent = say('absent', { dungeon: data.dungeon.name });
  // sentences that many pages share find nothing
  const own = text => [absent, say('pending')].reduce((rest, sentence) => rest.replaceAll(html(sentence), ' '), text);
  const thing = id => to(names.items.has(id) ? 'items' : 'weapons', id);

  // ---- where a thing comes from in the version people can download
  const merchant = new Set(obtain.merchant), field = new Set(obtain.field), developer = new Set(obtain.developer), fixed = new Set(obtain.notRandom);
  const dropped = enemy => (obtain.drops[enemy.id] ?? obtain.drops.common).filter(id => names.items.has(id));
  const droppers = item => data.enemies.filter(enemy => dropped(enemy).includes(item.id));
  const fromMany = found => found.length > data.enemies.length / 2;
  const ownerOf = weapon => obtain.dolls.find(([, ...ids]) => ids.includes(weapon.id))?.[0];
  const evolutionOf = weapon => data.evolutions.find(entry => weaponOf(entry) === weapon);
  const weaponOf = entry => data.weapons.filter(weapon => entry.requirements.some(card => card.name.startsWith(weapon.name + ' '))).sort((a, b) => b.name.length - a.name.length)[0];
  const ways = weapon => [merchant.has(weapon.id) && say('merchant'), !fixed.has(weapon.id) && say('random'), developer.has(weapon.id) && say('developer')].filter(Boolean);
  const rank = weapon => obtain.dolls.flatMap(([, ...ids]) => ids).indexOf(weapon.id);

  // ---- the entries of each category: what the list shows, in its order, with one value on the right
  const armory = data.weapons.filter(weapon => !developer.has(weapon.id)).sort((a, b) => (rank(a) < 0) - (rank(b) < 0) || rank(a) - rank(b));
  const shelf = data.items.filter(item => !names.weapons.has(item.id) && (droppers(item).length || field.has(item.id) || merchant.has(item.id))).sort((a, b) => droppers(b).length - droppers(a).length);
  const horde = [...data.enemies].sort((a, b) => seen(a) - seen(b));
  const entry = (category, record, note = '') => ({ path: `wiki/${category}/${record.id}/`, title: names[category].get(record.id), note });
  const lists = {
    weapons: armory.map(weapon => entry('weapons', weapon, ownerOf(weapon) || ways(weapon)[0])),
    evolutions: data.evolutions.map(record => entry('evolutions', record, weaponOf(record)?.name)),
    enemies: horde.map(enemy => entry('enemies', enemy, Number.isFinite(seen(enemy)) ? clock(seen(enemy)) : '')),
    items: shelf.map(item => { const found = droppers(item); return entry('items', item, found.length ? fromMany(found) ? say('anyEnemy') : names.enemies.get(found[0].id) : field.has(item.id) ? data.dungeon.name : say('merchant')); }),
    crafts: data.crafts.map(craft => entry('crafts', craft, `${craft.percentage}%`)),
    buildings: data.buildings.map(building => entry('buildings', building, `${building.w} × ${building.l}`)),
    guide: [], world: [],
  };

  // ---- pages
  const pages = [];
  const tools = `<form class="wiki-search plate" method="get" action="${route('wiki/')}" role="search" data-index="${site.base}wiki-search.json" data-error="${html(say('searchError'))}"><input id="wiki-query" name="q" type="search" aria-label="${html(say('search'))}" placeholder="${html(say('placeholder'))}" maxlength="160" autocomplete="off" enterkeyhint="search"><button type="submit" aria-label="${html(say('submit'))}">${icon('search')}</button></form><nav id="wiki-search-results" aria-label="${html(say('results'))}" hidden></nav>`;
  const pending = category => category === 'crafts' || category === 'buildings';
  function add(path, category, title, description, panel, extra = {}) {
    route(path);
    const text = unmark(own([extra.under, panel].filter(Boolean).join(' ')).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ');
    pages.push({ path, category, name: title, description, text, title: path === 'wiki/' ? title : `${title} | ${extra.index ? say('home') : titles.get(category)}`, section: 'wiki', head,
      heading: extra.heading ?? title, under: extra.under ?? '', index: extra.index,
      panel: `${pending(category) ? `<p>${html(say('pending'))}</p>` : ''}${panel}` });
  }
  const record = (category, entity, description, panel, under) => add(`wiki/${category}/${entity.id}/`, category, names[category].get(entity.id), description, panel, { under });

  // ---- articles and the world, written or taken from the public world book
  function passage(block, alone) {
    const doc = worldbook.docs.find(item => item.id === block.doc);
    if (!doc || doc.visibility !== 'public') return '';
    if (typeof doc.body !== 'string') throw new Error(`Invalid public world document: ${block.doc}`);
    let lines = doc.body.split(/\r?\n/);
    if (block.section) {
      const start = lines.indexOf(`## ${block.section}`);
      if (start < 0) return '';
      const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
      lines = lines.slice(start + 1, end < 0 ? undefined : end);
    }
    lines = lines.map(line => line.trim()).filter(line => line && !/^[#>]/.test(line) && !(editorial.worldOmitPatterns ?? []).some(pattern => new RegExp(pattern).test(line)));
    const text = line => html(unmark(line));
    let out = '';
    for (let at = 0; at < lines.length;) {
      const mark = /^[|-]/.exec(lines[at])?.[0], from = at;
      do at++; while (mark && lines[at]?.startsWith(mark));
      const group = lines.slice(from, at);
      if (mark === '|') {
        const rows = group.map(line => line.slice(1, -1).split('|').map(unmark)).filter(cells => !cells.every(cell => /^[-: ]+$/.test(cell)));
        if (rows.length > 1) out += table(block.heads ?? rows[0], rows.slice(1).map(row => row.map(html)));
      } else if (!block.tablesOnly) out += mark ? list(group.map(line => text(line.slice(2)))) : `<p>${text(group[0])}</p>`;
    }
    return out && block.section && !alone ? heading(block.section) + out : out;
  }
  // everything=false leaves out what the list of enemies beside it already says
  function timeline(everything) {
    const moment = event => [`${say(event.type === 0 ? 'elite' : 'swarm')} ${to('enemies', event.enemyId)}`, event.count > 1 && html(say('count', { count: event.count })), event.guaranteedChest && html(say('chest'))].filter(Boolean).join(', ');
    const first = horde.filter(enemy => Number.isFinite(seen(enemy))), boss = first.filter(enemy => enemy.type === 1);
    const times = [...new Set([...(everything ? first : boss).map(seen), ...data.events.map(event => event.seconds)])].sort((a, b) => a - b);
    return table([say('time'), ...(everything ? [say('arrivals')] : []), say('compareEnemies')], times.map(time => [clock(time),
      ...(everything ? [first.filter(enemy => enemy.type !== 1 && seen(enemy) === time).map(enemy => to('enemies', enemy.id)).join(', ')] : []),
      [...data.events.filter(event => event.seconds === time).map(moment), ...boss.filter(enemy => seen(enemy) === time).map(enemy => `${html(say('boss'))} ${to('enemies', enemy.id)}`)].join('<br>')]), everything ? 'times' : '');
  }
  function moves() {
    const letters = data.controls.filter(key => /^[a-z]$/.test(key)).sort((a, b) => 'wasd'.indexOf(a) - 'wasd'.indexOf(b)).join('').toUpperCase();
    const arrows = data.controls.filter(key => /^(?:up|down|left|right)Arrow$/.test(key));
    return [letters, arrows.length === 4 && say('arrowKeys'), ...data.controls.filter(key => key.length > 1 && !arrows.includes(key))].filter(Boolean).join(', ');
  }
  // what the next level asks for: the base, one step of the band for every level so far, and once more where a band begins
  function levels() {
    const { base, bands } = data.progression, number = value => value.toLocaleString('en-US');
    const needs = level => bands.reduce((sum, band, at) => sum + band.increment * Math.max(0, Math.min(level, (bands[at + 1]?.fromLevel ?? Infinity) - 1) - band.fromLevel + 1) + (level === band.fromLevel ? band.barrierExtra : 0), base);
    const rows = [[0, bands[0].fromLevel - 1]];
    bands.forEach((band, at) => { const last = (bands[at + 1]?.fromLevel ?? Infinity) - 1, alone = band.barrierExtra > 0; if (alone) rows.push([band.fromLevel, band.fromLevel]); rows.push([band.fromLevel + alone, last, band.increment]); });
    return rows.map(([from, to, step]) => to === Infinity ? [`${from} ~`, html(say('growing', { count: number(needs(from)), step }))] : from === to ? [from, number(needs(from))] : [`${from} ~ ${to}`, `${number(needs(from))} ~ ${number(needs(to))}`]);
  }
  const blocks = {
    heading: block => heading(fact(block.text)),
    paragraph: block => `<p>${html(fact(block.text))}</p>`,
    links: block => list(block.paths.map(path => link(route(path), articleAt(path)))),
    image: block => { if (!/^[a-z0-9-]+$/.test(block.asset)) throw new Error('Invalid image reference'); return `<img class="shot" src="${site.base}assets/${block.asset}.webp" alt="${html(block.alt)}">`; },
    controls: () => facts([[say('move'), html(moves())], ...editorial.keys.map(([name, key]) => [name, html(key)])]),
    charges: () => facts([['reroll', 'RerollCharges'], ['skip', 'SkipCharges'], ['ban', 'BanCharges']].map(([key, field]) => [say(key), html(say('times', { count: data.charges[field] }))])),
    dungeonObjective: () => `<p>${html(data.dungeon.description)}</p>`,
    progression: () => table([say('level'), say('required')], levels()),
    timeline: () => timeline(true),
    dolls: () => table([say('doll'), say('signature'), say('gear')], obtain.dolls.map(([name, ...ids]) => [html(name), ...[ids.slice(0, 1), ids.slice(1)].map(part => part.filter(id => names.weapons.has(id)).map(id => to('weapons', id)).join('<br>'))]).filter(row => row[1])),
    worldSection: (block, alone) => passage(block, alone),
  };
  const articleTitle = article => article.titleSource ? worldbook.docs.find(doc => doc.id === article.titleSource && doc.visibility === 'public')?.title ?? say('world') : fact(article.title);
  const articleAt = path => { const article = editorial.articles.find(item => item.path === path); if (article) return articleTitle(article); const id = path.split('/')[1]; if (!titles.has(id)) throw new Error(`Missing editorial target: ${path}`); return titles.get(id); };

  const order = person => { const at = site.people.order.indexOf(person.id); return at < 0 ? Infinity : at; };
  const settled = text => !(editorial.characterOmitPatterns ?? []).some(pattern => new RegExp(pattern).test(text));
  for (const person of [...characters].sort((a, b) => order(a) - order(b) || 0)) {
    const face = `assets/people/${person.id}-640.webp`, portrait = existsSync(new URL('./' + face, import.meta.url)), name = names.world.get(person.id);
    // a doll whose profile says nothing that still holds is told by the lines of the window of people
    const told = person.paragraphs.filter(settled), kit = obtain.dolls.find(([doll]) => doll === name)?.slice(1).filter(id => names.weapons.has(id)) ?? [];
    const text = (told.length ? told : site.people.cast[person.id]?.facts ?? []).map(line => `<p>${html(line)}</p>`).join('');
    record('world', person, person.line, `${portrait ? `<img class="face" src="${site.base}${face}" alt="${html(say('portrait', { name }))}" width="640" height="640">` : ''}<p class="line">${html(person.line)}</p>${text}${kit.length ? facts([['signature', kit.slice(0, 1)], ['gear', kit.slice(1)]].filter(([, ids]) => ids.length).map(([key, ids]) => [say(key), ids.map(id => to('weapons', id)).join(', ')])) : ''}${order(person) < Infinity ? `<p>${link(site.base + 'characters/#' + person.id, say('people'))}</p>` : ''}${portrait ? `<p class="fine">${html(site.people.stage)}</p>` : ''}`, settled(person.summary) ? html(person.summary) : '');
    lists.world.push(entry('world', person, say('person')));
  }
  for (const article of editorial.articles) {
    const alone = article.blocks.filter(block => block.type === 'worldSection').length < 2, parts = article.blocks.map(block => blocks[block.type](block, alone));
    if (article.category === 'world' && !article.blocks.some((block, index) => block.type === 'worldSection' && parts[index])) continue;
    const title = articleTitle(article), under = fact(article.description);
    add(article.path, article.category, title, under, parts.join(''), { under: html(under) });
    lists[article.category].push({ path: article.path, title, note: article.note ?? '' });
  }

  // ---- records of the game
  for (const weapon of data.weapons) {
    const owner = ownerOf(weapon), evolution = evolutionOf(weapon), sold = merchant.has(weapon.id), from = ways(weapon);
    record('weapons', weapon, weapon.description || [owner, ...from].filter(Boolean).join(', '), facts([
      ...(owner ? [[say('owner'), html(owner)]] : []), ...(from.length ? [[say('where'), html(from.join(', '))]] : []),
      ...(sold ? [[say('purchase'), html(say('money', { count: weapon.purchasePrice }))]] : []), [say('sale'), html(say('money', { count: weapon.salePrice }))],
      ...(evolution ? [[say('evolution'), to('evolutions', evolution.id)]] : [])]), html(weapon.description));
  }
  for (const evolution of data.evolutions) {
    const weapon = weaponOf(evolution), [gains, ...rest] = evolution.description.split(/\r?\n/), effects = gains.split(/,\s*/).map(gain => /^(.+) ([+-]\d+)$/.exec(gain)?.slice(1));
    record('evolutions', evolution, evolution.description.replace(/\s+/g, ' ') || evolution.name, `${facts([...(weapon ? [[say('weapon'), to('weapons', weapon.id)]] : []), ...(effects.every(Boolean) ? effects.map(([name, value]) => [name, html(value)]) : [])])}${effects.every(Boolean) || !gains ? '' : `<p>${html(gains)}</p>`}
      ${heading(say('cards'))}${facts(evolution.requirements.map(card => [card.name, html(say('times', { count: card.count }))]))}${rest.filter(Boolean).map(line => `<p>${html(line)}</p>`).join('')}`);
  }
  for (const enemy of data.enemies) {
    const events = data.events.filter(event => event.enemyId === enemy.id), loot = dropped(enemy), special = (type, key) => { const found = events.filter(event => event.type === type); return found.length ? [[say(key), found.map(event => html([clock(event.seconds), event.count > 1 && say('count', { count: event.count }), event.guaranteedChest && say('chest')].filter(Boolean).join(', '))).join('<br>')]] : []; };
    const times = spans(enemy);
    record('enemies', enemy, enemy.description || `${say('appears')} ${times.join(', ') || clock(seen(enemy))}`, facts([...(times.length ? [[say('appears'), html(times.join(', '))]] : []), ...special(0, 'elite'), ...special(1, 'swarm'), ...(loot.length ? [[say('drops'), loot.map(id => to('items', id)).join(', ')]] : [])]), html(enemy.type === 1 ? say('boss') : enemy.description ?? ''));
  }
  for (const item of data.items) {
    const found = droppers(item), many = fromMany(found), weapon = names.weapons.has(item.id), sold = merchant.has(item.id), recipes = data.crafts.filter(craft => craft.resultItemId === item.id), crafts = data.crafts.filter(craft => craft.items.some(part => part.itemId === item.id)), buildings = data.buildings.filter(building => building.costItemId === item.id);
    const from = [...(many ? [html(say('dungeonEnemy', { dungeon: data.dungeon.name }))] : found.map(enemy => to('enemies', enemy.id))), ...(field.has(item.id) ? [html(data.dungeon.name)] : []), ...(sold ? [html(say('merchant'))] : [])];
    record('items', item, from.length ? `${say('where')}: ${from.map(text => text.replace(/<[^>]*>/g, '')).join(', ')}` : weapon ? say('weaponInfo') : absent,
      `${weapon ? `<p>${link(route(`wiki/weapons/${item.id}/`), say('weaponInfo'))}</p>` : from.length ? '' : `<p>${html(absent)}</p>`}${facts([...(from.length ? [[say('where'), from.join(', ')]] : []), [say('capacity'), html(item.maxAmount.toLocaleString('en-US'))]])}${recipes.length || crafts.length || buildings.length ? `<p>${html(say('pending'))}</p>` : ''}${recipes.length ? heading(say('make')) + list(recipes.map(craft => to('crafts', craft.id))) : ''}${crafts.length || buildings.length ? `${heading(say('uses'))}${list([...crafts.map(craft => `${to('crafts', craft.id)} <small>${html(titles.get('crafts'))}</small>`), ...buildings.map(building => `${to('buildings', building.id)} <small>${html(titles.get('buildings'))}</small>`)])}` : ''}`);
  }
  const amount = (id, count) => `${thing(id)} ${html(say('pieces', { count }))}`;
  for (const craft of data.crafts) record('crafts', craft, `${say('chance')} ${craft.percentage}%`, facts([[say('result'), amount(craft.resultItemId, craft.resultAmount)], [say('material'), craft.items.map(part => amount(part.itemId, part.amount)).join(', ')], [say('chance'), html(craft.percentage + '%')]]));
  for (const building of data.buildings) record('buildings', building, `${say('size')} ${building.w} × ${building.l}`, facts([[say('size'), `${html(building.w)} × ${html(building.l)}`], ...(building.slots ? [[say('slots'), html(building.slots)]] : []), [say('material'), amount(building.costItemId, building.costAmount)]]));

  // ---- the first page of a category: its list with one entry picked, or a table to compare them all
  const compared = {
    weapons: () => [say('compareWeapons'), table([say('weapon'), say('effect')], armory.filter(weapon => weapon.description).map(weapon => [to('weapons', weapon.id), html(weapon.description)]))],
    enemies: () => [say('compareEnemies'), timeline(false)],
  };
  const rowsOf = category => compared[category] ? [{ path: `wiki/${category}/`, at: '#all', title: compared[category]()[0], note: '' }, ...lists[category]] : lists[category];
  const starts = [['guide', 'wiki/'], ...['weapons', 'evolutions', 'enemies', 'items', 'crafts', 'buildings', 'world'].map(id => [id, `wiki/${id}/`])];
  for (const [category, path] of starts) {
    const title = path === 'wiki/' ? say('home') : titles.get(category), description = path === 'wiki/' ? say('indexDescription') : category === 'world' ? say('worldDescription') : say('kinds', { title, count: lists[category].length });
    if (compared[category]) {
      const [name, panel] = compared[category]();
      add(path, category, title, description, `<span id="all"></span><a class="return" href="${route(path)}">${icon('back')}${html(site.labels.list)}</a>${panel}`, { heading: name, index: true });
    } else {
      const picked = pages.find(page => page.path === lists[category][0]?.path);
      const start = picked ?? { panel: `<p>${html(say('nothing'))}</p>`, heading: title, under: '' }, version = path === 'wiki/' ? `<p class="fine">${html(say('source'))} ${link(site.base + 'updates/' + data.provenance.ref + '/', data.provenance.ref)}</p>` : '';
      pages.push({ ...start, panel: start.panel + version, path, category, title: path === 'wiki/' ? title : `${title} | ${say('home')}`, description, index: true, picked: picked?.path, section: 'wiki', head });
    }
  }

  // what the lists show is what a player can meet. The rest keeps its address, but neither the search nor the sitemap leads there; a weapon is found once, not again as the item it also is
  const twins = new Set(data.weapons.map(weapon => `wiki/items/${weapon.id}/`)), listed = new Set(Object.values(lists).flat().map(row => row.path)), offered = page => !pending(page.category) && (page.index || listed.has(page.path) && !twins.has(page.path));

  // ---- the window round every page
  const listOf = new Map(Object.keys(lists).map(category => [category, rowsOf(category)]));
  const shown = category => pending(category) ? 'items' : category;
  const columns = { weapons: `${say('doll')}, ${say('where')}`, evolutions: say('weapon'), enemies: say('firstSeen'), items: say('where'), crafts: say('chance'), buildings: say('size') };
  const finished = pages.map(({ category, name, text, picked, ...page }) => ({ ...page, unlisted: !offered({ category, ...page }),
    tabs: editorial.tabs.map(([id, glyph]) => ({ icon: glyph, text: titles.get(id), href: route(id === 'guide' ? 'wiki/' : `wiki/${id}/`), on: id === shown(category) })),
    count: `<span id="wiki-count">${html(titles.get(category))} <b>${lists[category].length}</b>${columns[category] ? `<small>${html(columns[category])}</small>` : ''}</span><span id="wiki-search-status" role="status"></span>`,
    tools: tools + (pending(category) && page.index ? `<p class="pending">${html(say('pending'))}</p>` : ''), listName: titles.get(category),
    rows: listOf.get(category).map(row => ({ href: route(row.path) + (row.at ?? ''), title: row.title, note: row.note ?? '', on: row.path === (picked ?? page.path) })),
    back: route(category === 'guide' ? 'wiki/' : `wiki/${category}/`) }));

  const paths = new Set(pages.map(page => route(page.path)));
  for (const page of finished) for (const match of (page.panel + page.rows.map(row => `href="${row.href}"`).join('')).matchAll(/href="(\/official\/wiki\/[^"#]*)/g)) if (!paths.has(match[1])) throw new Error(`Broken wiki relation: ${match[1]}`);
  return {
    pages: finished,
    searchIndex: {
      entries: pages.filter(page => !page.index && offered(page)).map(({ path, name, description, category, text }) => ({ path: route(path), title: name, description: own(description).trim(), category, text })),
      labels: { count: editorial.labels.searchCount, empty: say('empty'), categories: Object.fromEntries(titles) },
    },
  };
}
