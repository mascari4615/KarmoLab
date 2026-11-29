import { cp, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, icon } from './home.mjs';
import { buildNews } from './news.mjs';
import { buildWiki } from './wiki.mjs';

const source = path.dirname(fileURLToPath(import.meta.url));
const app = path.dirname(source);
const output = path.join(app, 'dist-official');
const site = 'https://wm.mascari4615.com/official/';
const domain = new URL('/', site).href;
const canonical = relative => relative ? site + relative : domain;
const sections = [
  ['home', '', '홈'], ['news', 'news/', '공지사항'], ['updates', 'updates/', '업데이트'],
  ['wiki', 'wiki/', '게임 위키'], ['download', 'download/', '다운로드'],
];

function escape(value) {
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
}
function brand() {
  return '<a class="brand" href="/" aria-label="마녀: 귀찮아! 공식 홈"><img src="/official/assets/tree-icon.webp" width="32" height="32" alt=""><span class="wordmark" lang="en">Witch: Mendokusai!</span></a>';
}
function header(section, route) {
  const links = sections.map(([id, dest, name]) => {
    const state = section === id ? ` aria-current="${dest === route ? 'page' : 'location'}"` : '';
    return `<a href="${dest ? '/official/'+dest : '/'}"${state}>${id === 'download' ? icon('download', 16) : ''}${name}</a>`;
  }).join('');
  return `<header class="masthead"><div>${brand()}<nav class="primary-nav" aria-label="주 메뉴">${links}</nav></div></header>`;
}
function footer() {
  return `<footer class="site-foot"><div>${brand()}<nav aria-label="관련 사이트"><a href="/play/">웹 세계 입장</a><a href="/atlas/">세계 지도</a><a href="https://github.com/mascari4615/Witch-Mendokusai/releases">공개 릴리스 ${icon('open',14)}</a></nav></div></footer>`;
}

function document(page, errorPage = false) {
  const title = page.section === 'home' ? '마녀: 귀찮아! | 공식 사이트' : page.title + ' | 마녀: 귀찮아!';
  const href = canonical(page.path);
  const extraStyle = page.section === 'wiki' ? 'wiki' : ['news','updates','download'].includes(page.section) ? 'news' : null;
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title><meta name="description" content="${escape(page.description)}">
${errorPage ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${href}"><meta property="og:url" content="${href}">`}
<meta property="og:type" content="${page.path.split('/').filter(Boolean).length > 1 ? 'article':'website'}"><meta property="og:locale" content="ko_KR"><meta property="og:site_name" content="마녀: 귀찮아!"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(page.description)}"><meta property="og:image" content="${site}assets/yawn-night-1440.webp">
<link rel="icon" href="/official/assets/favicon.png"><meta name="theme-color" content="#faf8f3">
<link rel="stylesheet" href="/official/site.css">${extraStyle ? `<link rel="stylesheet" href="/official/${extraStyle}.css">` : ''}
${page.section === 'home' ? '<script src="/official/site.js" defer></script>':''}${page.path === 'wiki/' ? '<script src="/official/wiki.js" defer></script>':''}
</head><body class="${page.section === 'home' ? 'front' : 'inner'}"><a class="skip" href="#main">본문으로</a>${header(page.section,page.path)}<main id="main">${page.body}</main>${footer()}</body></html>\n`;
}

const pages = [home(), ...buildNews(), ...buildWiki()];
const paths = new Set();
const temp = await mkdtemp(path.join(app, '.official-build-'));
try {
  const root = path.join(temp, 'official');
  await mkdir(root);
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
  const notFound = document({path:'',section:'',title:'페이지를 찾을 수 없습니다',description:'공식 사이트의 홈과 게임 위키로 이동합니다.',body:'<section class="error-page"><h1>페이지를 찾을 수 없습니다</h1><p>주소가 바뀌었거나 존재하지 않는 문서입니다.</p><a class="primary" href="/">홈으로</a> <a class="text-link" href="/official/wiki/">위키 열기</a></section>'},true);
  await writeFile(path.join(root,'404.html'),notFound);
  await writeFile(path.join(temp,'404.html'),notFound);
  await writeFile(path.join(root,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map(p=>'<url><loc>'+canonical(p.path)+'</loc></url>').join('')}</urlset>\n`);
  await rm(output,{recursive:true,force:true});
  await rename(temp,output);
} finally {
  await rm(temp,{recursive:true,force:true});
}
console.log(`Built ${pages.length} official pages in ${output}`);
