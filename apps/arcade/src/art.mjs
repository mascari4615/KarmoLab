/** 그림 조각 불러오기. 게임마다 쓰는 것만 그때 부름. 폰에는 작은 그림 (art/s) */
const dir = matchMedia('(max-width: 450px), (max-height: 450px)').matches ? 'art/s' : 'art';
const got = new Map();
export function art(n) {
  let i = got.get(n);
  if (!i) {
    i = new Image();
    let left = 2; // 못 받으면 두 번 더
    i.onerror = () => { if (left > 0) setTimeout(() => { i.src = `${dir}/${n}.webp?${left}`; }, 1500 / left--); };
    i.src = `${dir}/${n}.webp`;
    got.set(n, i);
  }
  return i;
}
export const ready = (n) => art(n).complete && art(n).naturalWidth > 0;
export const load = (list) => Promise.all(list.map((n) => art(n).decode().catch(() => {})));
