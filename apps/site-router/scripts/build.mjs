/** data/services.json + page/ 로 home/index.html 을 만듦. `npm run build` */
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
    rows: shown.map((s) => `<li><a href="${s.url}"${s.unlisted ? ' rel="nofollow"' : ''}>${s.mark}<em>${s.name}</em></a></li>`).join('\n'),
    icons: json({ open: icons.open, get: icons.get }),
    data: json(all),
    ...Object.fromEntries(Object.entries(icons).map(([k, v]) => [`icon.${k}`, v])),
  };
  return read('../page/page.html').replace(/\{\{([\w.]+)\}\}/g, (_, k) => {
    if (!(k in fill)) throw new Error(`빈칸 ${k}`);
    return fill[k];
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) fs.writeFileSync(new URL('../home/index.html', import.meta.url), render());
