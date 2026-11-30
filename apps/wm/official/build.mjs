import { cp, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, icon } from './home.mjs';
import { buildNews, currentDownload } from './news.mjs';
import { site, labels, scenes, html as escape } from './presentation.mjs';
import { readFile } from 'node:fs/promises';
import { buildWikiData } from './wiki.mjs';

const source = path.dirname(fileURLToPath(import.meta.url));
const app = path.dirname(source);
const output = path.join(app, 'dist-official');
const domain = new URL('/', site.origin).href;
const base = new URL(site.base, domain).href;
const canonical = relative => relative ? base + relative : domain;
const sections = site.sections;

function brand() {
  return `<a class="brand" href="/" aria-label="${escape(site.name + ' ' + labels.official)}"><img src="${site.base}assets/${escape(site.art.icon)}" width="32" height="32" alt=""><span class="wordmark" lang="en">${escape(site.wordmark)}</span></a>`;
}
function header(section, route) {
  const links = sections.map(([id, dest, name]) => {
    const state = section === id ? ` aria-current="${dest === route ? 'page' : 'location'}"` : '';
    return `<a href="${dest ? '/official/'+dest : '/'}"${state}>${id === 'download' ? icon('download', 16) : ''}${escape(name)}</a>`;
  }).join('');
  return `<header class="masthead"><div>${brand()}<nav class="primary-nav" aria-label="${escape(labels.menu)}">${links}</nav></div></header>`;
}
function footer() {
  return `<footer class="site-foot"><div>${brand()}<nav aria-label="${escape(labels.related)}"><a href="${escape(site.links.game)}">${escape(labels.game)}</a><a href="${escape(site.links.atlas)}">${escape(labels.atlas)}</a><a href="${escape(site.links.releases)}">${escape(labels.releases)} ${icon('open',14)}</a></nav></div></footer>`;

}

function document(page, errorPage = false) {
  const title = page.section === 'home' ? site.name + ' | ' + labels.official : page.title + ' | ' + site.name;
  const href = canonical(page.path);
  const extraStyle = page.section === 'wiki' ? 'wiki' : ['news','updates','download'].includes(page.section) ? 'news' : null;
  return `<!doctype html>
<html lang="${escape(site.language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title><meta name="description" content="${escape(page.description)}">
${errorPage ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${href}"><meta property="og:url" content="${href}">`}
<meta property="og:type" content="${page.path.split('/').filter(Boolean).length > 1 ? 'article':'website'}"><meta property="og:locale" content="${escape(site.locale)}"><meta property="og:site_name" content="${escape(site.name)}"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(page.description)}"><meta property="og:image" content="${base}assets/${escape(scenes[0] ? scenes[0].file + '-1440.webp' : site.art.news)}">
<link rel="icon" href="/official/assets/favicon.png"><meta name="theme-color" content="#faf8f3">
<link rel="stylesheet" href="/official/site.css">${extraStyle ? `<link rel="stylesheet" href="/official/${extraStyle}.css">` : ''}
${page.section === 'home' ? '<script src="/official/site.js" defer></script>':''}${page.path === 'wiki/' ? '<script src="/official/wiki.js" defer></script>':''}
</head><body class="${page.section === 'home' ? 'front' : 'inner'}"><a class="skip" href="#main">${escape(labels.skip)}</a>${header(page.section,page.path)}<main id="main">${page.body}</main>${footer()}</body></html>\n`;
}

const facts = JSON.parse(await readFile(new URL('./data/gameplay.generated.json', import.meta.url), 'utf8'));
if (!currentDownload || currentDownload.commit !== facts.provenance.commit || currentDownload.tag !== facts.provenance.tag) {
  throw new Error('Download and wiki must share an immutable game revision. Run the source sync before building.');
}
const {pages: wikiPages, searchIndex} = buildWikiData();
const pages = [home(wikiPages), ...buildNews(), ...wikiPages];
const paths = new Set();
const temp = await mkdtemp(path.join(app, '.official-build-'));
try {
  const root = path.join(temp, 'official');
  await mkdir(root);
  await writeFile(path.join(root,'scenes.json'), JSON.stringify(scenes));
  await writeFile(path.join(root,'wiki-search.json'), JSON.stringify(searchIndex));
  for (const page of pages) {
    if (!/^(?:[a-zA-Z0-9._-]+\/)*$/.test(page.path) || paths.has(page.path) || page.path.includes('..')) {
      throw new Error('Invalid or duplicate route: ' + page.path);
    }
    paths.add(page.path);
    const directory = path.join(root, page.path);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'index.html'), document(page));
  }
  for (const filename of ['site.css','site.js','wiki.css','wiki.js','news.css','assets']) {
    await cp(path.join(source, filename),path.join(root,filename),{recursive:true});
  }
  const fonts = path.join(app, 'public/fonts');
  await mkdir(path.join(root,'fonts'));
  for (const filename of ['serif-ko.woff2','serif-latin.woff2','NotoSerifKR-OFL.txt']) {
    await cp(path.join(fonts,filename),path.join(root,'fonts',filename));
  }
  await cp(path.join(root,'index.html'),path.join(temp,'index.html'));
  const notFound = document({path:'',section:'',title:labels.notFound,description:labels.missingHelp,
    body:`<section class="error-page"><h1>${escape(labels.notFound)}</h1><p>${escape(labels.missingHelp)}</p><a class="primary" href="/">${escape(labels.toHome)}</a> <a class="text-link" href="${site.base}wiki/">${escape(labels.toWiki)}</a></section>`},true);
  await writeFile(path.join(root,'404.html'),notFound);
  await writeFile(path.join(temp,'404.html'),notFound);
  await writeFile(path.join(root,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map(p=>'<url><loc>'+canonical(p.path)+'</loc></url>').join('')}</urlset>\n`);
  await rm(output,{recursive:true,force:true});
  await rename(temp,output);
} finally {
  await rm(temp,{recursive:true,force:true});
}
console.log(`Built ${pages.length} official pages in ${output}`);
