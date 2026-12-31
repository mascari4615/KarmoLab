/**
 * `npm run build`: tokens.json 과 src/ 의 부품으로 dist/ 를 만듦
 * - karmo.css: 웹과 프로그램. 뿌리에 class="k" 와 data-size, data-surface, 하늘은 --k-sky
 * - karmo.uss: 유니티 UI Toolkit. 뿌리에 class="k". 크기는 세로 1080 기준
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
export const tokens = JSON.parse(read('tokens.json'));
const HEAD = '/* 생성물. 고칠 곳은 packages/design 의 tokens.json 과 src/, 그다음 `npm run build` */\n';
const vars = (o, unit = '') => Object.entries(o).map(([k, v]) => `--k-${k}: ${v}${unit};`).join(' ');

export function css() {
  const { surface, size, cut, motion } = tokens;
  const face = (k) => `--k-fill: var(--k-strong); --k-on-fill: var(--k-on-strong); color-scheme: ${k === 'day' ? 'light' : 'dark'}; ${vars(surface[k])}`;
  return [
    HEAD,
    `.k { ${face('day')} }`,
    `@media (prefers-color-scheme: dark) { :root:not([data-theme=light]) .k:not([data-surface]) { ${face('night')} } }`,
    `:root[data-theme=dark] .k:not([data-surface]) { ${face('night')} }`,
    ...Object.keys(surface).map((k) => `.k[data-surface=${k}] { ${face(k)} }`),
    ...Object.entries(size).map(([k, v]) => `${k === 'web' ? '.k, ' : ''}.k[data-size=${k}] { ${vars(v, 'px')} --k-cut: ${cut[k]}px; }`),
    `.k { ${Object.entries(motion).map(([k, v]) => `--k-${k}: ${v}ms;`).join(' ')} }`,
    '',
    read('src/parts.css'),
  ].join('\n');
}

export function uss() {
  const { surface, size, motion } = tokens;
  const [fill, on] = tokens.products['Witch-Mendokusai'].fill;
  const lines = (o, unit = '') => Object.entries(o).map(([k, v]) => `    --k-${k}: ${v}${unit};`);
  return [
    HEAD + '.k {',
    ...lines(surface.scene),
    `    --k-fill: ${fill};`,
    `    --k-on-fill: ${on};`,
    ...lines(size.game, 'px'),
    ...Object.entries(motion).map(([k, v]) => `    --k-${k}: ${v / 1000}s;`),
    '    color: var(--k-ink);',
    '}',
    '',
    read('src/parts.uss'),
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  fs.writeFileSync(new URL('dist/karmo.css', import.meta.url), css());
  fs.writeFileSync(new URL('dist/karmo.uss', import.meta.url), uss());
}
