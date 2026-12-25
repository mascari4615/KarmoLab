// 화면에 낼 그림 고르기. 게임이 적은 폴더 (pics) 에서 온 것만, 후보 가운데 앞에서부터 실제로 있는 것 하나. 그림을 못 받아도 일정은 그대로 나감
const STORE = /^https:\/\/is\d-ssl\.mzstatic\.com\/image\/thumb\//;
/** 게임 아이콘. 앱 장터에 물어 그때그때의 것을 씀. 못 물으면 떠 있던 것 */
export async function icons(games, live, get, country = 'kr') {
  const ids = Object.values(games).flatMap((g) => g.app ?? []);
  let found = [];
  if (ids.length)
    try {
      found = (await get.json(`https://itunes.apple.com/lookup?id=${ids.join(',')}&country=${country}`)).results;
    } catch {
      // 아이콘은 없어도 되는 것
    }
  for (const [id, g] of Object.entries(games)) {
    const url = found.find((r) => r.trackId === g.app)?.artworkUrl512?.replace(/\/512x512bb\.\w+$/, '/128x128bb.webp');
    g.icon = STORE.test(url ?? '') ? url : live?.games?.[id]?.icon;
    delete g.app;
  }
}
/** 답이 없던 그림은 있는 것으로 봄: 정말 없으면 화면이 그 자리를 치움 */
export async function pics(data, image, live) {
  const known = new Map(),
    refs = (x) => [x.art, x.logo, ...x.names.map((n) => n.img)].flat().filter(Boolean),
    ask = new Set(),
    away = {};
  for (const [id, g] of Object.entries(data.games))
    for (const u of g.items.flatMap(refs))
      if ((g.pics ?? []).some((p) => u.startsWith(p))) ask.add(u);
      else (away[id] ??= new Set()).add(new URL('.', u).href);
  for (const [game, L] of Object.entries(away)) data.todo.push({ game, id: 'pics', text: `pics 에 없는 곳의 그림이라 뺌: ${[...L].join(' ')}`, since: live?.todo?.find((t) => t.game === game && t.id === 'pics')?.since ?? data.at });
  const queue = [...ask],
    work = async () => {
      for (let u; (u = queue.shift()); ) known.set(u, (await image(u)) ?? true);
    };
  await Promise.all(Array.from({ length: 6 }, work));
  // 이름은 기록과 같은 객체라 새로 만듦
  const put = (o, k) => {
    const { [k]: v, ...rest } = o,
      u = [v].flat().find((u) => known.get(u));
    return u ? { ...rest, [k]: u } : rest;
  };
  for (const g of Object.values(data.games))
    g.items = g.items.map((x) => put(put({ ...x, names: x.names.map((n) => put(n, 'img')) }, 'art'), 'logo'));
  const have = [...known.values()].filter(Boolean).length;
  return `그림 ${have}장, 없는 후보 ${known.size - have}장`;
}
