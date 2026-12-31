/**
 * `npm run build`
 * - home/index.html: data/services.json 의 서비스마다 그림 한 칸
 * - home/at/maid/magic/: packages/karmo-maid/assets 의 마법 엔진과 마법 사본
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SCENES } from '../../newyear/src/scenes.mjs';

const at = (p) => new URL(p, import.meta.url);
const read = (p) => fs.readFileSync(at(p), 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** 그림 대신 시계인 칸. 빈 값은 새해까지 남은 시간, now 는 지금 시각 */
const CLOCKS = { newyear: '', 'karmo-dash': ' data-now' };
/** Arrivederci 칸은 그 사이트가 처음 까는 장면을 흐리게. 그림을 복사하지 않고 유튜브의 것을 부름 */
const scene = SCENES[0];
const SCENE = `<img class="scene" src="https://i.ytimg.com/vi/${scene.videoId}/hq${scene.still || 'default'}.jpg" alt="">`;
/** 스토어가 둘이면 고르는 단추 둘. 그림을 누르면 지금 쓰는 브라우저의 스토어로 */
const stores = (s) => [['chrome', 'Chrome', s.url], ['edge', 'Edge', s.edge]].map(([id, name, to]) => `<a href="${esc(to)}" class="k-pill k-quiet" title="${name} 에 추가"><img src="/img/${id}.svg" alt="" width="18" height="18">${name}</a>`).join('');
const row = (s) => {
  const pic = s.id in CLOCKS
    ? `<div class="shot clock" aria-hidden="true">${s.id === 'newyear' ? SCENE : ''}<time${CLOCKS[s.id]}></time></div>`
    : `<img class="shot" src="/img/s-${s.id === 'karmolab-bot' ? 'bot' : s.id}.webp" alt="" width="800" height="500">`;
  return `<li${s.front ? '' : ' data-dev'}><a href="${esc(s.url)}" title="${esc(s.line)}"${s.edge ? ` data-edge="${esc(s.edge)}"` : ''}>${pic}<h2>${esc(s.name)}</h2></a>${s.edge ? `<div class="stores">${stores(s)}</div>` : ''}</li>`;
};

export function render() {
  const { services } = JSON.parse(read('../../../data/services.json'));
  const shown = services.filter((s) => s.front);
  const fill = {
    description: esc(shown.map((s) => s.name).join(', ')),
    rows: shown.map(row).join('\n'),
    dev: JSON.stringify(services.filter((s) => !s.front).map(row).join('')).replaceAll('</', '<\\/'),
  };
  return read('../page/home.html').replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (!(k in fill)) throw new Error(`빈칸 ${k}`);
    return fill[k];
  });
}

const MAID = '../../../packages/karmo-maid/assets/';
export const MAGIC = {
  'runtime.js': `${MAID}spell-runtime.js`,
  'frame.html': `${MAID}magic-frame.html`,
  'cat.js': `${MAID}spells/고양이가 창을 거니는 마법.js`,
  'snow.js': `${MAID}spells/창 위에 눈이 쌓이는 마법.js`,
  'ghost.js': `${MAID}spells/졸린 유령이 둥둥 뜨는 마법.js`,
  'owl.js': `${MAID}spells/부엉이가 시간 알려 주는 마법.js`,
  'plane.js': `${MAID}spells/종이비행기가 창에 앉는 마법.js`,
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  fs.writeFileSync(at('../home/index.html'), render());
  fs.mkdirSync(at('../home/at/maid/magic/'), { recursive: true });
  for (const [name, from] of Object.entries(MAGIC)) fs.writeFileSync(at(`../home/at/maid/magic/${name}`), read(encodeURI(from)));
}
