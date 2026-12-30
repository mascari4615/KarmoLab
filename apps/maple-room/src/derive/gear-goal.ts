/**
 * 챌섭 그마 최소 세팅과 견주기 (순수 함수). 화면은 public/js/challengers-friends.js, 시험 gear-goal.test.ts.
 * - 기준: 브하 영상 S55FSuqwcjk 의 12:06 「그랜드마스터 세팅」 화면과 11단계 순서 (public/js/challengers-items.js STEPS 와 같은 번호)
 * - 저장한 옵션 원문으로 판정. 요약 문구 (potLabels) 는 문턱 아래 값을 안 남겨 못 씀
 * - 에디 1.5줄 = 영상 5:07 의 셋: 주스탯 2% 와 공 10, 공 11 과 공 10, 주스탯 6%
 * - 제논과 데몬어벤져는 주스탯이 하나가 아니라 % 대신 등급과 유효 줄 수만 봄
 * - 넥슨 응답에 없어 안 보는 것: 펫 (8단계), 특수 반지 레벨, 주문서가 몇 붙었는지
 */
import { inferJob, type Grade, type JobInfo, type NormEquipment, type NormItem, type OptionLine } from './items.ts';

/** 한 칸. pot, add = [화면 글, 기준을 넘었나], 볼 것이 없으면 null. star = [별, 목표] (목표 0 = 안 봄) */
export interface GoalCell {
  k: string;
  name: string | null;
  star: [number, number];
  grade: Grade | null;
  pot: [string, boolean] | null;
  addGrade: Grade | null;
  add: [string, boolean] | null;
  /** 추가옵션 급 (영상 계산: 주스탯 1, 올스탯 1% 10, 공 1 3). 모르면 null */
  flame: number | null;
  /** 바꿔 껴야 할 것 (해방 전 무기, 다른 하트, 별 한계가 목표보다 낮은 장비, 빈 칸) */
  need: string;
  ok: boolean;
}
export interface GearGoal {
  d: string;
  cells: GoalCell[];
  done: number;
  /** 영상 순서에서 아직 안 끝난 첫 단계 (1~11). 다 끝났으면 0 */
  step: number;
  /** 도전자의 방어구 가운데 22성 */
  armor: [number, number];
}

const RANK: Record<string, number> = { '레어': 1, '에픽': 2, '유니크': 3, '레전드리': 4 };
const atLeast = (g: Grade | null, want: Grade) => (RANK[g ?? ''] ?? 0) >= RANK[want]!;
const sumOf = (lines: OptionLine[], stat: string, unit: string) => lines.reduce((s, l) => s + (l.stat === stat && l.unit === unit && !l.perLevel ? l.value : 0), 0);

interface Sums { main: number; atkPct: number; atk: number; boss: number; ied: number; good: number }
const single = (job: JobInfo) => job.main.length === 1 && job.main[0] !== 'HP';

function sums(lines: OptionLine[], job: JobInfo): Sums {
  const mine = single(job) ? sumOf(lines, job.main[0]!, '%') + sumOf(lines, 'ALL', '%') : 0;
  const useful = (l: OptionLine) => (l.unit === '%' && (l.stat === job.atk || l.stat === 'BOSS' || l.stat === 'IED' || l.stat === 'ALL' || l.stat === 'CRIT_DMG' || job.main.includes(l.stat as never))) || (l.unit === '' && l.stat === job.atk);
  return { main: mine, atkPct: sumOf(lines, job.atk, '%'), atk: sumOf(lines, job.atk, ''), boss: sumOf(lines, 'BOSS', '%'), ied: sumOf(lines, 'IED', '%'), good: lines.filter(useful).length };
}

const word = (job: JobInfo) => (job.atk === 'MATT' ? '마' : '공');
const text = (s: Sums, job: JobInfo, weapon: boolean) => {
  const parts = weapon
    ? [s.atkPct && `${word(job)} ${s.atkPct}%`, s.boss && `보공 ${s.boss}%`, s.ied && `방무 ${s.ied}%`]
    : [s.main && `주스탯 ${s.main}%`, s.atk && `${word(job)} ${s.atk}`];
  return parts.filter(Boolean).join(', ') || (s.good ? `유효 ${s.good}줄` : '');
};
/** 에디 1.5줄 (영상 5:07) */
export const oneHalf = (s: Pick<Sums, 'main' | 'atk'>) => s.main >= 6 || (s.main >= 2 && s.atk >= 10) || s.atk >= 21;

const EVENT_RING = /^(이터널 플레임 링|테네브리스 원정대 반지|글로리온 링 : 슈프림|어웨이크 링|어센던트 펄스 링)$/;
const SKILL_RING = /(리스트레인트|컨티뉴어스) 링$/;
const HUNT = /^(어비스 헌터스 링|정령의 펜던트|준비된 정령의 펜던트)$/;
const HEART = /^(플라즈마 하트|컴플리트 언더컨트롤|블랙 하트)$/;
const FREED = /^(제네시스|데스티니) /;
const ARMOR = ['모자', '상의', '하의', '신발', '장갑', '망토', '어깨장식'];

/** 착용 레벨마다 스타포스 한계 */
const starCap = (lv: number) => (lv < 95 ? 5 : lv < 108 ? 8 : lv < 118 ? 10 : lv < 128 ? 15 : lv < 138 ? 20 : 30);

type Check = (s: Sums, it: NormItem) => boolean;
interface Want { star?: number; grade?: Grade; pot?: Check; addGrade?: Grade; add?: Check; name?: [RegExp, string]; weapon?: boolean; get?: string }

export function gearGoal(e: NormEquipment, d: string): GearGoal {
  const items = Object.values(e.current), at = new Map(items.map((it) => [it.slot, it])), job = inferJob(e.cls, items), one = single(job);
  const flameOf = (it: NormItem) => {
    if (!one || !Object.keys(it.flame).length) return null;
    return (it.flame[job.main[0]!.toLowerCase()] ?? 0) + (it.flame.all_stat ?? 0) * 10 + (it.flame[job.atk === 'MATT' ? 'magic_power' : 'attack_power'] ?? 0) * 3;
  };
  const cell = (k: string, it: NormItem | undefined, w: Want): GoalCell => {
    if (!it) return { k, name: null, star: [0, w.star ?? 0], grade: null, pot: null, addGrade: null, add: null, flame: null, need: w.get ?? w.name?.[1] ?? '', ok: false };
    const p = sums(it.pot, job), a = sums(it.add, job), weapon = Boolean(w.weapon);
    // 주스탯이 하나가 아닌 직업은 % 를 못 견주므로 등급과 유효 두 줄
    const potOk = !w.pot || (atLeast(it.potGrade, w.grade ?? '레어') && (one || weapon ? w.pot(p, it) : p.good >= 2));
    const addOk = !w.add || (atLeast(it.addGrade, w.addGrade ?? '레어') && (one || weapon ? w.add(a, it) : a.good >= 2));
    // 별 한계가 목표보다 낮으면 갈아야 하고, 지금 옵션은 새 장비로 안 옮겨 감
    const low = Boolean(w.get && starCap(it.level) < (w.star ?? 0));
    const need = low ? w.get! : w.name && !w.name[0].test(it.name) ? w.name[1] : '', starOk = it.star >= (w.star ?? 0);
    return {
      k, name: it.name, star: [it.star, w.star ?? 0],
      grade: it.potGrade, pot: w.pot ? [text(p, job, weapon), potOk && !low] : null, addGrade: it.addGrade, add: w.add ? [text(a, job, weapon), addOk && !low] : null,
      flame: weapon ? null : flameOf(it), need, ok: starOk && potOk && addOk && !need,
    };
  };
  /** 장신구 기준 */
  const acc: Want = { star: 18, grade: '유니크', pot: (s) => s.main >= 15, addGrade: '에픽', add: oneHalf };
  const ring: Want = { grade: '레전드리', pot: (s) => s.main >= 21, addGrade: '에픽', add: oneHalf };
  const main = (it: NormItem) => sums(it.pot, job).main;
  const rings = items.filter((it) => /^반지\d$/.test(it.slot));
  const events = rings.filter((it) => EVENT_RING.test(it.name)).sort((a, b) => (RANK[b.potGrade ?? ''] ?? 0) - (RANK[a.potGrade ?? ''] ?? 0) || main(b) - main(a));
  const skill = rings.find((it) => SKILL_RING.test(it.name)) ?? items.find((it) => it.slot === '예비 특수 반지');
  const plain = rings.filter((it) => !EVENT_RING.test(it.name) && !SKILL_RING.test(it.name) && !HUNT.test(it.name)).sort((a, b) => b.level - a.level || b.star - a.star);
  const pendants = items.filter((it) => /^펜던트\d?$/.test(it.slot) && !HUNT.test(it.name)).sort((a, b) => Number(/^도미네이터/.test(b.name)) - Number(/^도미네이터/.test(a.name)) || b.star - a.star);
  // 한벌옷이면 하의 칸이 없음
  const armor = ARMOR.filter((k) => k !== '하의' || at.has(k) || at.get('상의')?.part !== '한벌옷');

  const weapon = cell('무기', at.get('무기'), { weapon: true, name: [FREED, '제네시스 해방'], grade: '레전드리', pot: (s) => s.good >= 2, addGrade: '레전드리', add: (s) => s.atkPct >= 12 });
  const sub = cell('보조무기', at.get('보조무기'), { get: '교환 가능한 보조무기', weapon: true, grade: '유니크', pot: (s) => s.good >= 3, addGrade: '에픽', add: (s) => s.atkPct >= 6 });
  const emblem = cell('엠블렘', at.get('엠블렘'), { get: '직업 골드 엠블렘', weapon: true, grade: '유니크', pot: (s) => s.atkPct >= 15, addGrade: '에픽', add: (s) => s.atkPct >= 9 });
  const wear = armor.map((k) => cell(k, at.get(k), { star: 22, get: `도전자의 ${k}` }));
  const face = cell('얼굴장식', at.get('얼굴장식'), { ...acc, get: '트와일라이트 마크' }), eye = cell('눈장식', at.get('눈장식'), { ...acc, get: '파풀라투스 마크' }), ear = cell('귀고리', at.get('귀고리'), { ...acc, get: '에스텔라 이어링' }), belt = cell('벨트', at.get('벨트'), { ...acc, get: '분노한 자쿰의 벨트' });
  const domi = cell('펜던트 1', pendants[0], { ...acc, get: '도미네이터 펜던트' }), daybreak = cell('펜던트 2', pendants[1], { ...acc, get: '데이브레이크 펜던트' }), band = cell('반지', plain[0], { ...acc, get: '여명의 가디언 엔젤 링' });
  const eventCells = [0, 1].map((i) => cell(`이벤트 링 ${i + 1}`, events[i], { ...ring, get: '이벤트 링' }));
  const heart = cell('하트', at.get('기계 심장'), { ...acc, grade: '레전드리', pot: (s) => s.main >= 18, name: [HEART, '플라즈마 하트'] });
  const special = cell('특수 반지', skill, { get: '챌린저스 리스트레인트 링' }), pocket = cell('포켓', at.get('포켓 아이템'), { get: '핑크빛 성배' });
  const cells = [weapon, sub, emblem, ...wear, face, eye, ear, belt, domi, daybreak, band, ...eventCells, heart, { ...special, ok: Boolean(special.name) }, { ...pocket, ok: (at.get('포켓 아이템')?.level ?? 0) >= 140 }];

  // 영상 순서. 처음 맞출 때의 낮은 기준은 단계마다 따로
  const sumsAt = (slot: string) => { const it = at.get(slot); return it ? { it, p: sums(it.pot, job), a: sums(it.add, job) } : null; };
  const E = sumsAt('엠블렘'), S = sumsAt('보조무기'), nice = (c: GoalCell) => c.star[0] >= 17 && Boolean(c.pot?.[1]) && Boolean(c.add?.[1]);
  const second = pendants[1], ringLow = (it?: NormItem) => Boolean(it && atLeast(it.potGrade, '레전드리') && (!one || main(it) >= 18));
  const steps: Array<[number, boolean]> = [
    [1, (plain[0]?.level ?? 0) >= 160 && (second?.level ?? 0) >= 140 && (at.get('포켓 아이템')?.level ?? 0) >= 140],
    [2, Boolean(E && E.p.atkPct >= 9 && E.a.atkPct >= 6)],
    [3, Boolean(S && atLeast(S.it.potGrade, '유니크') && S.p.good >= 1 && atLeast(S.it.addGrade, '에픽') && S.a.atkPct >= 6)],
    [4, nice(band) && nice(daybreak)],
    [5, Boolean(heart.name && !heart.need && heart.pot?.[1] && heart.add?.[1]) && ringLow(events[0]) && ringLow(events[1]) && eventCells.every((c) => c.add?.[1])],
    [6, nice(face) && nice(ear) && nice(belt)],
    [7, sub.ok],
    [9, heart.ok],
    [10, eye.ok],
    [11, emblem.ok],
  ];
  return { d, cells, done: cells.filter((c) => c.ok).length, step: steps.find(([, ok]) => !ok)?.[0] ?? 0, armor: [wear.filter((c) => c.ok).length, wear.length] };
}
