/**
 * 북마크 판정 규칙 (순수 함수, 화면과 저장 모름)
 *
 * 판정 셋: 좋아 (OK 이자 마음에 듦), 아님 (쓰지 않음), 지금 (할 일 핀, 상한 8)
 * 좋아와 아님은 서로 바꿈. 지금은 좋아와 같이 켤 수 있고 아님과는 같이 못 켬
 * 저장은 옛 칸 그대로 (verdict, priority). 옛 개추는 좋아, 옛 비추와 버림은 아님으로 읽음. 옛 곧과 언젠가는 단추 없음
 * 이 파일의 몫: 대기 여부, 누른 뒤 낼 이벤트, 되돌리는 이벤트
 * 방 쪽 몫: 이벤트 전송, 지금 8칸 상한 알림
 */

export type Press = 'like' | 'no' | 'now';
export const PRESSES: readonly Press[] = ['like', 'no', 'now'];
export type Verdict = 'ok' | 'no';
export type Vote = 'up' | 'down';

/** 판정에 필요한 항목 상태. 이벤트를 덮은 뒤의 값 */
export type JudgeState = {
  intent: string[];
  priority: string | null;
  status: string;
  verdict: Verdict | null;
  vote: Vote | null;
  /** 사람이 tag 이벤트를 낸 적 있음 (생성기가 채운 의도와 구별) */
  tagged: boolean;
  topicByUser: boolean;
};
export type JudgeItem = {
  /** 덱 파일의 사실 카드 */
  fact?: boolean;
  /** 사용자가 한 말이 근거. 없으면 AI 해석 */
  said?: boolean;
  /** 묻는 카드 */
  ask?: boolean;
  /** 뒤집힌 카드 */
  old?: boolean;
  src?: string;
  pending?: string | null;
  addedAt?: string | null;
  subhead?: string | null;
  bot?: boolean;
};
export type JudgeEvent = { type: 'priority'; priority: string | null } | { type: 'status'; status: string }
  | { type: 'verdict'; verdict: Verdict | null } | { type: 'vote'; vote: Vote | null };

/** 이 날부터 들어온 사람 링크가 판정 대기 (이전 것은 열람용, 1만 건이 한꺼번에 대기가 되는 것 방지) */
export const NEW_PENDING_SINCE = '2026-12-02';
/** 새 링크가 대기에 드는 출처 (X 는 생성기가 `pending` 을 직접 표시) */
export const NEW_PENDING_SRC: readonly string[] = ['kakao', 'kakao-group', 'youtube', 'edge', 'memo'];

/** 봇이 올린 링크: 생성기의 `bot` 값, 없으면 작은 제목의 "봇이 올림" 표식 (구 데이터) */
export function isBotItem(it: JudgeItem): boolean {
  return it.bot === true || (typeof it.subhead === 'string' && it.subhead.indexOf('봇이 올림') >= 0);
}

/** NEW_PENDING_SINCE 부터 들어온 사람 링크 (생성기 `pending` 과 무관) */
export function isNewLink(it: JudgeItem): boolean {
  const day = typeof it.addedAt === 'string' ? it.addedAt.slice(0, 10) : '';
  return !!day && day >= NEW_PENDING_SINCE && NEW_PENDING_SRC.indexOf(it.src || '') >= 0 && !isBotItem(it);
}

/**
 * 지금 판정 대기인지
 * 후보 둘: 생성기가 `pending` 을 표시한 항목 (X 시각 덩어리), 새 사람 링크
 * 해제 조건은 판정 한 번: 좋아, 아님, 지금, 승격
 * 생성기 후보는 의도를 비워 둠, 그래서 의도가 있으면 사람이 정한 것
 * 새 링크는 생성기가 의도를 채워 오므로 사람의 tag 이벤트가 있을 때만 해제 (필드 없는 구 데이터도 같은 규칙)
 */
export function isPending(it: JudgeItem, s: JudgeState): boolean {
  if (s.verdict || s.vote) return false;
  /* 사실 카드에서 기다리는 것은 AI 가 해석해 적은 것과 물음. 사용자가 이미 말한 것은 다시 묻지 않음 */
  if (it.fact) return !it.old && (!it.said || !!it.ask);
  const own = !!it.pending;
  if (!own && !isNewLink(it)) return false;
  if (s.priority === 'now' || s.priority === 'soon' || s.priority === 'someday') return false;
  if (s.status === 'dropped' || s.status === 'promoted') return false;
  if (s.topicByUser) return false;
  return own ? s.intent.length === 0 : !s.tagged;
}

export type Judged = Pick<JudgeState, 'priority' | 'status' | 'verdict' | 'vote'>;

/** 아님이 좋아보다 앞 (옛 기록은 둘 다 있을 수 있음) */
const isNo = (s: Judged): boolean => s.verdict === 'no' || s.vote === 'down' || s.status === 'dropped';
const isLike = (s: Judged): boolean => !isNo(s) && (s.verdict === 'ok' || s.vote === 'up');

/** 지금 켜진 판정 전부 */
export function pressedOf(s: Judged): Press[] {
  const on: Record<Press, boolean> = { like: isLike(s), no: isNo(s), now: s.priority === 'now' && !isNo(s) };
  return PRESSES.filter((k) => on[k]);
}

/** 판정 하나를 누른 결과 이벤트 (켜진 것을 다시 누르면 취소) */
export function planJudge(s: Judged & Pick<JudgeState, 'tagged'>, kind: Press): JudgeEvent[] {
  const on = pressedOf(s).includes(kind);
  const out: JudgeEvent[] = [];
  /* 버림을 풀 때 돌아갈 생애주기 */
  const revive = (): void => { if (s.status === 'dropped') out.push({ type: 'status', status: s.tagged ? 'tagged' : 'unsorted' }); };
  const verdict = (v: Verdict | null): void => { if (s.verdict !== v) out.push({ type: 'verdict', verdict: v }); };
  /* 옛 개추와 비추는 누를 때 지움 */
  const unvote = (): void => { if (s.vote) out.push({ type: 'vote', vote: null }); };
  if (kind === 'now') {
    out.push({ type: 'priority', priority: on ? null : 'now' });
    if (!on && isNo(s)) { verdict(null); unvote(); revive(); }
    return out;
  }
  if (kind === 'no' && !on && s.priority) out.push({ type: 'priority', priority: null });
  verdict(on ? null : kind === 'like' ? 'ok' : 'no');
  unvote();
  revive();
  return out;
}

/** 되돌리기 이벤트: 지금 값에서 판정 직전 값으로, 달라진 칸만 */
export function planRestore(now: Judged, before: Judged): JudgeEvent[] {
  const out: JudgeEvent[] = [];
  if (now.priority !== before.priority) out.push({ type: 'priority', priority: before.priority });
  if (now.status !== before.status) out.push({ type: 'status', status: before.status });
  if (now.verdict !== before.verdict) out.push({ type: 'verdict', verdict: before.verdict });
  if (now.vote !== before.vote) out.push({ type: 'vote', vote: before.vote });
  return out;
}

/** 지금 칸이 가득 차서 막히는지 (이미 지금인 항목은 자리를 새로 안 씀) */
export function nowBlocked(s: Pick<JudgeState, 'priority'>, kind: Press, nowCount: number, cap: number): boolean {
  return kind === 'now' && s.priority !== 'now' && nowCount >= cap;
}

/** 접힌 항목의 축 값에서 판정 상태. status 가 unsorted 가 아니면 사람이 tag 나 판정을 낸 것 (생성기가 이벤트를 접을 때만 올림) */
export function judgeStateOf(axes: Record<string, unknown> | null | undefined): JudgeState {
  const ax = axes || {};
  const first = (v: unknown): string | null => (typeof v === 'string' && v ? v : Array.isArray(v) && typeof v[0] === 'string' && v[0] ? v[0] : null);
  const intent = Array.isArray(ax.intent) ? (ax.intent as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  const status = first(ax.status) || 'unsorted';
  return { intent, priority: first(ax.priority), status, verdict: null, vote: null, tagged: status !== 'unsorted', topicByUser: false };
}

/** YYYY-MM-DD 이고 실제 있는 날인지 (13월이나 2월 30일은 거절, 던지지 않음) */
export function validDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
}
