/**
 * 계정 소식 (WP8a 남은 몫): 하루 점의 basic 계정 필드 (lib, guild, world, clv) 와 생성일로 만드는 사건.
 * - 해방 단계 증가, 길드 가입, 탈퇴, 이동, 월드 리프, 6차 전직, 캐릭터 생성 100일과 n주년
 * - 주간 계정 소식 (서버 순위, 업적, 어빌, 인기도) 은 derive/ranking.ts weeklyNews 를 같이 섞음
 * - 비교는 그 필드가 있는 앞 점과만 (옛 저장본처럼 필드가 없는 점은 건너뜀). 감소한 해방은 무시 (응답 흔들림)
 * - 순수 함수. 결과는 news.ts 의 NewsItem 모양이라 newsFeed 의 extra 로 그대로 섞임
 */
import { addDays, dayDiff, isDate } from './common.ts';
import type { NewsItem } from './news.ts';
import { weeklyNews, type WeeklyMember } from './ranking.ts';

/** 하루 점의 계정 필드 (collect/nexon.ts basicExtras) */
export interface AccountPoint {
  d: string;
  live?: boolean;
  lib?: number;
  clv?: number;
  guild?: string;
  world?: string;
}

export interface AccountMember extends WeeklyMember {
  id: string;
  name: string;
  created?: string;
  hidden?: boolean;
  series: AccountPoint[];
}

export const ACCOUNT_NEWS_SCORE = {
  sixthJob: 80,
  liberation: 70,
  worldLeap: 60,
  guildJoin: 40,
  guildMove: 40,
  guildLeave: 35,
  anniversaryYear: 45,
  anniversary100: 30,
} as const;

/** 생성 기념일 (일). 100일과 해마다 */
export const ANNIVERSARY_DAYS = 100;

/** 필드가 있는 점만 날짜 순으로 [앞 값, 지금 값] 쌍 */
function changes<K extends 'lib' | 'clv' | 'guild' | 'world'>(series: AccountPoint[], key: K): Array<{ d: string; from: NonNullable<AccountPoint[K]>; to: NonNullable<AccountPoint[K]> }> {
  const out: Array<{ d: string; from: NonNullable<AccountPoint[K]>; to: NonNullable<AccountPoint[K]> }> = [];
  let prev: NonNullable<AccountPoint[K]> | undefined;
  for (const p of [...series].filter((x) => isDate(x.d)).sort((a, b) => a.d.localeCompare(b.d))) {
    const v = p[key];
    if (v === undefined || v === null) continue;
    if (prev !== undefined && v !== prev) out.push({ d: p.d, from: prev, to: v as NonNullable<AccountPoint[K]> });
    prev = v as NonNullable<AccountPoint[K]>;
  }
  return out;
}

/** 한 멤버의 basic 계정 사건 (기간 안) */
export function memberAccountNews(m: AccountMember, from: string, to: string): NewsItem[] {
  const out: NewsItem[] = [];
  const inRange = (d: string) => d >= from && d <= to;
  const push = (d: string, kind: string, text: string, score: number) => {
    if (inRange(d)) out.push({ d, memberId: m.id, kind: `account:${kind}`, text, score });
  };
  for (const c of changes(m.series, 'lib')) if (c.to > c.from) push(c.d, 'liberation', `${m.name} 제네시스 해방 ${c.to}단계 (${c.from} -> ${c.to})`, ACCOUNT_NEWS_SCORE.liberation);
  for (const c of changes(m.series, 'clv')) if (c.from < 6 && c.to >= 6) push(c.d, 'sixth_job', `${m.name} 6차 전직 완료`, ACCOUNT_NEWS_SCORE.sixthJob);
  for (const c of changes(m.series, 'world')) push(c.d, 'world_leap', `${m.name} 월드 리프 (${c.from} -> ${c.to})`, ACCOUNT_NEWS_SCORE.worldLeap);
  for (const c of changes(m.series, 'guild')) {
    if (!c.from) push(c.d, 'guild_join', `${m.name} 길드 ${c.to} 가입`, ACCOUNT_NEWS_SCORE.guildJoin);
    else if (!c.to) push(c.d, 'guild_leave', `${m.name} 길드 ${c.from} 탈퇴`, ACCOUNT_NEWS_SCORE.guildLeave);
    else push(c.d, 'guild_move', `${m.name} 길드 이동 (${c.from} -> ${c.to})`, ACCOUNT_NEWS_SCORE.guildMove);
  }
  if (m.created && isDate(m.created)) {
    // 생성일 + 100일, 그리고 1주년부터 해마다. 기간 안 날짜만
    const marks: Array<{ d: string; text: string; score: number }> = [{ d: addDays(m.created, ANNIVERSARY_DAYS), text: `${m.name} 캐릭터 생성 ${ANNIVERSARY_DAYS}일`, score: ACCOUNT_NEWS_SCORE.anniversary100 }];
    const [y, mo, da] = m.created.split('-').map(Number);
    for (let n = 1; ; n++) {
      // 2월 29일 생성은 평년에 3월 1일
      const d = new Date(Date.UTC(y + n, mo - 1, da)).toISOString().slice(0, 10);
      if (d > to) break;
      if (d >= from) marks.push({ d, text: `${m.name} 캐릭터 ${n}주년`, score: ACCOUNT_NEWS_SCORE.anniversaryYear });
    }
    // 기록이 있는 날까지만 (방에 들어오기 전 기념일은 안 냄)
    const firstSeen = [...m.series].map((p) => p.d).filter(isDate).sort()[0];
    for (const k of marks) if (firstSeen && k.d >= firstSeen) push(k.d, 'anniversary', k.text, k.score);
  }
  return out;
}

/**
 * 방의 계정 소식 (basic 사건 + 주간 계정 사건). 숨긴 멤버 제외. 기간은 [from, to] 날짜 포함
 */
export function accountNews(members: AccountMember[], from: string, to: string): NewsItem[] {
  if (!isDate(from) || !isDate(to) || dayDiff(from, to) < 0) return [];
  return members.filter((m) => !m.hidden).flatMap((m) => [...memberAccountNews(m, from, to), ...weeklyNews(m, from, to)]);
}
