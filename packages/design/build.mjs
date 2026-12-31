/**
 * `npm run build`: tokens.json 과 src/ 의 부품으로 dist/ 를 만듦
 * - karmo.css: 웹과 프로그램. 뿌리에 class="k" 와 data-size
 * - karmo.uss: 유니티 UI Toolkit. 뿌리에 class="k". 크기는 1920x1080 기준. 흐림은 유니티에 없어 반투명까지만
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

/** 앱마다 제 폴더의 파일만 싣거나 배포하므로 두는 사본 */
export const COPIES = ['maple-room/public/css', 'karmolab/css', 'karmo-launcher/ui', 'karmo-files/src', 'site-router/home', 'help/src', 'portfolio/src'].map((d) => `../../apps/${d}/karmo.css`);

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
export const tokens = JSON.parse(read('tokens.json'));
const HEAD = '/* 생성물. 고칠 곳은 packages/design 의 tokens.json 과 src/, 그다음 `npm run build` */\n';

/** `red0` 을 24색 안의 값으로 */
export const at = (key) => {
  const [, row, i] = key.match(/^([a-z]+)(\d)$/);
  return tokens.palette[row][i];
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = ([a, b, t]) => `#${rgb(at(a)).map((v, i) => Math.round(v + (rgb(at(b))[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
const each = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));

/** 부품이 쓰는 색. 모두 24색에서 나옴 */
export const colors = {
  ...each(tokens.role, at),
  ...each(tokens.mix, mix),
  ...each(tokens.glass, ([key, a]) => `rgba(${rgb(at(key)).join(', ')}, ${a})`),
};
const palette = Object.fromEntries(Object.entries(tokens.palette).flatMap(([row, c]) => c.map((v, i) => [row + i, v])));
const lines = (o, unit = '') => Object.entries(o).map(([k, v]) => `  --k-${k}: ${v}${unit};`).join('\n');

export function css() {
  return [
    `${HEAD}.k {\n${lines({ ...palette, ...colors })}\n${lines(tokens.motion, 'ms')}\n}`,
    ...Object.entries(tokens.size).map(([k, v]) => `${k === 'web' ? '.k, ' : ''}.k[data-size=${k}] {\n${lines(v, 'px')}\n}`),
    '',
    read('src/parts.css'),
  ].join('\n');
}

export function uss() {
  const { blur, ...size } = tokens.size.game;
  return [
    `${HEAD}.k {\n${lines({ ...palette, ...colors })}\n${lines(size, 'px')}\n${lines(each(tokens.motion, (v) => v / 1000), 's')}\n  color: var(--k-ink);\n}`,
    '',
    read('src/parts.uss'),
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  fs.writeFileSync(new URL('dist/karmo.css', import.meta.url), css());
  fs.writeFileSync(new URL('dist/karmo.uss', import.meta.url), uss());
  for (const to of COPIES) fs.writeFileSync(new URL(to, import.meta.url), css());
}
