// 화면에 낼 그림 고르기. 후보 가운데 앞에서부터 실제로 있는 것 하나. 그림을 못 받아도 일정은 그대로 나감
/** games: 화면에 낼 자료. 답이 없던 그림은 있는 것으로 봄: 정말 없으면 화면이 그 자리를 치움 */
export async function pics(games, image) {
  const items = Object.values(games).flatMap((g) => g.items),
    known = new Map(),
    ask = [...new Set(items.flatMap((x) => [x.art, x.logo, ...x.names.map((n) => n.img)]).flat())].filter(Boolean);
  const work = async () => {
    for (let u; (u = ask.shift()); ) known.set(u, (await image(u)) ?? true);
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
