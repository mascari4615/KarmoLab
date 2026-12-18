/**
 * 방 오늘의 운세와 적중 (B4). 재미용. 별점은 날짜와 멤버 공개 id 로 정한 결정적 난수.
 * - 세 줄: 강화 (스타포스), 옵션 (잠재, 에디셔널), 드롭. 드롭은 기록으로 볼 수 없어 그날 사냥 성장으로 판정
 * - 적중 판정은 그날 값이 확정된 뒤 (다음 날 화면): 장비 소식 종류와 결투 하루 점수 (duel.ts)
 *   별 4~5 = 좋은 날 예언, 1~2 = 나쁜 날, 3 = 보통. 그날 그 일이 없으면 (강화 안 함) 그 줄은 판정 없음
 *   강화: star_up 좋음, star_down 과 destroy_suspect 나쁨
 *   옵션: pot_grade_up, add_grade_up 좋음, pot_reset, add_reset (등급 그대로 재설정) 나쁨
 *   드롭: 하루 점수 120 이상 좋음, 60 미만 나쁨, 그 사이 보통
 * - 판정한 줄 중 맞은 줄이 과반이면 「운세 적중」, 아니면 「운세 빗나감」
 */
import { addDays } from './common.ts';
import { dayOf, type DerivedRoom } from './exp.ts';
import { dayScore, duelBase } from './duel.ts';

export const FORTUNE_LINES = [
  { key: 'enhance', label: '강화' },
  { key: 'option', label: '옵션' },
  { key: 'drop', label: '드롭' },
] as const;

export type FortuneKey = (typeof FORTUNE_LINES)[number]['key'];

const PHRASES = {
  high: ['오늘은 뭘 해도 되는 날', '주문서가 손에 붙는 날', '사냥터가 넓어 보이는 날', '한 번만 더 눌러 봐도 되는 날'],
  mid: ['평소처럼 하면 평소만큼', '무리하지 않으면 손해 없는 날', '숙제부터 끝내면 마음이 편한 날', '조용히 쌓이는 날'],
  low: ['오늘 강화는 내일의 나에게', '창고 정리하기 좋은 날', '보스보다 휴식이 이득인 날', '버튼 누르기 전에 한 번 더 생각할 날'],
};

/** FNV-1a 32비트 */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32. 같은 시드면 같은 수열 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Fortune {
  d: string;
  memberId: string;
  stars: Record<FortuneKey, number>;
  /** 0~100 */
  total: number;
  phrase: string;
}

export function fortuneOf(memberId: string, d: string): Fortune {
  const r = rng(hash32(`${memberId}|${d}`));
  const star = () => 1 + Math.floor(r() * 5);
  const stars = { enhance: star(), option: star(), drop: star() };
  const sum = stars.enhance + stars.option + stars.drop;
  const total = Math.round(((sum - 3) / 12) * 100);
  const pool = total >= 67 ? PHRASES.high : total >= 34 ? PHRASES.mid : PHRASES.low;
  return { d, memberId, stars, total, phrase: pool[Math.floor(r() * pool.length)] };
}

type Sign = 1 | 0 | -1;
const predicted = (stars: number): Sign => (stars >= 4 ? 1 : stars <= 2 ? -1 : 0);

export const GOOD_KINDS: Record<'enhance' | 'option', string[]> = { enhance: ['star_up'], option: ['pot_grade_up', 'add_grade_up'] };
export const BAD_KINDS: Record<'enhance' | 'option', string[]> = { enhance: ['star_down', 'destroy_suspect'], option: ['pot_reset', 'add_reset'] };

export interface Evidence {
  /** 그날 결투 하루 점수. 기록 없으면 null */
  score: number | null;
  /** 그날 장비 소식 종류 */
  kinds: string[];
}

export type LineVerdict = 'hit' | 'miss' | 'skip';

export interface Judgement {
  lines: Record<FortuneKey, LineVerdict>;
  /** hit = 적중, miss = 빗나감, none = 판정할 일이 없었음 */
  overall: 'hit' | 'miss' | 'none';
  hits: number;
  judged: number;
}

function equipSign(kind: 'enhance' | 'option', kinds: string[]): Sign | null {
  const good = kinds.some((k) => GOOD_KINDS[kind].includes(k));
  const bad = kinds.some((k) => BAD_KINDS[kind].includes(k));
  if (!good && !bad) return null;
  if (good && bad) return 0;
  return good ? 1 : -1;
}

function dropSign(score: number | null): Sign | null {
  if (score == null) return null;
  return score >= 120 ? 1 : score < 60 ? -1 : 0;
}

export function judge(f: Fortune, ev: Evidence): Judgement {
  const outcome: Record<FortuneKey, Sign | null> = { enhance: equipSign('enhance', ev.kinds), option: equipSign('option', ev.kinds), drop: dropSign(ev.score) };
  const lines = {} as Record<FortuneKey, LineVerdict>;
  let hits = 0;
  let judged = 0;
  for (const { key } of FORTUNE_LINES) {
    const o = outcome[key];
    if (o == null) {
      lines[key] = 'skip';
      continue;
    }
    judged++;
    const ok = o === predicted(f.stars[key]);
    if (ok) hits++;
    lines[key] = ok ? 'hit' : 'miss';
  }
  const overall = judged === 0 ? 'none' : hits * 2 > judged ? 'hit' : 'miss';
  return { lines, overall, hits, judged };
}

export interface FortuneBoard {
  today: string;
  /** 판정하는 어제 날짜 */
  yesterdayDate: string;
  /** 오늘 운세 (판정은 내일) */
  todays: Fortune[];
  /**
   * 어제 운세와 판정. 어제 기록이 없는 멤버는 빠짐.
   * pending = 어제 점이 아직 실시간 값 (매일 수집이 어제 확정값과 장비를 받기 전). 판정이 뒤집힐 수 있어 판정 대기로 보임
   */
  yesterday: Array<Fortune & { judgement: Judgement; pending: boolean }>;
}

/** equip = 장비 소식 (d, memberId, kind) */
export function fortuneBoard(room: DerivedRoom, equip: Array<{ d: string; memberId: string; kind: string }>, today: string = room.today): FortuneBoard {
  const y = addDays(today, -1);
  const yesterday: FortuneBoard['yesterday'] = [];
  for (const tr of room.tracks) {
    const p = dayOf(tr, y);
    // 어제 실제 기록이 있어야 판정 (보간으로 메운 날, 가상 출발점은 아님)
    if (!p || p.virtual || p.filled) continue;
    const f = fortuneOf(tr.id, y);
    const score = dayScore(tr, y, duelBase(tr, y, room));
    const kinds = equip.filter((e) => e.memberId === tr.id && e.d === y).map((e) => e.kind);
    yesterday.push({ ...f, judgement: judge(f, { score, kinds }), pending: p.live });
  }
  return { today, yesterdayDate: y, todays: room.tracks.map((tr) => fortuneOf(tr.id, today)), yesterday };
}
