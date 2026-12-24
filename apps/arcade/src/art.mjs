/** 그림 조각 불러오기. 게임마다 쓰는 것만 그때 부름 */
const got = new Map();
export function art(n) {
  let i = got.get(n);
  if (!i) {
    i = new Image();
    i.src = `art/${n}.webp`;
    got.set(n, i);
  }
  return i;
}
export const ready = (n) => art(n).complete && art(n).naturalWidth > 0;
export const load = (list) => Promise.all(list.map((n) => art(n).decode().catch(() => {})));
