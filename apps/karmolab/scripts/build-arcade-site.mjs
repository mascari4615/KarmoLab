/**
 * 오락실 (arcade.mascari4615.com) 짓기 (memo change.karmotoys)
 *
 * 오락실은 배포가 하나 (Worker `karmo-arcade`), 코드는 두 자리
 *  - `apps/arcade` 첫 화면과 파티게임. 묶지 않고 그대로 나감
 *  - 여기 `src/widgets/arcade/` 보드, 카드, 기록 게임. 첫 화면에서 고른 다음에 받음. KarmoLab 셸은 안 실음
 *
 *   node scripts/build-arcade-site.mjs            묶음을 짓고 `apps/arcade/dist` 까지
 *   node scripts/build-arcade-site.mjs --bundles  묶음만. 저장소를 그대로 내주는 서버로 보는 검사와 개발
 *
 * 나가는 주소는 저장소 자리와 같음 (`/apps/karmolab/arcade/games/*.js`). 그래서 묶음만 지으면
 * `/apps/arcade/src/index.html` 이 그대로 돎
 */
import * as esbuild from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_BASE } from './lib/site-base.mjs';
import { arcadeCss } from './lib/arcade-css.mjs';
import { trysteroReadyRetry } from './lib/trystero-ready-retry.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const repo = join(root, '../..');
const SITE = 'https://arcade.mascari4615.com';
const THREE = '/packages/3d/vendor/three.module.min.js';
const read = (path) => readFileSync(join(root, path), 'utf8');
const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const commit = process.env.GITHUB_SHA || (() => {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch { return 'unknown'; }
})();

/* ── 묶음 ── */
const common = {
  absWorkingDir: root,
  bundle: true,
  minify: true,
  plugins: [trysteroReadyRetry],
  platform: 'browser',
  target: ['es2020'],
  loader: { '.css': 'text' },
  define: {
    __KARMOLAB_BUILD__: JSON.stringify(stamp),
    __KARMOLAB_APP_BASE__: JSON.stringify(APP_BASE),
    __KARMOLAB_COMMIT__: JSON.stringify(commit)
  },
  logLevel: 'warning'
};
const piece = (contents, outfile, more = {}) =>
  esbuild.build({ ...common, format: 'iife', stdin: { contents, resolveDir: root, loader: 'ts' }, outfile: join(root, outfile), ...more });

/* 게임 하나가 파일 하나. 누른 게임만 받음 (TASK-KL-242 쪼개기). 표는 catalog.ts 에서 구움 (gen-arcade-catalog.mjs) */
const table = JSON.parse(read('src/widgets/arcade/chunks.generated.json'));
const jobs = [
  ...['arcade-lobby', 'arcade-app', 'account'].map((name) =>
    esbuild.build({ ...common, format: 'iife', entryPoints: [`src/${name}.ts`], outfile: join(root, `js/${name}.js`) })),
  /* P2P (trystero) 는 방을 열 때만. 55KB (`arcade/net-loader.ts`) */
  piece(`import { connect } from './src/widgets/arcade/net';\nwindow.__ARCADE_NET = { connect };\n`, 'arcade/net.js')
];
for (const g of table) {
  jobs.push(piece(
    `import { ${g.defVar} } from './src/widgets/arcade/games/${g.chunk}';\n` +
    `import { ${g.viewVar} } from './src/widgets/arcade/games/${g.view}';\n` +
    `(window.__ARCADE_GAMES ??= {})[${JSON.stringify(g.id)}] = { def: ${g.defVar}, view: ${g.viewVar} };\n`,
    `arcade/games/${g.chunk}.js`));
  /* 입체 화면은 따로. 3D 로 볼 때만. three 는 받아 둔 것을 주소로 불러 판마다 다시 안 받음 (three-vendor.d.ts). 그래서 ESM */
  if (g.d3) jobs.push(piece(
    `import { view3d } from './src/widgets/arcade/games/${g.chunk}-view3d';\n` +
    `(window.__ARCADE_VIEWS3D ??= {})[${JSON.stringify(g.id)}] = view3d;\n`,
    `arcade/games3d/${g.chunk}.js`,
    { external: [THREE], format: 'esm' }));
}
await Promise.all(jobs);
writeFileSync(join(root, 'arcade/host.css'), arcadeCss([read('css/toolbox.css'), read('css/tools.css')]) + read('css/fonts.css'), 'utf8');
/* 말 묶음 `js/i18n/<언어>/<묶음>.js` */
execFileSync(process.execPath, [join(root, 'scripts/build-i18n.mjs'), '--emit-only'], { cwd: root, stdio: 'inherit' });
console.log(`[arcade-site] 게임 ${table.length}개, 입체 ${table.filter((g) => g.d3).length}개`);
if (process.argv.includes('--bundles')) process.exit(0);

/* ── 나갈 폴더 ── */
const src = join(repo, 'apps/arcade/src');
const dist = join(repo, 'apps/arcade/dist');
rmSync(dist, { recursive: true, force: true });
cpSync(src, dist, { recursive: true });
rmSync(join(dist, 'lobby.css')); // 첫 화면 묶음에 들어감 (arcade-lobby.ts)
/** 저장소 자리 그대로. 부르는 주소가 글자로 드러난 것만 */
const put = (path) => {
  const from = join(repo, path);
  if (!existsSync(from)) throw new Error(`[arcade-site] 없다: ${path}`);
  mkdirSync(dirname(join(dist, path)), { recursive: true });
  cpSync(from, join(dist, path), { recursive: true });
};
const app = (path) => put(`apps/karmolab/${path}`);
/* 판들이 부르는 말 묶음. 늘면 여기도 (arcade-site.test.mjs 가 봄) */
export const NAMESPACES = ['arcade', 'account', 'packs', 'resultcard', 'sharedpacks'];
['js/arcade-lobby.js', 'js/arcade-app.js', 'js/account.js', 'arcade', 'fonts', 'data/daily',
  /* 다음 배포가 오늘 문제를 지키려고 읽음 (lib/daily-pool.mjs) */
  'src/core/word-pool.generated.ts', 'src/core/type-pool.generated.ts'].forEach(app);
for (const code of readdirSync(join(root, 'js/i18n'))) {
  if (!statSync(join(root, 'js/i18n', code)).isDirectory()) continue;
  for (const ns of NAMESPACES) if (existsSync(join(root, `js/i18n/${code}/${ns}.js`))) app(`js/i18n/${code}/${ns}.js`);
}
put(THREE.slice(1));

/* 게임마다 한 장 (`/gomoku/`). 검색과 링크 미리보기가 게임의 이름과 그림을 봄. 열면 그 게임의 상세 */
const words = JSON.parse(read('i18n/ko/arcade.json'));
const cards = [...read('src/widgets/arcade/catalog-meta.generated.ts').matchAll(/\{ id: '([a-z0-9-]+)',[^}]*?seats: \[(\d+), (\d+)\]/g)]
  .map(([, id, min, max]) => ({ id, min: Number(min), max: Number(max) }));
if (cards.length !== table.length) throw new Error(`[arcade-site] 명패 ${cards.length}개, 조각 ${table.length}개. 명패 모양이 바뀌었나`);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const front = readFileSync(join(src, 'index.html'), 'utf8');
const page = (dir, html) => {
  if (existsSync(join(dist, dir))) throw new Error(`[arcade-site] ${dir} 자리에 이미 파일이 있다`);
  mkdirSync(join(dist, dir));
  writeFileSync(join(dist, dir, 'index.html'), html);
};
const swap = (html, from, to) => {
  if (!from.test(html)) throw new Error(`[arcade-site] 첫 화면에서 못 찾음: ${from}`);
  return html.replace(from, () => to);
};
const meta = (html, key, value) => swap(html, new RegExp(`(<meta (?:name|property)="${key}" content=")[^"]*"`), `<meta ${key.startsWith('og:') ? 'property' : 'name'}="${key}" content="${esc(value)}"`);
for (const g of cards) {
  const name = words[`arcade.game.${g.id}.name`];
  const people = g.max === 1 ? '혼자 하는 게임' : `${g.min === g.max ? g.min : `${g.min}~${g.max}`}명. 혼자서도 여럿이서도, 빈 자리는 봇이 앉음`;
  const line = `${name}. ${words[`arcade.game.${g.id}.desc`]}. ${people}`;
  const url = `${SITE}/${g.id}/`;
  const image = `img/og/arcade-${g.id}.jpg`;
  let html = swap(front, /<html lang="ko">/, `<html lang="ko" data-home="/" data-game="${g.id}">`);
  html = swap(html, /<meta charset="utf-8">/, '<meta charset="utf-8">\n<base href="/">');
  html = swap(html, /<title>[^<]*<\/title>/, `<title>${esc(name)}, 오락실</title>\n<link rel="canonical" href="${url}">`);
  html = meta(html, 'description', line);
  html = meta(html, 'og:title', `${name}, 오락실`);
  html = meta(html, 'og:description', line);
  html = meta(html, 'og:url', url);
  if (existsSync(join(root, image))) {
    app(image);
    html = meta(html, 'og:image', `${SITE}/apps/karmolab/${image}`);
  }
  html = swap(html, /<\/head>/, `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'VideoGame',
    name,
    description: line,
    url,
    inLanguage: 'ko',
    applicationCategory: 'GameApplication',
    numberOfPlayers: { '@type': 'QuantitativeValue', minValue: g.min, maxValue: g.max },
    isPartOf: { '@type': 'WebApplication', name: '오락실', url: `${SITE}/` },
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' }
  })}</script>\n</head>`);
  page(g.id, html);
}
/* 다른 말로 하던 사람의 자리. 판은 그 말로, 파티게임은 한국어뿐 */
for (const code of ['en', 'ja']) {
  let html = swap(front, /<html lang="ko">/, `<html lang="${code}" data-home="/${code}/">`);
  html = swap(html, /<meta charset="utf-8">/, `<meta charset="utf-8">\n<base href="/">\n<link rel="canonical" href="${SITE}/">`);
  page(code, html);
}
const today = new Date().toISOString().slice(0, 10);
writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
  ['', ...cards.map((g) => `${g.id}/`)].map((p) => `<url><loc>${SITE}/${p}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
writeFileSync(join(dist, 'build.json'), JSON.stringify({ commit, stamp }) + '\n');
console.log(`[arcade-site] 게임 장 ${cards.length}개 → apps/arcade/dist`);
