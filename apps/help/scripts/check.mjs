/**
 * 고객센터 시험: 굽기 뒤 안쪽 링크의 대상 장 존재, 정책 문서마다 판과 시행일 줄, 플랫폼 고지문
 * 실행: node scripts/check.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const site = JSON.parse(fs.readFileSync(path.join(root, 'src', 'site.json'), 'utf8'));
const { urls, missing } = build();
const fails = [];

const exists = (href) => {
  const clean = href.split('#')[0];
  const file = clean.endsWith('/') ? path.join(dist, clean, 'index.html') : path.join(dist, clean);
  return fs.existsSync(file);
};

for (const url of urls) {
  const html = fs.readFileSync(path.join(dist, url, 'index.html'), 'utf8');
  for (const [, href] of html.matchAll(/href="(\/[^"]*)"/g)) if (!exists(href)) fails.push(`${url}: 없는 장으로 가는 링크 ${href}`);
  if (/\{\{/.test(html)) fails.push(`${url}: 안 바뀐 자리표시 {{ 가 남음`);
}
const docUrls = { terms: '/terms/', privacy: '/privacy/', karmogg: '/services/karmogg/', extension: '/services/extension/' };
for (const [id, url] of Object.entries(docUrls)) {
  if (!site.docs[id]) fails.push(`site.json docs 에 ${id} 없음`);
  const file = path.join(dist, url, 'index.html');
  if (!fs.existsSync(file)) { fails.push(`${url} 장이 없음`); continue; }
  const html = fs.readFileSync(file, 'utf8');
  if (!html.includes('class="meta"') || !html.includes('시행일')) fails.push(`${url}: 판과 시행일 줄이 없음`);
}
const history = fs.readFileSync(path.join(dist, 'history', 'index.html'), 'utf8');
for (const url of Object.values(docUrls)) if (!history.includes(`href="${url}"`)) fails.push(`변경 기록에 ${url} 줄이 없음`);

// 플랫폼 고지문: 라이엇 일반 정책과 넥슨 약관 6조 4항
const kgg = fs.readFileSync(path.join(dist, 'services', 'karmogg', 'index.html'), 'utf8');
for (const must of ['Data based on NEXON Open API', "isn't endorsed by Riot Games"]) if (!kgg.includes(must)) fails.push(`KarmoGG 부록에 고지문 없음: ${must}`);
const ext = fs.readFileSync(path.join(dist, 'services', 'extension', 'index.html'), 'utf8');
if (!ext.includes('Limited Use')) fails.push('확장 부록에 Chrome 제한적 사용 문장 없음');

// 색은 디자인 정본 (karmo.css) 과 소개 장이 쓰는 밝은 화면 줄 그대로
const css = fs.readFileSync(path.join(dist, 'help.css'), 'utf8');
const light = (s) => /\/\* 밝은 화면: [\s\S]*?\/\* 밝은 화면 끝 \*\//.exec(s)?.[0];
if (!light(css) || light(css) !== light(fs.readFileSync(path.join(root, '../site-router/home/canon.css'), 'utf8'))) fails.push('help.css 의 밝은 화면 줄이 site-router/home/canon.css 와 다름');

console.log(`[help] 장 ${urls.length}, 남은 빈칸 ${missing.length} (${missing.join(', ') || '없음'})`);
if (fails.length) { for (const f of fails) console.error(`  X ${f}`); process.exit(1); }
console.log('[help] 시험 통과');
