import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { home } from './home.mjs';
import { story } from './story.mjs';
import { buildNews, currentDownload, feed } from './news.mjs';
import { site, labels, html as escape, link, windowOf } from './presentation.mjs';
import { buildWikiData } from './wiki.mjs';

const source = path.dirname(fileURLToPath(import.meta.url));
const app = path.dirname(source);
const output = path.resolve(app, process.env.OFFICIAL_OUTPUT || 'dist-official');
const domain = new URL('/', site.origin).href;
const base = new URL(site.base, domain).href;
const canonical = relative => relative ? base + relative : domain;
// Pretendard as published by its author, cut into pieces that load when their letters appear
const typeface = { files: path.join(app, '../karmolab/fonts/pretendard'), sheet: path.join(app, '../karmolab/css/pretendard.css'), licence: path.join(app, '../karmolab/fonts/pretendard-OFL.txt') };
// Windows fade into each other. Chromium drops the fade with an error when it styles a page before it has read this, so it comes
// ahead of the stylesheets; without scripts a fade can stay unfinished there and swallow every click
const fade = '<style>@view-transition{navigation:auto}@media (prefers-reduced-motion:reduce),(scripting:none){@view-transition{navigation:none}}</style>';
const scripts = ['page', 'people'];
const letters = ['91', '90', '88'].map(piece => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/official/fonts/PretendardVariable.subset.${piece}.woff2">`).join('');

function document(page, errorPage = false) {
  const front = page.section === 'home', href = canonical(page.path);
  const title = page.title + (front ? '' : ' | ' + site.name);
  return `<!doctype html>
<html lang="${escape(site.language)}"><head><meta charset="utf-8">${fade}<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${escape(title)}</title><meta name="description" content="${escape(page.description)}">
${errorPage ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${href}"><meta property="og:url" content="${href}">`}
<meta property="og:type" content="${page.path.split('/').filter(Boolean).length > 1 ? 'article' : 'website'}"><meta property="og:locale" content="${escape(site.locale)}"><meta property="og:site_name" content="${escape(site.name)}"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(page.description)}"><meta property="og:image" content="${base}assets/${escape(site.art.share)}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/official/assets/favicon.png"><link rel="alternate" type="application/atom+xml" title="${escape(site.name)}" href="/feed.xml"><meta name="theme-color" content="${front ? '#63b4f6' : '#15181c'}">
${letters}<link rel="stylesheet" href="/official/fonts/pretendard.css"><link rel="stylesheet" href="/official/${front ? 'home' : 'ui'}.css">${page.head || ''}${front ? '' : '<script src="/official/window.js" type="module"></script>'}
<script type="speculationrules">{"prefetch":[{"where":{"href_matches":"/official/*"},"eagerness":"moderate"}]}</script>
</head>${front ? page.body : windowOf(page)}</html>\n`;
}

const facts = JSON.parse(await readFile(new URL('./data/gameplay.generated.json', import.meta.url), 'utf8'));
if (!currentDownload || currentDownload.commit !== facts.provenance.commit || currentDownload.tag !== facts.provenance.tag) {
  throw new Error('Download and wiki must share an immutable game revision. Run the source sync before building.');
}
const {pages: wikiPages, searchIndex} = buildWikiData();
const pages = [home(facts), ...story(), ...buildNews(), ...wikiPages];
const paths = new Set();
const temp = await mkdtemp(path.join(app, '.official-build-'));
try {
  const root = path.join(temp, 'official');
  await mkdir(root);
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
  for (const filename of ['home.css', 'ui.css', 'people.css', 'window.js', 'wiki.css', 'wiki.js', 'assets']) await cp(path.join(source, filename), path.join(root, filename), { recursive: true });
  // the living pictures: small entries first, three.js and the scenes in parts that load later
  await build({ entryPoints: scripts.map(name => path.join(source, 'stage', name + '.js')), outdir: path.join(root, 'js'), bundle: true, format: 'esm', splitting: true, minify: true, target: 'es2022', chunkNames: '[name]-[hash]', legalComments: 'none', logLevel: 'warning', define: { SHOOT: 'false' } });
  await cp(typeface.files, path.join(root, 'fonts'), { recursive: true });
  await cp(typeface.licence, path.join(root, 'fonts/pretendard-OFL.txt'));
  await writeFile(path.join(root, 'fonts/pretendard.css'), (await readFile(typeface.sheet, 'utf8')).replace(/url\((['"]?)[^'")]*\//g, 'url($1/official/fonts/').replaceAll('/apps/karmolab/fonts/pretendard-OFL.txt', '/official/fonts/pretendard-OFL.txt'));
  await cp(path.join(root,'index.html'),path.join(temp,'index.html'));
  const notFound = document({ path: '', section: '', title: labels.notFound, description: labels.missingHelp, heading: labels.notFound,
    panel: `<p>${escape(labels.missingHelp)}</p><p>${link(site.base + 'wiki/', labels.toWiki)}</p><p>${link('/', labels.toHome)}</p>` }, true);
  await writeFile(path.join(root,'404.html'),notFound);
  await writeFile(path.join(temp,'404.html'),notFound);
  await writeFile(path.join(root,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.filter(p=>!p.unlisted).map(p=>'<url><loc>'+canonical(p.path)+'</loc></url>').join('')}</urlset>\n`);
  await writeFile(path.join(root,'feed.xml'),feed());
  await writeFile(path.join(root,'robots.txt'),`User-agent: *\nAllow: /\n\nSitemap: ${domain}sitemap.xml\n`);
  await rm(output,{recursive:true,force:true});
  await rename(temp,output);
} finally {
  await rm(temp,{recursive:true,force:true});
}
console.log(`Built ${pages.length} official pages in ${output}`);
