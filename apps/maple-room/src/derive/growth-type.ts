/**
 * 네 글자 성장 유형 (3차 C25, Spotify Listening Personality). 글자 넷을 붙여 16유형과 한 줄 풀이.
 * - S 꾸준 / B 몰아: 하루 증가 변동계수 (표준편차 / 평균) 가 1 이하면 S
 * - H 사냥 / G 스펙: 방 안 순위 백분위로 사냥 (기간 증가, 레벨 무게 단위, quadrant.ts x) 이 스펙 (전투력 상승률, quadrant.ts y) 보다 같거나 앞서면 H. 전투력 기록이 없으면 H
 * - W 주중 / E 주말: 주말 (토, 일) 하루 평균이 주중 하루 평균보다 크면 E. 한쪽 날이 없으면 W
 * - T 함께 / A 혼자: 내가 오른 날 다른 사람이 같이 오른 비율이 아무 날의 같은 비율 이상이면 T. 함께 잰 사람이 없으면 A
 * - 실제 하루 (spot-days.ts) 7일부터. 백분위는 판정된 사람끼리 (한 명이면 0.5)
 * 순수 함수
 */
import type { DerivedRoom } from './exp.ts';
import { exactDays, type GainDay } from './spot-days.ts';
import { quadrant } from './quadrant.ts';

export const TYPE_RULES = { minDays: 7, steadyCv: 1 } as const;

export const TYPE_LETTERS = {
  S: '꾸준', B: '몰아', H: '사냥', G: '스펙', W: '주중', E: '주말', T: '함께', A: '혼자',
} as const;

/** 16유형 이름과 한 줄 (글자 순서 S|B, H|G, W|E, T|A) */
export const TYPE_NAMES: Record<string, { name: string; line: string }> = {
  SHWT: { name: '출근 도장 사냥꾼', line: '평일마다 같이 사냥터에 출근해요' },
  SHWA: { name: '혼자 걷는 장인', line: '평일 저녁 조용히 자기 몫을 채워요' },
  SHET: { name: '주말 원정대장', line: '주말마다 친구들과 꾸준히 달려요' },
  SHEA: { name: '주말 수행자', line: '주말에 혼자 묵묵히 경험치를 쌓아요' },
  SGWT: { name: '같이 크는 대장장이', line: '평일마다 스펙을 다듬고 친구들과 함께 올라요' },
  SGWA: { name: '조용한 세공사', line: '평일에 혼자 장비를 한 칸씩 다듬어요' },
  SGET: { name: '주말 강화 동아리', line: '주말이면 다 같이 스펙을 올려요' },
  SGEA: { name: '주말 공방 주인', line: '주말에 혼자 공방에 틀어박혀요' },
  BHWT: { name: '평일 번개 사냥단', line: '평일에 친구들과 한 번에 몰아쳐요' },
  BHWA: { name: '평일 기습꾼', line: '조용하다가 평일 하루에 크게 터뜨려요' },
  BHET: { name: '주말 폭주 원정대', line: '주말에 다 같이 한꺼번에 달려요' },
  BHEA: { name: '주말 한방러', line: '주말 하루에 몰아서 크게 올려요' },
  BGWT: { name: '평일 강화 파티', line: '평일 어느 날 다 같이 스펙을 확 올려요' },
  BGWA: { name: '평일 한탕 세공사', line: '가끔 평일에 혼자 장비를 크게 바꿔요' },
  BGET: { name: '주말 강화 축제단', line: '주말에 친구들과 스펙을 몰아 올려요' },
  BGEA: { name: '주말 한탕 장인', line: '주말 하루 혼자 스펙을 크게 올려요' },
};

function cv(days: GainDay[]): number {
  const xs = days.map((x) => Number(x.gain));
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  if (m <= 0) return Infinity;
  const v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length;
  return Math.sqrt(v) / m;
}

const mean = (xs: GainDay[]) => (xs.length ? xs.reduce((a, x) => a + Number(x.gain), 0) / xs.length : null);

/** 순위 백분위 (0 = 꼴찌, 1 = 1등, 같은 값은 같은 자리, 한 명이면 0.5) */
function pctRank(vals: Map<string, number>): Map<string, number> {
  const all = [...vals.values()];
  const out = new Map<string, number>();
  for (const [id, v] of vals) out.set(id, all.length < 2 ? 0.5 : all.filter((x) => x < v).length / (all.length - 1));
  return out;
}

export function growthType(room: DerivedRoom, from: string, to: string = room.today) {
  const per = new Map(room.tracks.map((tr) => [tr.id, exactDays(tr, from, to, true)]));
  const ok = room.tracks.filter((tr) => per.get(tr.id)!.length >= TYPE_RULES.minDays).map((tr) => tr.id);
  const q = quadrant(room, from, to);
  const hunt = pctRank(new Map(q.points.filter((p) => ok.includes(p.id)).map((p) => [p.id, p.x])));
  const gear = pctRank(new Map(q.points.filter((p) => ok.includes(p.id)).map((p) => [p.id, p.y])));
  const grewOn = new Map(room.tracks.map((tr) => [tr.id, new Map(per.get(tr.id)!.map((x) => [x.d, x.gain > 0n]))]));
  const members = room.tracks.map((tr) => {
    const days = per.get(tr.id)!;
    if (!ok.includes(tr.id)) return { id: tr.id, ready: false as const, need: `실제 기록 ${TYPE_RULES.minDays}일부터 (지금 ${days.length}일)` };
    const c = cv(days);
    const s = c <= TYPE_RULES.steadyCv ? 'S' : 'B';
    const h = !gear.has(tr.id) || hunt.get(tr.id)! >= gear.get(tr.id)! ? 'H' : 'G';
    const wk = mean(days.filter((x) => x.wd >= 1 && x.wd <= 5));
    const we = mean(days.filter((x) => x.wd === 0 || x.wd === 6));
    const w = wk != null && we != null && we > wk * 1.15 ? 'E' : 'W';
    // 다른 사람이 같이 오른 비율: 내가 오른 날 대 잰 모든 날
    let mine = 0, mineN = 0, any = 0, anyN = 0;
    for (const x of days) {
      const others = room.tracks.filter((o) => o.id !== tr.id).map((o) => grewOn.get(o.id)!.get(x.d)).filter((v): v is boolean => v != null);
      if (!others.length) continue;
      const share = others.filter(Boolean).length / others.length;
      any += share; anyN++;
      if (x.gain > 0n) { mine += share; mineN++; }
    }
    const together = mineN ? mine / mineN : null;
    const base = anyN ? any / anyN : null;
    const t = together != null && base != null && together >= base ? 'T' : 'A';
    const code = s + h + w + t;
    const pct = (x: number | null) => (x == null ? null : Math.round(x * 100));
    return {
      id: tr.id,
      ready: true as const,
      code,
      ...TYPE_NAMES[code],
      why: [
        s === 'S' ? `하루 증가 기복이 작음 (변동 ${Math.round(c * 100) / 100})` : `하루 증가 기복이 큼 (변동 ${Number.isFinite(c) ? Math.round(c * 100) / 100 : '큼'})`,
        !gear.has(tr.id) ? '전투력 기록이 없어 사냥으로 봄' : h === 'H' ? '방 안에서 경험치 순위가 스펙 순위보다 앞' : '방 안에서 스펙 순위가 경험치 순위보다 앞',
        wk == null || we == null ? '주중이나 주말 기록이 없어 주중으로 봄' : w === 'E' ? '주말 하루 평균이 주중의 1.15배 넘음' : '주중이 주말 이상이거나 비슷',
        together == null || base == null ? '같이 잰 사람이 없어 혼자로 봄' : t === 'T' ? `내가 오른 날 ${pct(together)}% 가 같이 오름 (평소 ${pct(base)}%)` : `내가 오른 날 ${pct(together)}% 만 같이 오름 (평소 ${pct(base)}%)`,
      ],
    };
  });
  return { from, to, ready: ok.length > 0, letters: TYPE_LETTERS, members };
}
