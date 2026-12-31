/**
 * `npm run build`: tokens.json 과 src/ 의 부품으로 dist/ 를 만듦
 * - karmo.css: 웹과 프로그램. 뿌리에 class="k" 와 data-size, data-surface, data-corner
 * - karmo.uss: 유니티 UI Toolkit. 뿌리에 class="k". 크기는 세로 1080 기준
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
export const tokens = JSON.parse(read('tokens.json'));
const HEAD = '/* 생성물. 고칠 곳은 packages/design 의 tokens.json 과 src/, 그다음 `npm run build` */\n';
const vars = (o, unit = '') => Object.entries(o).map(([k, v]) => `--k-${k}: ${v}${unit};`).join(' ');

export function css() {
  const { surface, size, corner, motion } = tokens;
  const pair = Object.keys(surface.light).map((k) => `--k-${k}: light-dark(${surface.light[k]}, ${surface.dark[k]});`).join(' ');
  return [
    HEAD,
    `.k { color-scheme: light dark; ${pair} --k-fill: var(--k-ink); --k-on-fill: var(--k-bg); }`,
    ':root[data-theme=light] .k:not([data-surface]), .k[data-surface=light] { color-scheme: light; }',
    ':root[data-theme=dark] .k:not([data-surface]), .k[data-surface=dark] { color-scheme: dark; }',
    `.k[data-surface=scene] { color-scheme: dark; ${vars(surface.scene)} }`,
    ...Object.entries(size).map(([k, v]) => `${k === 'web' ? '.k, ' : ''}.k[data-size=${k}] { ${vars(v, 'px')} }`),
    `.k { --k-r-small: ${corner.small}px; --k-r-large: ${corner.large}px; --k-cut: ${corner.cut}px; ${Object.entries(motion).map(([k, v]) => `--k-${k}: ${v}ms;`).join(' ')} }`,
    `.k[data-size=program] { --k-cut: 12px; }`,
    '',
    read('src/parts.css'),
  ].join('\n');
}

export function uss() {
  const { surface, size, motion } = tokens;
  const game = tokens.products['Witch-Mendokusai'].fill.scene;
  const lines = (o, unit = '') => Object.entries(o).map(([k, v]) => `    --k-${k}: ${v}${unit};`);
  return [
    HEAD + '.k {',
    ...lines(surface.scene),
    `    --k-fill: ${game[0]};`,
    `    --k-on-fill: ${game[1]};`,
    ...lines(size.game, 'px'),
    ...Object.entries(motion).map(([k, v]) => `    --k-${k}: ${v / 1000}s;`),
    '    color: var(--k-ink);',
    '}',
    '',
    read('src/parts.uss'),
  ].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  fs.writeFileSync(new URL('dist/karmo.css', import.meta.url), css());
  fs.writeFileSync(new URL('dist/karmo.uss', import.meta.url), uss());
}
