import { readFileSync } from 'node:fs';
import { site, html, link, go, facts, icon } from './presentation.mjs';
import { selectDownload, repositoryUrl } from './release-data.mjs';

const read = name => JSON.parse(readFileSync(new URL('./data/' + name, import.meta.url), 'utf8'));
const catalogue = read('releases.generated.json'), content = read('news.json');
if (catalogue.schemaVersion !== 1 || !catalogue.releases?.length || content.schemaVersion !== 1) throw new Error('Missing valid portal release/content data');
const L = content.labels, root = site.base;
const slug = release => /^[a-zA-Z0-9._-]+$/.test(release.tag) && !['.', '..'].includes(release.tag) ? release.tag : 'release-' + release.id;
const day = value => value.slice(0, 10).replaceAll('-', '.');
const time = value => `<time datetime="${html(value)}">${html(day(value))}</time>`;
const paragraphs = list => list.map(text => `<p>${html(text)}</p>`).join('');
const plain = list => `<ul class="plain">${list.map(text => `<li>${html(text)}</li>`).join('')}</ul>`;

export const releases = catalogue.releases;
export const currentDownload = selectDownload(catalogue);
const releaseHref = release => root + 'updates/' + slug(release) + '/';
const kind = release => release.developmentManifest ? L.development : release.prerelease ? L.prerelease : L.release;
export const megabytes = asset => Math.round(asset.bytes / 1e6) + 'MB';

// Public notes open with a line naming the version and may close with a standing notice.
const noteLines = release => (release.notes || '').split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.includes(release.tag));
// what changed, for people: written { title, lines } when a release has them, its own notes otherwise
const written = release => content.highlights[release.tag];
const titled = release => written(release) ? release.tag + ' ' + written(release).title : release.title;
export const changes = release => written(release)?.lines || noteLines(release).slice(0, 3);

export const homeNews = [
  ...releases.map(release => ({ kind: 'update', release, id: release.id, href: releaseHref(release), title: written(release)?.title || release.tag, note: written(release) ? release.tag : day(release.date), date: release.date, summary: changes(release)[0] || '' })),
  ...content.notices.map(notice => ({ kind: 'help', notice, id: notice.id, href: root + 'news/' + notice.id + '/', title: notice.title, note: '', date: notice.updatedAt, summary: notice.summary })),
];

function digest(asset) {
  return `<details><summary>${html(L.fileInfo)}</summary>${facts([[L.fileName, html(asset.name)], [L.size, html(asset.bytes.toLocaleString('en-US')) + ' bytes'], [L.digest, `<code>${html(asset.sha256 || L.digestUnknown)}</code>`]])}
    ${asset.sha256 ? `<p>${html(L.check)}</p><pre>${html('Get-FileHash -LiteralPath "' + asset.name.replaceAll('"', '""') + '" -Algorithm SHA256')}</pre>` : ''}</details>`;
}
const steps = () => `<ol>${content.installation.map(step => `<li>${html(step)}</li>`).join('')}</ol>`;
const current = () => currentDownload ? facts([[L.version, html(currentDownload.release.tag)], [L.published, time(currentDownload.release.date)], [L.size, html(megabytes(currentDownload.asset))]]) : `<p>${html(L.noDownload)}</p>`;
const blocks = {
  heading: block => `<h2>${html(block.text)}</h2>`,
  paragraph: block => `<p>${html(block.text)}</p>`,
  list: block => plain(block.items),
  installation: steps,
  go: () => `<p>${link(root + 'download/', L.get)}</p>`,
  support: () => `<p>${link(repositoryUrl + '/issues', L.issues)}</p>`,
  current,
};
function helpPanel(notice) {
  return notice.blocks.map(block => { if (!blocks[block.type]) throw new Error('Unknown editorial block type'); return blocks[block.type](block); }).join('');
}
function releasePanel(release) {
  const lines = noteLines(release), own = written(release);
  return `${own ? plain(own.lines) : lines.length ? paragraphs(lines) : `<p>${html(L.noNotes)}</p>`}
    <p>${link(release.url, L.source)}</p>${release.assets.filter(asset => /\.zip$/i.test(asset.name)).map(digest).join('')}`;
}
const tabs = on => [['all', L.all, 'news/'], ['update', L.updates, 'updates/'], ['help', L.help, 'news/' + content.notices[0].id + '/']].map(([id, text, path]) => ({ icon: id, text, href: root + path, on: id === on }));
const row = picked => entry => ({ href: entry.href, title: entry.title, note: entry.note, on: entry === picked });

function newsWindow(path, tab, title, description, picked, extra = {}) {
  const entries = tab === 'all' ? homeNews : homeNews.filter(entry => entry.kind === tab), { release, notice } = picked;
  return { path, section: 'news', window: true, title, description, tabs: tabs(tab), rows: entries.map(row(picked)), listName: L[tab === 'all' ? 'all' : tab === 'update' ? 'updates' : 'help'],
    count: `${html(L[tab === 'all' ? 'all' : tab === 'update' ? 'updates' : 'help'])} <b>${entries.length}</b>`,
    heading: release ? written(release)?.title || release.title : notice.title, under: release ? [html(release.tag), time(release.date), html(kind(release))].join(', ') : html(notice.summary),
    panel: release ? releasePanel(release) : helpPanel(notice), back: root + (tab === 'update' ? 'updates/' : 'news/'), ...extra };
}

function downloadPage() {
  const page = { path: 'download/', section: 'download', window: true, title: site.sections.find(([id]) => id === 'download')[2], description: L.downloadDescription };
  if (!currentDownload) return { ...page, heading: site.name, panel: `<p>${html(L.noDownload)}</p><p>${link(repositoryUrl + '/releases', L.allReleases)}</p>` };
  const { release, asset, isDevelopment, commit } = currentDownload;
  return { ...page, heading: site.name, under: html([megabytes(asset), L.language, isDevelopment && L.development].filter(Boolean).join(', ')), aside: { art: site.art.game, alt: L.gameArt },
    panel: `<div class="get"><p class="only">${html(L.windowsOnly)}</p>${go(asset.url, L.get, 'download')}</div>
      ${facts([[L.version, html(release.tag)], [L.published, time(release.date)]])}
      <h2>${html(L.install)}</h2>${steps()}<p>${html(L.start)}</p><p>${link(root + 'news/' + content.notices[0].id + '/', content.notices[0].title)}</p>
      ${digest(asset)}<p class="fine">${commit ? link(repositoryUrl + '/tree/' + commit, L.commit) + ' ' : ''}${link(repositoryUrl + '/releases', L.allReleases)}</p>` };
}

export function buildNews() {
  const updates = homeNews.filter(entry => entry.kind === 'update'), help = homeNews.filter(entry => entry.kind === 'help'), name = id => site.sections.find(([section]) => section === id)[2];
  return [
    newsWindow('news/', 'all', name('news'), L.newsDescription, updates[0], { index: true }),
    newsWindow('updates/', 'update', L.updates, L.updatesDescription, updates[0], { index: true }),
    ...help.map(entry => newsWindow('news/' + entry.id + '/', 'help', entry.title, entry.summary, entry)),
    ...updates.map(entry => newsWindow('updates/' + slug(entry.release) + '/', 'update', titled(entry.release), entry.summary || entry.release.title, entry)),
    downloadPage(),
  ];
}

// The same news as an Atom feed, so that following the game needs no account anywhere.
export function feed(limit = 20) {
  const home = new URL('/', site.origin).href, stamp = value => new Date(value.length === 10 ? value + 'T00:00:00+09:00' : value).toISOString();
  const items = homeNews.map(entry => ({ ...entry, when: stamp(entry.release?.publishedAt || entry.date) })).sort((a, b) => b.when.localeCompare(a.when)).slice(0, limit);
  const entries = items.map(entry => {
    const url = new URL(entry.href, home).href, text = entry.release ? changes(entry.release).join('\n') : entry.summary;
    return `<entry><id>${html(url)}</id><title>${html(entry.release ? titled(entry.release) : entry.title)}</title><link href="${html(url)}"/><updated>${entry.when}</updated>${text ? `<summary>${html(text)}</summary>` : ''}</entry>`;
  });
  return `<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${html(site.language)}"><id>${home}</id><title>${html(site.name)}</title><link href="${home}"/><link rel="self" type="application/atom+xml" href="${home}feed.xml"/><updated>${items[0].when}</updated><author><name>${html(site.name)}</name></author>${entries.join('')}</feed>\n`;
}
