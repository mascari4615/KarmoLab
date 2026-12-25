// 받은 원본을 하나씩 망가뜨려 넣고, 화면이 지켜지거나 알림이 나가는지 셈. "그대로 통과" 가 하나라도 있으면 구멍
// 쓰는 법: node measure/mutate.mjs ba ak ef        (SHOW=1 이면 한 줄씩)
import { getter } from './cache.mjs';
import { receive, show } from '../core/build.mjs';
import { ms } from '../core/time.mjs';
const now = Date.parse(process.env.NOW ?? new Date().toISOString()),
  ids = process.argv.slice(2),
  base = getter();
const face = (items) => items.map((x) => [x.id, x.start, x.end, x.names.map((n) => n.text)].join()).join('|');
const isObject = (o) => o && typeof o === 'object' && !Array.isArray(o),
  mapObject = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));
/** 목록이 모두 빔 */
const hollow = (o, d = 0) =>
  Array.isArray(o)
    ? []
    : isObject(o)
      ? d > 2
        ? {}
        : mapObject(o, (v) => (v && typeof v === 'object' ? hollow(v, d + 1) : v))
      : o;
/** 번호로 찾는 표 (열쇠 20개 넘는 객체) 만 빔 */
const bare = (o, d = 0) => (!isObject(o) ? o : Object.keys(o).length > 20 ? {} : d > 1 ? o : mapObject(o, (v) => bare(v, d + 1)));
const later = (t, h) => (!t || t.length === 10 ? t : new Date(ms(t) + (h + 9) * 36e5).toISOString().slice(0, 16) + '+09:00');
const BENDS = {
  '절반만 남음': (L) => L.filter((_, i) => i % 2),
  '뒤 절반이 없음': (L) => L.slice(0, L.length >> 1),
  '9시간 밀림': (L) => L.map((x) => ({ ...x, start: later(x.start, 9), end: later(x.end, 9) })),
  '시작과 끝이 뒤바뀜': (L) => L.map((x) => (x.end ? { ...x, start: x.end, end: x.start } : x)),
  '번호가 모두 바뀜': (L) => L.map((x) => ({ ...x, id: 'z' + x.id })),
};
let caught = 0;
const slipped = [];
for (const id of ids) {
  const game = (await import(`../games/${id}/game.mjs`)).default,
    urls = new Set(),
    note = async (u, body) => (await body, urls.add(u), body), // 없는 주소는 안 셈
    seen = { text: (u) => note(u, base.text(u)), json: (u) => note(u, base.json(u)) };
  if (!game.read) throw new Error(`${id} 는 손으로 적은 것뿐이라 망가뜨릴 원본이 없음`);
  const old = receive(game, await game.read(seen, now), null, now),
    was = face(show(game, old, {}, now).items);
  const attempt = async (name, get, bend = (g) => g) => {
    let why;
    try {
      const s = show(game, receive(game, bend(await game.read(get, now)), old, now), {}, now);
      if (s.todo.length) why = `알림 ${s.todo.length}건`;
      else if (face(s.items) === was) why = '화면이 그대로';
    } catch (e) {
      why = '막음: ' + e.message.slice(0, 70);
    }
    if (why) caught++;
    else slipped.push(`${game.short} ${name}`);
    if (process.env.SHOW) console.log(game.short, name, '=>', why ?? '!! 그대로 통과');
  };
  const swap = (url, f) => ({
    text: async (u) => (u === url ? f(await base.text(u)) : base.text(u)),
    json: async (u) => (u === url ? JSON.parse(f(await base.text(u))) : base.json(u)),
  });
  for (const url of urls) {
    const name = url.replace(/^https:\/\/[^/]+\//, '').slice(-46),
      body = await base.text(url);
    await attempt(
      `안내 화면이 옴 ${name}`,
      swap(url, () => '<!doctype html><title>Just a moment</title>'),
    );
    if (!/^[[{]/.test(body.trim())) continue;
    const j = JSON.parse(body);
    for (const [how, f] of [
      ['목록이 빔', hollow],
      ['사전이 빔', bare],
    ]) {
      const t = JSON.stringify(f(j));
      if (t !== JSON.stringify(j))
        await attempt(
          `${how} ${name}`,
          swap(url, () => t),
        );
    }
    if (body.length < 5e6)
      await attempt(
        `잘려서 옴 ${name}`,
        swap(url, (s) => s.slice(0, s.length >> 1)),
      );
  }
  for (const [name, f] of Object.entries(BENDS))
    for (const side of ['items', 'ahead'])
      if (game.leadName || side === 'items')
        await attempt(`${name} (${side === 'items' ? '한국' : game.leadName})`, base, (g) => ({ ...g, [side]: f(g[side]) }));
}
console.log(ids.join(' '), '망가뜨린 것', caught + slipped.length, '지켜지거나 알려진 것', caught, '그대로 통과', slipped.length);
for (const s of slipped) console.log('  통과:', s);
process.exitCode = slipped.length ? 1 : 0;
