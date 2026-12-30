/** data/services.json + page/ 로 home/index.html 과 소개 장이 따로 없는 앱의 장 (home/at/) 을 만듦. `npm run build` */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { LOOKS } from '../page/looks.mjs';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const json = (v) => JSON.stringify(v).replaceAll('</', '<\\/');

export function render() {
  const { services } = JSON.parse(read('../../../data/services.json'));
  const { icons, marks } = JSON.parse(read('../page/marks.json'));
  const all = [...services.filter((s) => !s.mine), ...services.filter((s) => s.mine)].map(({ folder, ...s }) => {
    if (!LOOKS[s.id] || !marks[s.id]) throw new Error(`${s.id}: page/looks.mjs 와 page/marks.json 에 한 칸씩 필요`);
    return { ...s, ...LOOKS[s.id], mark: marks[s.id] };
  });
  const shown = all.filter((s) => !s.mine);
  const [first] = shown;
  const fill = {
    description: shown.map((s) => s.name).join(', '),
    bg: first.bg,
    fg: first.fg,
    count: String(shown.length),
    'first.id': first.id,
    'first.url': first.url,
    'first.art': first.art,
    'first.title': first.title || first.name,
    'first.line': first.line,
    rows: shown.map((s) => `<li><a href="${s.url}">${s.mark}<em>${s.name}</em></a></li>`).join('\n'),
    icons: json({ open: icons.open }),
    data: json(all),
    ...Object.fromEntries(Object.entries(icons).map(([k, v]) => [`icon.${k}`, v])),
  };
  return read('../page/page.html').replace(/\{\{([\w.]+)\}\}/g, (_, k) => {
    if (!(k in fill)) throw new Error(`빈칸 ${k}`);
    return fill[k];
  });
}

/** 받는 것이 전부인 앱. go 는 받는 자리, note 는 깔기 전에 알 것 */
export const APPS = {
  launcher: { id: 'karmo-launcher', go: '/download', note: 'Windows' },
  maid: { id: 'karmo-maid', go: 'https://launcher.mascari4615.com/', note: 'Karmo Launcher에서 받기. Windows, Node.js' },
};

/** 첫 화면에서 그 서비스를 고른 모습 그대로 한 장 */
export function renderApp(host) {
  const { id, go, note } = APPS[host];
  const { services } = JSON.parse(read('../../../data/services.json'));
  const { icons } = JSON.parse(read('../page/marks.json'));
  const s = services.find((x) => x.id === id);
  const look = LOOKS[id];
  const css = /<style>([\s\S]*?)<\/style>/.exec(read('../page/page.html'))[1];
  const fill = { name: s.name, line: s.line, url: s.url, bg: look.bg, fg: look.fg, art: look.art, title: look.title || s.name, css, go, note, ...Object.fromEntries(Object.entries(icons).map(([k, v]) => [`icon.${k}`, v])) };
  return read('../page/one.html').replace(/\{\{([\w.]+)\}\}/g, (_, k) => {
    if (!(k in fill)) throw new Error(`빈칸 ${k}`);
    return fill[k];
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  fs.writeFileSync(new URL('../home/index.html', import.meta.url), render());
  for (const host of Object.keys(APPS)) {
    fs.mkdirSync(new URL(`../home/at/${host}/`, import.meta.url), { recursive: true });
    fs.writeFileSync(new URL(`../home/at/${host}/index.html`, import.meta.url), renderApp(host));
  }
}
