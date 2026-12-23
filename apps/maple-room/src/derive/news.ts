/**
 * 모든 사건을 소식 피드 하나로: 레벨업, 레벨 고지, 추월, 칭호 획득, 내 최고 하루, 역주행, 심볼, 헥사, 장비.
 * 장비 소식은 wp6-items 의 newsLine 결과 ({ text, score, kind }) 를 날짜, 멤버와 함께 받아 그대로 섞음.
 * 정렬: 중요도 (score) 내림차순, 같으면 최근 날짜 먼저.
 * 점수 기준 (아이디어 문서 27번 아침 신문): 레벨 고지 > 장비 대박 > 추월 > 잠수 3일 > 일반 성장
 */
import { addDays, formatPower, josa, shortDate } from './common.ts';
import { dayOf, type DerivedRoom } from './exp.ts';
import { diffHexa, diffSymbols, symbolNews } from './symbols.ts';
import { hasLevels, isSigned, profileOf } from './profile.ts';
import { milestoneOrder, overtakes, personalBest, TITLE_RULES, todayTitles, type TitleKey } from './titles.ts';

export interface NewsItem {
  d: string;
  memberId: string | null;
  kind: string;
  text: string;
  score: number;
}

/** wp6-items newsLine 결과를 받는 자리 */
export interface EquipNewsInput {
  d: string;
  memberId: string;
  line: { text: string; score: number; kind: string };
}

export const NEWS_SCORE = {
  milestone: 95,
  milestoneFirst: 10,
  overtake: 75,
  regress: 55,
  /** 부호 게임에서 하루 증가가 음수 (롤토체스 LP 하락) */
  drop: 40,
  personalBest: 50,
  levelUp: 35,
  levelUpExtraPerLevel: 3,
  seasonStart: 30,
  powerDip: 45,
} as const;

/** 전투력 하루 실종: 전날의 절반 아래로 떨어졌다가 다음 날 전날의 80% 이상. 낮은 전투력은 평소에도 크게 흔들려 뺌 */
export const POWER_DIP = { least: 1_000_000, drop: 0.5, back: 0.8 } as const;

/** 칭호 새로 받은 날의 소식 점수. 첫날 전용 칭호는 소식에 안 넣음 */
export const TITLE_NEWS_SCORE: Partial<Record<TitleKey, number>> = {
  idle: 60,
  hell99: 45,
  loginOnly: 35,
  cram: 30,
  ironWall: 30,
  lateBloomer: 30,
  mvp: 25,
  specUp: 25,
  steady: 20,
  chaser: 20,
  nearLevel: 15,
  symbol: 15,
};

export interface NewsOptions {
  /** 포함 시작일 (기본: 오늘 포함 최근 7일) */
  from?: string;
  to?: string;
  equip?: EquipNewsInput[];
  /** 이미 만든 소식 (계정 소식 account-news.ts). 기간 안 것만 섞음 */
  extra?: NewsItem[];
  limit?: number;
  /** 구경만 멤버 id (2차 B15). 칭호 소식에서 오늘 1등과 놀림 칭호를 뺌 */
  spectators?: ReadonlySet<string>;
}

export function newsFeed(room: DerivedRoom, opts: NewsOptions = {}): NewsItem[] {
  const to = opts.to ?? room.today;
  const from = opts.from ?? addDays(to, -6);
  const out: NewsItem[] = [];
  const inRange = (d: string | null): d is string => !!d && d >= from && d <= to;

  // 레벨업, 시즌 시작, 역주행, 심볼, 헥사
  for (const t of room.tracks) {
    for (const cur of t.days) {
      if (!inRange(cur.d) || cur.virtual) continue;
      // 시즌 캐릭터 첫 실제 점 (바로 앞이 가상 출발점. 생성 며칠 뒤 첫 기록이면 날짜가 떨어져 있음)
      const i = t.days.indexOf(cur);
      if (i > 0 && t.days[i - 1].virtual) {
        // 레벨 없는 게임 (롤토체스) 은 「새 캐릭터 (Lv.)」 가 없는 말이라 소식을 내지 않음
        if (hasLevels(t)) out.push({ d: cur.d, memberId: t.id, kind: 'season_start', text: `${t.name} 새 캐릭터 출발 (Lv.${cur.lv})`, score: NEWS_SCORE.seasonStart });
        continue;
      }
      const prev = dayOf(t, addDays(cur.d, -1));
      if (!prev) continue;
      // 돌아온 날의 소식. 확정된 값만 (오늘 값은 더 바뀌어 줄이 생겼다 사라짐)
      const eve = dayOf(t, addDays(cur.d, -2));
      if (eve?.power && prev.power && cur.power && !eve.live && !prev.live && !cur.live
        && eve.power >= POWER_DIP.least && prev.power <= eve.power * POWER_DIP.drop && cur.power >= eve.power * POWER_DIP.back)
        out.push({ d: cur.d, memberId: t.id, kind: 'power_dip', text: `${t.name} 전투력 하루 실종: ${[eve, prev, cur].map((p) => formatPower(p.power!)).join(', ')}`, score: NEWS_SCORE.powerDip });
      const est = cur.filled ? ' (추정)' : '';
      if (prev.virtual) {
        // 레벨 없는 게임 (롤토체스) 은 「새 캐릭터 (Lv.)」 가 없는 말이라 소식을 내지 않음
        if (hasLevels(t)) out.push({ d: cur.d, memberId: t.id, kind: 'season_start', text: `${t.name} 새 캐릭터 출발 (Lv.${cur.lv})`, score: NEWS_SCORE.seasonStart });
        continue;
      }
      if (hasLevels(t) && cur.lv > prev.lv) {
        const n = cur.lv - prev.lv;
        out.push({
          d: cur.d,
          memberId: t.id,
          kind: 'level_up',
          text: n === 1 ? `${t.name} Lv.${cur.lv} 달성${est}` : `${t.name} Lv.${prev.lv} -> ${cur.lv} (하루 ${n}레벨)${est}`,
          score: NEWS_SCORE.levelUp + (n - 1) * NEWS_SCORE.levelUpExtraPerLevel,
        });
      }
      // 부호 게임은 내려가는 게 정상 흐름이라 「사망 추정」 이 아니라 하락 소식 (레벨 없는 게임엔 사망 개념이 없음)
      if (cur.gain != null && cur.gain < 0n && !cur.filled) {
        if (isSigned(t)) out.push({ d: cur.d, memberId: t.id, kind: 'drop', text: `${t.name} ${profileOf(t).formatGain(cur.gain)} 하락`, score: NEWS_SCORE.drop });
        else out.push({ d: cur.d, memberId: t.id, kind: 'regress', text: `${t.name} 뒷걸음질 (경험치 감소, 사망 추정)`, score: NEWS_SCORE.regress });
      }
      for (const s of symbolNews(t.name, diffSymbols(prev.symbols, cur.symbols), diffHexa(prev.hexa, cur.hexa)))
        out.push({ d: cur.d, memberId: t.id, kind: s.kind, text: s.text, score: s.score });
    }
  }

  // 레벨 고지
  for (const b of milestoneOrder(room, to))
    for (const a of b.arrivals)
      if (inRange(a.d))
        out.push({
          d: a.d,
          memberId: a.memberId,
          kind: 'milestone',
          text: `${a.name} ${b.level} 도착 (방 ${a.order}착${a.estimated ? ', 추정' : ''})`,
          score: NEWS_SCORE.milestone + (a.order === 1 ? NEWS_SCORE.milestoneFirst : 0) + Math.floor((b.level - 200) / 10),
        });

  // 추월
  for (const o of overtakes(room, to))
    if (inRange(o.d))
      out.push({ d: o.d, memberId: o.passerId, kind: 'overtake', text: `${o.passer}${josa(o.passer, '이', '가')} ${o.passed}${josa(o.passed, '을', '를')} 추월`, score: NEWS_SCORE.overtake });

  // 칭호 새로 받음 (전날엔 없던 것만), 내 최고 하루
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const today = todayTitles(room, d, opts.spectators);
    if (today.firstDay) continue;
    const before = new Set(todayTitles(room, addDays(d, -1), opts.spectators).awards.map((a) => `${a.key}:${a.memberId}`));
    for (const a of today.awards) {
      const score = TITLE_NEWS_SCORE[a.key];
      if (score == null || (a.key !== 'mvp' && before.has(`${a.key}:${a.memberId}`))) continue;
      out.push({ d, memberId: a.memberId, kind: `title:${a.key}`, text: `[${a.label}] ${a.text}`, score });
    }
    for (const t of room.tracks) {
      const pb = personalBest(t, d);
      if (pb.newToday && (pb.margin ?? Infinity) >= TITLE_RULES.prNewsMargin) out.push({ d, memberId: t.id, kind: 'personal_best', text: `${t.name} 개인 최고 하루 경신`, score: NEWS_SCORE.personalBest });
    }
  }

  // 장비 (wp6-items newsLine)
  const names = new Map(room.tracks.map((t) => [t.id, t.name]));
  for (const e of opts.equip ?? [])
    if (inRange(e.d) && (names.has(e.memberId) || e.memberId === '')) out.push({ d: e.d, memberId: e.memberId || null, kind: `equip:${e.line.kind}`, text: e.line.text, score: e.line.score });
  for (const x of opts.extra ?? []) if (inRange(x.d) && (x.memberId == null || names.has(x.memberId))) out.push(x);

  // 고지 도착과 겹치는 같은 날 레벨업 소식은 뺌
  const milestoneKeys = new Set(out.filter((x) => x.kind === 'milestone').map((x) => `${x.d}:${x.memberId}`));
  for (let i = out.length - 1; i >= 0; i--) if (out[i].kind === 'level_up' && milestoneKeys.has(`${out[i].d}:${out[i].memberId}`)) out.splice(i, 1);

  out.sort((a, b) => b.score - a.score || b.d.localeCompare(a.d) || a.text.localeCompare(b.text));
  return opts.limit ? out.slice(0, opts.limit) : out;
}

/** 화면용: 날짜별 묶음 (최근 날짜 먼저), 묶음 안은 점수 순 */
export function groupByDate(items: NewsItem[]): Array<{ d: string; label: string; items: NewsItem[] }> {
  const map = new Map<string, NewsItem[]>();
  for (const it of items) map.set(it.d, [...(map.get(it.d) ?? []), it]);
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([d, list]) => ({ d, label: shortDate(d), items: list.sort((a, b) => b.score - a.score) }));
}
