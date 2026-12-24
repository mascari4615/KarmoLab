/**
 * 「나다운 숫자」 와 「언제 끊나」 의 재료 (순수 함수). 롤과 롤토체스가 같이 씀
 * - 판마다 잰 값 (판 기록의 y) -> 사람마다 평균과 흩어진 정도. 누가 다른지는 화면 (public/js/style-view.js) 이 보이는 친구끼리 견줌
 * - 앉은 자리: 앞 판이 끝나고 다음 판을 시작할 때까지가 SIT_GAP 안이면 같은 자리. 아직 앉아 있을 수 있는 마지막 자리는 안 셈
 */
/** 이만큼 모여야 말함. 우리 방 기록을 반으로 갈라도 순서가 그대로이던 판 수 (30) 보다 조금 아래 */
export const STYLE_LEAST = 20;
export const SIT_GAP = 90 * 60_000;

/** [평균, 표준편차, 판 수]. 잴 수 없는 값이면 null */
export type Stat = [number, number, number] | null;
export interface Style {
  n: number;
  v: Stat[];
}

const round = (x: number): number => Math.round(x * 1000) / 1000;

/** 칸마다 평균. 판마다 못 잰 칸 (null) 은 그 칸에서만 뺌 */
export function styleOf(games: Array<Array<number | null>>): Style {
  const width = Math.max(0, ...games.map((g) => g.length));
  return {
    n: games.length,
    v: Array.from({ length: width }, (_, i): Stat => {
      const list = games.flatMap((g) => (g[i] == null ? [] : [g[i]!]));
      if (list.length < STYLE_LEAST) return null;
      const mean = list.reduce((a, b) => a + b, 0) / list.length;
      return [round(mean), round(Math.sqrt(list.reduce((a, b) => a + (b - mean) ** 2, 0) / (list.length - 1))), list.length];
    }),
  };
}

export interface Quits {
  /** 앉은 자리 수와 그 판 수 */
  sits: number;
  games: number;
  /** 가장 길게 앉은 판 수 */
  most: number;
  /** 이긴 판 수와 그 뒤에 끊은 수, 진 판 수와 그 뒤에 끊은 수 */
  won: [number, number];
  lost: [number, number];
}

/** games = at 끝난 시각, ms 판 길이. 이기고 짐을 가릴 수 없는 판은 w null (자리에는 셈) */
export function quitsOf(games: Array<{ at: number; ms: number; w: boolean | null }>, now: number): Quits | null {
  const list = [...games].sort((a, b) => a.at - b.at);
  const sits: Array<typeof list> = [];
  for (const g of list) {
    const last = sits.at(-1);
    if (last && g.at - g.ms - last.at(-1)!.at <= SIT_GAP) last.push(g);
    else sits.push([g]);
  }
  if (sits.length && now - sits.at(-1)!.at(-1)!.at <= SIT_GAP) sits.pop();
  // 받은 기록의 맨 앞 자리는 앞이 잘렸을 수 있음
  sits.shift();
  const n = sits.reduce((a, s) => a + s.length, 0);
  if (n < STYLE_LEAST) return null;
  const count = (win: boolean): [number, number] => [sits.flat().filter((g) => g.w === win).length, sits.filter((s) => s.at(-1)!.w === win).length];
  return { sits: sits.length, games: n, most: Math.max(...sits.map((s) => s.length)), won: count(true), lost: count(false) };
}
