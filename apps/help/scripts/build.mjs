/**
 * 고객센터 (help.mascari4615.com) 굽기. 원본 src/pages/*.html 조각 + src/site.json -> dist/
 * - 조각 첫 줄 주석: <!-- doc: <id> --> (정책 문서, 판과 시행일 줄을 붙임) 또는 <!-- page: <제목> -->
 * - {{blank:<key>}} 는 site.json values 의 값으로. 값이 없으면 노란 빈칸 표시
 * - {{doc-meta}} 는 판과 시행일 줄
 * - --release: 빈칸이 하나라도 남으면 실패 (공개 배포 전 관문)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const out = path.join(root, 'dist');
const site = JSON.parse(fs.readFileSync(path.join(src, 'site.json'), 'utf8'));
const values = site.values ?? {};
const release = process.argv.includes('--release');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function listPages(dir, base = '') {
  const files = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = path.posix.join(base, ent.name);
    if (ent.isDirectory()) files.push(...listPages(path.join(dir, ent.name), rel));
    else if (ent.name.endsWith('.html')) files.push(rel);
  }
  return files.sort();
}

/** pages 안 경로 -> 주소. index.html -> /, terms.html -> /terms/, services/karmogg.html -> /services/karmogg/ */
export function urlOf(rel) {
  const bare = rel.replace(/\.html$/, '');
  return bare === 'index' ? '/' : `/${bare}/`;
}

const NAV = [['/terms/', '이용약관'], ['/privacy/', '개인정보처리방침'], ['/services/', '서비스별 부록'], ['/contact/', '문의']];

const missing = new Set();
function fill(body, docId) {
  return body
    .replace(/\{\{doc-meta\}\}/g, () => {
      const doc = site.docs[docId];
      if (!doc) throw new Error(`doc-meta 를 쓴 장에 doc id 가 없다: ${docId}`);
      return `<p class="meta">판 ${esc(doc.version)}, 시행일 {{blank:effective-date}}, <a href="/history/">변경 기록</a></p>`;
    })
    .replace(/\{\{blank:([a-z0-9-]+)\}\}/g, (_, key) => {
      if (!(key in site.blanks)) throw new Error(`site.json blanks 에 없는 빈칸: ${key}`);
      const v = values[key];
      if (v) return esc(v);
      missing.add(key);
      return `<span class="blank" data-blank="${key}">[정할 값: ${esc(site.blanks[key])}]</span>`;
    });
}

function page(rel) {
  const raw = fs.readFileSync(path.join(src, 'pages', rel), 'utf8');
  const head = /^<!--\s*(doc|page):\s*(.+?)\s*-->\s*\n/.exec(raw);
  if (!head) throw new Error(`${rel}: 첫 줄 <!-- doc: id --> 또는 <!-- page: 제목 --> 이 없다`);
  const [kind, arg] = [head[1], head[2]];
  const docId = kind === 'doc' ? arg : null;
  const title = docId ? site.docs[docId]?.title : arg;
  if (!title) throw new Error(`${rel}: site.json docs 에 없는 문서 ${arg}`);
  const url = urlOf(rel);
  // 두 번 채움: doc-meta 가 넣은 빈칸까지 처리
  const body = fill(fill(raw.slice(head[0].length), docId), docId);
  const nav = NAV.map(([href, name]) => `<a class="k-sub" href="${href}"${url.startsWith(href) ? ' aria-current="page"' : ''}>${name}</a>`).join('');
  const full = url === '/' ? site.name : `${title} | ${site.name}`;
  return { url, html: `<!doctype html>
<html lang="ko" class="k"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(full)}</title>
<meta name="description" content="${esc(site.name)}: ${esc(title)}">
<link rel="canonical" href="${site.origin}${url}">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="/karmo.css">
<link rel="stylesheet" href="/help.css">
</head><body>
<div class="bar"><header><a class="home" href="/">${esc(site.name)}</a><nav>${nav}</nav></header></div>
<main>
${body.trim()}
</main>
<footer>이 문서는 <a href="/history/">변경 기록</a>에 판과 시행일을 남깁니다.</footer>
</body></html>
` };
}

export function build() {
  fs.rmSync(out, { recursive: true, force: true });
  missing.clear();
  const urls = [];
  for (const rel of listPages(path.join(src, 'pages'))) {
    const { url, html } = page(rel);
    const file = path.join(out, url, 'index.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html);
    urls.push(url);
  }
  for (const f of ['karmo.css', 'help.css']) fs.copyFileSync(path.join(src, f), path.join(out, f));
  fs.writeFileSync(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${site.origin}/sitemap.xml\n`);
  fs.writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${site.origin}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
  return { urls, missing: [...missing].sort() };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { urls, missing: left } = build();
  console.log(`[help] ${urls.length} 장 -> dist/`);
  if (left.length) {
    console.log(`[help] 남은 빈칸 ${left.length}: ${left.map((k) => `${k} (${site.blanks[k]})`).join(', ')}`);
    if (release) { console.error('[help] --release: 빈칸이 남아 공개 배포를 멈춘다. src/site.json values 를 채운다'); process.exit(1); }
  }
}
