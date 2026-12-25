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
    /** 그 주소에 그림이 있나. 없는 그림에도 200 과 첫 장을 주는 곳이 있어 종류로 봄. 두 번 물어도 답이 없으면 모름 (null) */
    image: async (url) => {
      for (let i = 0; i < 2; i++)
        try {
          const r = await fetch(url, {
            headers: { 'user-agent': 'mirae-calendar/1.0' },
            signal: AbortSignal.timeout(15e3),
          });
          // 머리글만 봄. HEAD 로 물으면 배너를 줄여 주는 서버가 줄이기 전 크기를 답함
          r.body?.cancel().catch(() => {});
          if (r.status >= 500) continue;
          // 512KB 넘는 것은 화면 쪽 서버가 안 받음
          return r.ok && !(+r.headers.get('content-length') > 512 * 1024) && /^image\/(png|jpeg|webp|gif)/.test(r.headers.get('content-type') ?? '');
        } catch {
          // 접속 실패. 한 번 더
        }
      return null;
    },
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
