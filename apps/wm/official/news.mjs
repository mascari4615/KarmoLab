import { readFileSync } from 'node:fs';
import { site, html as escape } from './presentation.mjs';
import { selectDownload, repositoryUrl } from './release-data.mjs';

const catalogue = JSON.parse(readFileSync(new URL('./data/releases.generated.json', import.meta.url), 'utf8'));
const content = JSON.parse(readFileSync(new URL('./data/news.json', import.meta.url), 'utf8'));
if (catalogue.schemaVersion !== 1 || !catalogue.releases?.length || content.schemaVersion !== 1) throw new Error('Missing valid portal release/content data');
const L = content.labels;
const slug = release => /^[a-zA-Z0-9._-]+$/.test(release.tag) && !['.', '..'].includes(release.tag) ? release.tag : 'release-' + release.id;
const internal = (path, text) => '<a href="' + escape(site.base + path) + '">' + escape(text) + '</a>';
const external = (url, text) => '<a href="' + escape(url) + '" rel="noopener noreferrer">' + escape(text) + '</a>';
const shell = body => '<div class="wm-news">' + body + '</div>';
const heading = (label, title, description = '') => '<header class="wm-news-heading">' + (label ? '<p class="wm-news-kicker">' + escape(label) + '</p>' : '') + '<h1>' + escape(title) + '</h1>' + (description ? '<p>' + escape(description) + '</p>' : '') + '</header>';
const dateFormatter = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Seoul' });
const date = value => '<time datetime="' + escape(value) + '">' + dateFormatter.format(new Date(value.length === 10 ? value + 'T00:00:00+09:00' : value)) + '</time>';
const fact = (name, value) => '<dt>' + escape(name) + '</dt><dd>' + escape(value) + '</dd>';
const steps = () => '<ol class="wm-news-install">' + content.installation.map(step => '<li><strong>' + escape(step.title) + '</strong><span>' + escape(step.text) + '</span></li>').join('') + '</ol>';

export const releases = catalogue.releases;
export const currentDownload = selectDownload(catalogue);
const latest = releases[0];
const releaseHref = release => site.base + 'updates/' + slug(release) + '/';
const kindLabel = release => release.developmentManifest ? L.development : release.prerelease ? L.prerelease : L.release;

// Public notes open with a line naming the build and may close with a standing
// notice. The changes are the lines between, falling back to nothing.
export const changes = release => (release.notes || '').split(/\r?\n/).map(line => line.trim())
  .filter(line => line && !line.includes(release.tag)).slice(0, 2);

export const homeNews = [
  ...content.notices.map(notice => ({ kind: 'news', id: notice.id, href: site.base + 'news/' + notice.id + '/', title: notice.title, date: notice.updatedAt, category: L.guide, summary: notice.summary })),
  ...releases.map(release => ({ kind: 'update', release, id: release.id, href: releaseHref(release), title: release.title, date: release.date, category: L.updates, summary: changes(release)[0] || '' })),
].sort((a, b) => b.date.localeCompare(a.date));

function rows(entries) {
  return '<div class="wm-news-list">' + entries.map(entry => '<a class="wm-news-row" href="' + escape(entry.href) + '"><span class="wm-news-meta"><span>' + escape(entry.category) + '</span>' + date(entry.date) + '</span><span class="wm-news-row-content"><strong>' + escape(entry.title) + '</strong>' + (entry.summary ? '<span>' + escape(entry.summary) + '</span>' : '') + '</span></a>').join('') + '</div>';
}
function releaseLead() {
  return '<a class="wm-news-lead" href="' + releaseHref(latest) + '"><img src="' + escape(site.base + 'assets/' + site.art.news) + '" alt="" width="1280" height="678" fetchpriority="high"><div><p class="wm-news-kicker">' + escape(kindLabel(latest)) + '</p><h2>' + escape(latest.title) + '</h2>' + date(latest.publishedAt) + '</div></a>';
}
function assetFacts(asset) {
  return '<dl>' + fact(L.fileName, asset.name) + fact(L.platform, asset.platform || L.unknownPlatform) + fact(L.bytes, asset.bytes.toLocaleString('en-US') + ' bytes') + fact(L.digest, asset.sha256 || L.digestUnknown) + '</dl>';
}
function renderBlock(block) {
  if (block.type === 'heading') return '<h2>' + escape(block.text) + '</h2>';
  if (block.type === 'paragraph') return '<p>' + escape(block.text) + '</p>';
  if (block.type === 'list') return '<ul>' + block.items.map(item => '<li>' + escape(item) + '</li>').join('') + '</ul>';
  if (block.type === 'details') return '<details><summary>' + escape(block.title) + '</summary><p>' + escape(block.text) + '</p></details>';
  if (block.type === 'installation') return '<h2>' + escape(L.install) + '</h2>' + steps();
  if (block.type === 'downloadLink') return '<p>' + internal('download/', L.download) + '</p>';
  if (block.type === 'supportLink') return '<p>' + external(repositoryUrl + '/issues', L.support) + '</p>';
  if (block.type === 'currentDownload') return '<p>' + escape(L.latestDownload) + ': ' + (currentDownload ? escape(currentDownload.version) + ' / ' + escape(currentDownload.isDevelopment ? L.development : L.legacy) : escape(L.noDownload)) + '</p>';
  throw new Error('Unknown editorial block type');
}
function downloadBody() {
  if (!currentDownload) return shell(heading('', L.download, L.downloadDescription) + '<p>' + escape(L.noDownload) + '</p>' + external(repositoryUrl + '/releases', L.allReleases));
  const { release, asset, isDevelopment, commit } = currentDownload;
  const status = isDevelopment ? L.development : L.legacy;
  const checksum = asset.sha256 ? '<details><summary>' + escape(L.shaCommand) + '</summary><code class="wm-news-checksum">' + asset.sha256 + '</code><pre><code>' + escape('Get-FileHash -LiteralPath "' + asset.name.replaceAll('"', '""') + '" -Algorithm SHA256') + '</code></pre></details>' : '';
  return shell(heading('', L.download) +
    (isDevelopment ? '' : '<p class="wm-news-note">' + escape(L.developmentUnavailable) + '</p>') +
    '<section class="wm-news-download" aria-label="' + escape(L.download) + '"><div class="wm-news-download-art"><img src="' + escape(site.base + 'assets/' + site.art.news) + '" alt="' + escape(L.downloadArtAlt) + '" width="1280" height="678" fetchpriority="high"></div><div class="wm-news-download-content"><p class="wm-news-kicker">' + escape(status) + '</p><h2>' + escape(release.tag) + '</h2><p class="wm-news-version"><span>' + escape(L.published) + ' ' + date(release.publishedAt) + '</span></p><p>' + escape(isDevelopment ? L.developmentWarning : L.legacyWarning) + '</p><a class="wm-news-download-button" href="' + escape(asset.url) + '">' + escape(L.zip) + '<span>' + (asset.bytes / 1000000).toFixed(1) + ' MB</span></a><p>' + internal('updates/' + slug(release) + '/', L.updates) + '</p></div></section>' +
    '<div class="wm-news-download-layout"><section class="wm-news-article"><h2>' + escape(L.install) + '</h2>' + steps() + '<p>' + internal('news/download-guide/', L.installHelp) + '</p><h2>' + escape(L.support) + '</h2>' + external(repositoryUrl + '/issues', L.issues) + '<h2>' + escape(L.otherDevices) + '</h2><p>' + escape(L.otherDevicesText) + '</p><a href="/#follow">' + escape(L.otherDevicesLink) + '</a></section><aside class="wm-news-file"><h2>' + escape(L.fileInfo) + '</h2>' + assetFacts(asset) + '<p>' + escape(L.checked) + ' ' + date(catalogue.fetchedAt) + '</p>' + (commit ? '<p>' + escape(L.sourceCommit) + ' ' + external(repositoryUrl + '/tree/' + commit, commit) + '</p>' : '') + external(release.url, L.source) + checksum + '</aside></div>');
}
export function buildNews() {
  const pages = [
    { path: 'news/', title: L.news, description: L.newsDescription, section: 'news', body: shell(heading('', L.news) + releaseLead() + rows(homeNews.filter(entry => entry.href !== releaseHref(latest))) + '<p class="wm-news-source">' + escape(L.dateNote) + '</p><p>' + internal('updates/', L.updates) + '</p>') },
    { path: 'updates/', title: L.updates, description: L.updatesDescription, section: 'news', body: shell(heading('', L.updates) + releaseLead() + rows(homeNews.filter(entry => entry.kind === 'update' && entry.href !== releaseHref(latest))) + '<p>' + external(repositoryUrl + '/releases', L.allReleases) + '</p>') },
    ...content.notices.map(notice => ({ path: 'news/' + notice.id + '/', updatedAt: notice.updatedAt, articleType: 'guide', title: notice.title, description: notice.summary, section: 'news', body: shell('<article class="wm-news-article">' + internal('news/', L.backNews) + heading(L.guide, notice.title, notice.summary) + '<p class="wm-news-meta">' + escape(L.updated) + ' ' + date(notice.updatedAt) + '</p>' + notice.blocks.map(renderBlock).join('') + '</article>') })),
    ...releases.map(release => ({ path: 'updates/' + slug(release) + '/', publishedAt: release.publishedAt, updatedAt: release.updatedAt, articleType: 'release', title: release.title, description: changes(release)[0] || release.title, section: 'news', body: shell('<article class="wm-news-article" data-release-id="' + release.id + '">' + internal('updates/', L.backUpdates) + heading(kindLabel(release), release.title) + '<p class="wm-news-meta">' + escape(release.tag) + ' / ' + date(release.publishedAt) + '</p>' + (release.notes ? '<section><h2>' + escape(L.notes) + '</h2><div style="white-space:pre-wrap;overflow-wrap:anywhere">' + escape(release.notes) + '</div></section>' : '<p>' + escape(release.notesStatus === 'withheld' ? L.withheldNotes : L.sourceNotes) + '</p>') + '<h2>' + escape(L.assets) + '</h2>' + (release.assets.length ? release.assets.map(asset => '<section><h3>' + external(asset.url, asset.name) + '</h3>' + assetFacts(asset) + '</section>').join('') : '<p>' + escape(L.noAssets) + '</p>') + '<footer class="wm-news-callout"><p>' + external(release.url, L.source) + ' / ' + internal('download/', L.download) + '</p></footer></article>') })),
    { path: 'download/', title: L.download, description: L.downloadDescription, section: 'download', body: downloadBody() },
  ];
  return pages;
}
