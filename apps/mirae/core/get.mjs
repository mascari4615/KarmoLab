// 받기. 30초 제한, 세 번까지, 같은 주소는 한 번만. 막는 화면이 오면 돌아가지 않고 실패로 둠
import fs from 'node:fs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** 세 번까지. 없는 주소 (404) 는 다시 물어도 같음 */
export async function load(url) {
  for (let i = 1; ; i++)
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'mirae-calendar/1.0' }, signal: AbortSignal.timeout(30e3) });
      if (!r.ok) throw Object.assign(new Error(`${r.status}`), { last: r.status === 404 });
      return await r.text();
    } catch (e) {
      if (i === 3 || e.last) throw Object.assign(new Error(`접속 실패: ${e.message} ${url}`, { cause: e }), { net: true });
      await wait(2000 * i);
    }
}
/** dir: 받은 것을 남겨 다시 쓰는 폴더. 읽는 법을 고치며 여러 번 돌릴 때 원본에 또 묻지 않게 */
export function getter(dir) {
  const seen = new Map();
  const once = async (url) => {
    const f =
      dir &&
      `${dir}/${encodeURI(url)
        .replace(/[^\w.=-]+/g, '_')
        .slice(-200)}`;
    if (f && fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
    const s = await load(url);
    if (f) (fs.mkdirSync(dir, { recursive: true }), fs.writeFileSync(f, s));
    return s;
  };
  const text = (url) => seen.get(url) ?? seen.set(url, once(url)).get(url);
  return {
    text,
    json: async (url) => {
      const s = await text(url);
      try {
        return JSON.parse(s);
      } catch {
        throw new Error(`JSON 이 아님: ${url} ${s.slice(0, 60)}`);
      }
    },
  };
}
