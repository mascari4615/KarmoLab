// One field above the list. While there are words in it, what they find takes the place of the rows,
// and the address keeps them, so reload and back show the same.
const form = document.querySelector('.wiki-search'), query = document.getElementById('wiki-query'), results = document.getElementById('wiki-search-results');
const status = document.getElementById('wiki-search-status'), count = document.getElementById('wiki-count'), side = form.parentElement, rows = side.querySelector('.rows');
const plain = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
let index, loading, typing = false;
results.className = 'rows';

function load() {
  loading ??= fetch(form.dataset.index).then(response => { if (!response.ok) throw new Error('Search index unavailable'); return response.json(); })
    .then(value => { index = value; show(); }, () => { loading = undefined; status.textContent = form.dataset.error; });
}
// the name itself, a name that begins with the words, a name that holds them, a text that does
function find(phrase) {
  const words = phrase.split(' '), rank = name => name === phrase ? 0 : name.startsWith(phrase) ? 1 : name.includes(phrase) ? 2 : 3;
  return index.entries.map(entry => ({ entry, name: plain(entry.title), text: plain(`${entry.title} ${index.labels.categories[entry.category]} ${entry.description} ${entry.text}`) }))
    .filter(({ text }) => words.every(word => text.includes(word))).sort((a, b) => rank(a.name) - rank(b.name)).map(({ entry }) => entry);
}
function row(entry) {
  const link = document.createElement('a'), name = document.createElement('span'), kind = document.createElement('small');
  link.className = 'plate row'; link.href = entry.path; name.textContent = entry.title; kind.textContent = index.labels.categories[entry.category];
  link.append(name, kind);
  return link;
}
function show() {
  const phrase = plain(query.value), found = phrase && index ? find(phrase) : null;
  if (phrase && !index) load();
  if (found?.length === 0) { const none = document.createElement('p'); none.textContent = index.labels.empty; results.replaceChildren(none); } else results.replaceChildren(...(found ?? []).map(row));
  results.scrollTop = 0;
  results.hidden = !found; rows.hidden = !!found; count.hidden = !!found;
  status.textContent = found ? index.labels.count.replace('{{count}}', found.length) : '';
}
// one step in the history for each search, not for each letter
function keep(done) {
  const next = new URL(location.href), words = query.value.trim();
  next.hash = '';
  if (words) next.searchParams.set('q', words); else next.searchParams.delete('q');
  if (next.href !== location.href) try { history[typing ? 'replaceState' : 'pushState'](null, '', next); } catch {}
  typing = !done;
}
function recall() { typing = false; query.value = (new URL(location.href).searchParams.get('q') || '').slice(0, 160); show(); }

form.addEventListener('submit', event => { event.preventDefault(); keep(true); show(); });
query.addEventListener('focus', load);
query.addEventListener('input', () => { keep(false); show(); });
query.addEventListener('change', () => { typing = false; });
addEventListener('popstate', recall);
side.addEventListener('keydown', event => {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'Escape' && (query.value || event.target === query)) {
    event.preventDefault();
    if (!query.value) return document.querySelector('.close').click();
    query.value = ''; keep(true); show(); query.focus();
  }
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step || (results.hidden && event.target !== query)) return;
  const stops = [query, ...(results.hidden ? rows : results).querySelectorAll('a')];
  stops[Math.min(stops.length - 1, Math.max(0, stops.indexOf(document.activeElement) + step))].focus();
  event.preventDefault();
});
recall();
