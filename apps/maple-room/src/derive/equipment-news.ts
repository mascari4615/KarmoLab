/**
 * 장비 기록의 저장 형식과 소식 누적 (순수 함수, 시각은 인자로).
 * - 판정과 사건 감지는 items.ts. 여기는 날짜별 스냅샷 쌓기, 전 스냅샷 대비 소식, 비교 카드
 * - 저장 (멤버의 equipment 필드): 최근 이틀치 전체 스냅샷 + 그보다 오래된 날은 슬롯 요약 (바뀐 날만) + 소식 + 비교 카드
 * - 전체 스냅샷은 넥슨 원본이 아니라 정규화본. 방 조회 응답이 멤버를 통째로 내보내므로 원본 (한 번에 약 300KB) 은 저장하지 않음
 * - 소식은 감지한 날 문장으로 굳혀 저장. 요약만 남은 옛날은 잠재 줄이 없어 다시 감지할 수 없기 때문
 */
import {
  diffEquipment, fingerprintOf, flameScore, inferJob, judgeOption, newsLine, sideSummary, SLOT_ORDER,
  type EquipEvent, type EventKind, type Grade, type NormEquipment, type NormItem, type SideSummary, type SlotMap,
} from './items.ts';

/** 전체 스냅샷을 남기는 날 수 */
export const FULL_KEEP = 2;
/** 슬롯 요약을 남기는 개수 (바뀐 날만 쌓임) */
export const HISTORY_KEEP = 60;
/** 소식을 남기는 날 수 */
export const NEWS_KEEP_DAYS = 30;
/** 이보다 낮은 사건은 소식에서 뺌 (주문서 작, 황금 망치 같은 잔소식) */
export const NEWS_MIN_SCORE = 10;

export type StoredItem = Omit<NormItem, 'fingerprint' | 'total'>;

/** 정규화 스냅샷. 같은 장비는 items 에 한 번만, 슬롯은 번호로 가리킴 (프리셋끼리 대부분 같은 장비) */
export interface StoredSnap {
  d: string;
  cls: string;
  presetNo: number | null;
  items: StoredItem[];
  current: Record<string, number>;
  presets: Record<string, Record<string, number>>;
}

/** 슬롯 요약 [이름, 별, 잠재 등급, 에디 등급] */
export type SlotBrief = [string, number, Grade | null, Grade | null];
export interface DaySummary { d: string; slots: Record<string, SlotBrief> }

export interface StoredNews { d: string; text: string; score: number; kind: EventKind; slot: string; tease?: string }

/** 친구 비교용 슬롯 한 칸 */
export interface CardSlot {
  slot: string;
  name: string;
  star: number;
  starScroll: boolean;
  potGrade: Grade | null;
  potLabels: string[];
  potScore: number;
  addGrade: Grade | null;
  addLabels: string[];
  flame: number | null;
}

export interface EquipmentLog {
  v: 1;
  /** 마지막으로 넥슨을 부른 한국 날짜. 하루 1회 상한 판정 */
  fetchedOn?: string;
  /** 빈 응답을 받은 한국 날짜와 그날 횟수. 일시 오류면 그날 다시 시도 */
  missOn?: string;
  misses?: number;
  /** 최근 FULL_KEEP 개, 날짜 오름차순 */
  full: StoredSnap[];
  history: DaySummary[];
  news: StoredNews[];
  /** 가장 최근 스냅샷 기준 */
  card: { d: string; cls: string; slots: CardSlot[]; sum: SideSummary } | null;
}

export const emptyLog = (): EquipmentLog => ({ v: 1, full: [], history: [], news: [], card: null });

// ---------------------------------------------------------------------------
// 스냅샷 줄이기와 되살리기
// ---------------------------------------------------------------------------

function storeItem(it: NormItem): StoredItem {
  const { fingerprint: _fp, total: _total, ...rest } = it;
  return rest;
}

export function compactSnap(e: NormEquipment, d: string): StoredSnap {
  const items: StoredItem[] = [];
  const index = new Map<string, number>();
  const ref = (it: NormItem): number => {
    let i = index.get(it.fingerprint + '#' + it.slot);
    if (i === undefined) {
      i = items.push(storeItem(it)) - 1;
      index.set(it.fingerprint + '#' + it.slot, i);
    }
    return i;
  };
  const map = (m: SlotMap) => Object.fromEntries(Object.values(m).map((it) => [it.slot, ref(it)]));
  return {
    d,
    cls: e.cls,
    presetNo: e.presetNo,
    items,
    current: map(e.current),
    presets: Object.fromEntries(Object.entries(e.presets).map(([k, m]) => [k, map(m)])),
  };
}

export function expandSnap(s: StoredSnap): NormEquipment {
  const items = s.items.map((it): NormItem => ({ ...it, total: {}, fingerprint: fingerprintOf(it) }));
  const map = (m: Record<string, number>): SlotMap => {
    const out: SlotMap = {};
    for (const [slot, i] of Object.entries(m)) if (items[i]) out[slot] = items[i];
    return out;
  };
  return {
    date: s.d,
    cls: s.cls,
    presetNo: s.presetNo,
    current: map(s.current),
    presets: Object.fromEntries(Object.entries(s.presets).map(([k, m]) => [Number(k), map(m)])),
    title: null,
  };
}

export function briefOf(e: NormEquipment, d: string): DaySummary {
  const slots: Record<string, SlotBrief> = {};
  for (const it of Object.values(e.current)) slots[it.slot] = [it.name, it.star, it.potGrade, it.addGrade];
  return { d, slots };
}

const sameBrief = (a: DaySummary, b: DaySummary) => JSON.stringify(a.slots) === JSON.stringify(b.slots);

// ---------------------------------------------------------------------------
// 놀림과 소식
// ---------------------------------------------------------------------------

/** 소식 옆 한마디. 파괴 추정은 확정 표현 금지 (6.3) */
export function teaseOf(e: EquipEvent): string | undefined {
  switch (e.kind) {
    case 'destroy_suspect': return '오늘은 다들 위로해 주세요';
    case 'star_down': return '별이 하나 떨어졌어요';
    case 'pot_reset': return e.score === 20 ? '돌렸는데 더 나빠짐' : undefined;
    case 'star_up': return typeof e.after === 'number' && e.after >= 22 ? '진짜로?' : undefined;
    case 'pot_grade_up': return e.after === '레전드리' ? '축하 박수' : undefined;
    default: return undefined;
  }
}

export function newsOf(character: string, d: string, events: EquipEvent[]): StoredNews[] {
  return events
    .filter((e) => e.score >= NEWS_MIN_SCORE)
    .map((e) => {
      const line = newsLine(character, e);
      const tease = teaseOf(e);
      return { d, text: line.text, score: line.score, kind: line.kind, slot: line.slot, ...(tease ? { tease } : {}) };
    })
    .sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------------------
// 비교 카드
// ---------------------------------------------------------------------------

export function cardOf(e: NormEquipment, d: string): NonNullable<EquipmentLog['card']> {
  const items = Object.values(e.current);
  const job = inferJob(e.cls, items);
  const order = (slot: string) => {
    const i = SLOT_ORDER.indexOf(slot);
    return i < 0 ? SLOT_ORDER.length : i;
  };
  const slots = items
    .sort((a, b) => order(a.slot) - order(b.slot) || a.slot.localeCompare(b.slot))
    .map((it): CardSlot => {
      const pot = judgeOption(it.pot, job, { slot: it.slot, grade: it.potGrade, kind: 'pot' });
      const add = judgeOption(it.add, job, { slot: it.slot, grade: it.addGrade, kind: 'add' });
      return {
        slot: it.slot, name: it.name, star: it.star, starScroll: it.starScroll,
        potGrade: it.potGrade, potLabels: pot.labels, potScore: pot.score,
        addGrade: it.addGrade, addLabels: add.labels, flame: flameScore(it, job).score,
      };
    });
  return { d, cls: e.cls, slots, sum: sideSummary(e.current, job) };
}

// ---------------------------------------------------------------------------
// 쌓기
// ---------------------------------------------------------------------------

/**
 * 하루치 스냅샷을 기록에 넣는다. 원래 log 는 안 바꾸고 새 값을 돌려줌.
 * - 같은 날이 이미 있으면 교체하고 그날 소식도 다시 계산
 * - 바로 앞 스냅샷과 비교해 소식을 남김 (며칠 비었어도 앞 스냅샷과 비교)
 * - 앞 스냅샷보다 옛 날짜가 들어오면 요약만 넣고 소식과 카드는 그대로
 */
export function addSnapshot(log: EquipmentLog | undefined, e: NormEquipment, d: string, character: string): EquipmentLog {
  const base = log ?? emptyLog();
  const latest = base.full[base.full.length - 1];
  const snap = compactSnap(e, d);
  const brief = briefOf(e, d);

  const history = base.history.filter((h) => h.d !== d);
  const before = history.filter((h) => h.d < d).slice(-1)[0];
  if (!before || !sameBrief(before, brief)) history.push(brief);
  history.sort((a, b) => a.d.localeCompare(b.d));

  if (latest && d < latest.d) {
    return { ...base, history: history.slice(-HISTORY_KEEP) };
  }

  const prev = base.full.filter((s) => s.d < d).slice(-1)[0];
  const fresh = prev ? newsOf(character, d, diffEquipment(expandSnap(prev), e)) : [];
  const cutoff = shiftDay(d, -NEWS_KEEP_DAYS);
  const news = [...base.news.filter((n) => n.d !== d && n.d > cutoff), ...fresh];

  const full = [...base.full.filter((s) => s.d < d), snap].slice(-FULL_KEEP);
  return { ...base, full, history: history.slice(-HISTORY_KEEP), news, card: cardOf(e, d) };
}

/** YYYY-MM-DD 에 날 수 더하기 (UTC 자정 기준이라 시간대 무관) */
export function shiftDay(d: string, days: number): string {
  return new Date(Date.parse(d + 'T00:00:00Z') + days * 86400e3).toISOString().slice(0, 10);
}
