// node todo.mjs: 지금 AI 나 사람이 채우면 좋아지는 것을 급한 차례로. 한 줄에 하나씩 JSON. 떠 있는 자료에서 뽑으므로 파일은 안 바꿈
import path from 'node:path';
import { day, diff } from './core/time.mjs';
const said = (x) => x.names.map((n) => n.text).join(', ') || x.note || x.id;
/** live: 떠 있는 data.json, games: run.mjs 의 games(). what 은 할 일의 갈래, AGENTS.md 의 표와 같은 이름 */
export function todo(live, games, now) {
  const today = day(now),
    code = Object.fromEntries(games),
    out = live.todo.map((t) => ({ what: 'alarm', game: t.game, id: t.id, text: t.text, src: t.src }));
  for (const [game, g] of Object.entries(live.games)) {
    const look = code[game]?.notices ?? g.home,
      put = (what, x, text) => out.push({ what, game, id: x.id, kind: x.kind, names: said(x), start: x.start, text, look }),
      left = (x) => diff(x.start, today);
    for (const x of g.items) {
      if (!x.names.length) put('unnamed', x, '이름이 아직 없음. 공식 발표가 났으면 names');
      else if (!x.sure && left(x) <= 21 && left(x) >= 0 && code[game]?.official) put('confirm', x, `${left(x)}일 뒤로 예측. 공식 발표가 났으면 start, end, src, quote`);
      else if (x.names.some((n) => n.temp) && left(x) <= 45) put('naming', x, '임시 이름. 공식 한국 이름이 나왔으면 names');
      if (x.kind !== 'battle' && !x.art && !x.names.some((n) => n.img) && left(x) <= 45) put('picture', x, `그림이 없음. 공식 그림이 ${(code[game]?.pics ?? []).join(' ')} 아래에 있으면 art`);
    }
    const last = g.items.at(-1);
    if (!last || left(last) < 21) out.push({ what: 'thin', game, text: `앞으로 알려진 일정이 ${last ? `${left(last)}일 뒤까지` : '없음'}. 새 공지를 찾아 items 에`, look });
  }
  const order = ['alarm', 'confirm', 'thin', 'unnamed', 'naming', 'picture'];
  return out.sort((a, b) => order.indexOf(a.what) - order.indexOf(b.what) || (a.start ?? '').localeCompare(b.start ?? ''));
}
if (path.basename(process.argv[1] ?? '') === 'todo.mjs') {
  const { load } = await import('./core/get.mjs');
  const { games } = await import('./run.mjs'),
    L = todo(JSON.parse(await load('https://mirae.mascari4615.com/data.json')), await games(), Date.now());
  for (const t of L) console.log(JSON.stringify(t));
  if (!L.length) console.log('할 것 없음');
}
