// 화면에 낼 그림 고르기. 후보 가운데 앞에서부터 실제로 있는 것 하나. 그림을 못 받아도 일정은 그대로 나감
/** games: 화면에 낼 자료, live: 지금 떠 있는 자료. 이번에 접속이 안 된 그림은 거기 있었으면 있는 것으로 봄 */
export async function pics(games, live, image) {
  const items = Object.values(games).flatMap((g) => g.items),
    held = (g) => (g?.items ?? []).flatMap((x) => [x.art, x.logo, ...x.names.map((n) => n.img)]),
    was = new Set(Object.values(live?.games ?? {}).flatMap(held)),
    known = new Map(),
    ask = [...new Set(items.flatMap((x) => [x.art, x.logo, ...x.names.map((n) => n.img)]).flat())].filter(Boolean);
  const work = async () => {
    for (let u; (u = ask.shift()); ) known.set(u, (await image(u)) ?? was.has(u));
  };
  await Promise.all(Array.from({ length: 6 }, work));
  // 이름은 기록과 같은 객체라 새로 만듦
  const pick = (v) => [v].flat().find((u) => known.get(u)),
    put = (o, k) => {
      const { [k]: v, ...rest } = o,
        u = pick(v);
      return u ? { ...rest, [k]: u } : rest;
    };
  for (const g of Object.values(games))
    g.items = g.items.map((x) => put(put({ ...x, names: x.names.map((n) => put(n, 'img')) }, 'art'), 'logo'));
  return `그림 ${[...known.values()].filter(Boolean).length}장, 없는 후보 ${[...known.values()].filter((v) => !v).length}장`;
}
