/**
 * 소식 한 줄 댓글 (B25) 의 줄 열쇠와 화면 묶음. 순수 함수 (저장은 social.ts, API 는 routes/social.ts).
 * - 줄 열쇠 = `날짜|종류|멤버 공개 id|같은 날 같은 종류 같은 멤버 안 순번`. 화면 (public/js/comments.js lineKey) 이 소식 줄에서 같은 식으로 만듦
 *   소식 문장 (「추정」 이 풀리는 등) 이 바뀌어도 열쇠는 그대로
 * - 서버는 소식을 다시 계산하지 않고 모양만 확인: 날짜는 최근 7일, 멤버는 보이는 멤버거나 빈 칸 (방 전체 소식)
 * - 숨긴 멤버 줄의 댓글은 안 냄
 */
import { addDays, isDate } from './common.ts';

export const COMMENT_RULES = {
  /** 댓글 글자 수 */
  max: 20,
  /** 줄마다 댓글 수 */
  perLine: 20,
  /** 댓글을 달 수 있는 소식 날 수 (오늘 포함), 그리고 저장 일수 */
  keepDays: 7,
} as const;

export interface LineKey {
  d: string;
  kind: string;
  memberId: string;
  n: number;
}

const LINE_KEY = /^(\d{4}-\d{2}-\d{2})\|([A-Za-z0-9_:]{1,40})\|([\p{L}\p{N}_-]{0,32})\|(\d{1,2})$/u;

export function parseLineKey(raw: unknown): LineKey | null {
  if (typeof raw !== 'string' || raw.length > 120) return null;
  const m = LINE_KEY.exec(raw);
  if (!m || !isDate(m[1]) || addDays(m[1], 0) !== m[1]) return null;
  return { d: m[1], kind: m[2], memberId: m[3], n: Number(m[4]) };
}

/** 댓글을 달 수 있는 줄인가: 최근 7일 (오늘 포함), 멤버는 보이는 멤버거나 빈 칸 */
export function lineOpen(key: LineKey, clockDay: string, visible: ReadonlySet<string>): boolean {
  if (key.d > clockDay || key.d < addDays(clockDay, -(COMMENT_RULES.keepDays - 1))) return false;
  return key.memberId === '' || visible.has(key.memberId);
}

export interface CommentIn {
  id: string;
  /** 줄 열쇠 */
  k: string;
  /** 기기 해시 */
  v: string;
  name: string;
  text: string;
  at: number;
}

/** 줄 열쇠 -> 댓글 목록 (오래된 것부터). 숨긴 멤버 줄과 모양이 깨진 열쇠는 뺌. 기기 해시는 안 냄 */
export function commentView(comments: CommentIn[], visible: ReadonlySet<string>, mine: string | null): Record<string, Array<{ id: string; name: string; text: string; mine: boolean }>> {
  const out: Record<string, Array<{ id: string; name: string; text: string; mine: boolean }>> = {};
  for (const c of [...comments].sort((a, b) => a.at - b.at)) {
    const key = parseLineKey(c.k);
    if (!key || (key.memberId !== '' && !visible.has(key.memberId))) continue;
    (out[c.k] ??= []).push({ id: c.id, name: c.name, text: c.text, mine: mine != null && c.v === mine });
  }
  return out;
}
