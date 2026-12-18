/**
 * 8c 나머지: 직업 순위, 본캐 부캐 감지, 패션왕, 연무장 (수련장). 순수 함수만.
 * - 수집 (collect/weekly.ts) 이 넥슨 응답을 여기 정규화 함수로 줄여 member.weekly 의 주간 기록에 붙임
 * - 화면 값 (routes/account.ts 의 extra) 은 저장된 주간 기록과 일일 점에서만 계산 (넥슨 호출 0)
 * - 넥슨 필드 정본: openapi.nexon.com 메이플스토리 문서 (ranking/overall class enum, user/union-raider union_block,
 *   character/cashitem-equipment cash_item_equipment_base, battle-practice/replay-id, result). 2026-12-18 확인
 */
import { addDays, isDate, weekStart } from './common.ts';
import type { PracticeSummary, RaidSummary, WeeklyEntry, WeeklyLog } from './ranking.ts';

type Json = Record<string, unknown> | null | undefined;

/** ranking/overall 의 class 인자 목록 (넥슨 문서 enum 그대로). 「계열-전직」 또는 「직업-전체 전직」 */
export const RANKING_CLASSES: readonly string[] = [
  '초보자-전체 전직',
  '전사-전체 전직', '전사-검사', '전사-파이터', '전사-페이지', '전사-스피어맨', '전사-크루세이더', '전사-나이트', '전사-버서커', '전사-히어로', '전사-팔라딘', '전사-다크나이트',
  '마법사-전체 전직', '마법사-매지션', '마법사-위자드(불,독)', '마법사-위자드(썬,콜)', '마법사-클레릭', '마법사-메이지(불,독)', '마법사-메이지(썬,콜)', '마법사-프리스트', '마법사-아크메이지(불,독)', '마법사-아크메이지(썬,콜)', '마법사-비숍',
  '궁수-전체 전직', '궁수-아처', '궁수-헌터', '궁수-사수', '궁수-레인저', '궁수-저격수', '궁수-보우마스터', '궁수-신궁', '궁수-아처(패스파인더)', '궁수-에인션트아처', '궁수-체이서', '궁수-패스파인더',
  '도적-전체 전직', '도적-로그', '도적-어쌔신', '도적-시프', '도적-허밋', '도적-시프마스터', '도적-나이트로드', '도적-섀도어', '도적-세미듀어러', '도적-듀어러', '도적-듀얼마스터', '도적-슬래셔', '도적-듀얼블레이더',
  '해적-전체 전직', '해적-해적', '해적-인파이터', '해적-건슬링거', '해적-캐논슈터', '해적-버커니어', '해적-발키리', '해적-캐논블래스터', '해적-바이퍼', '해적-캡틴', '해적-캐논마스터',
  '기사단-전체 전직', '기사단-노블레스', '기사단-소울마스터', '기사단-플레임위자드', '기사단-윈드브레이커', '기사단-나이트워커', '기사단-스트라이커', '기사단-미하일',
  '아란-전체 전직', '에반-전체 전직',
  '레지스탕스-전체 전직', '레지스탕스-시티즌', '레지스탕스-배틀메이지', '레지스탕스-와일드헌터', '레지스탕스-메카닉', '레지스탕스-데몬슬레이어', '레지스탕스-데몬어벤져', '레지스탕스-제논', '레지스탕스-블래스터',
  '메르세데스-전체 전직', '팬텀-전체 전직', '루미너스-전체 전직', '카이저-전체 전직', '엔젤릭버스터-전체 전직',
  '초월자-전체 전직', '초월자-제로', '은월-전체 전직', '프렌즈 월드-전체 전직', '프렌즈 월드-키네시스',
  '카데나-전체 전직', '일리움-전체 전직', '아크-전체 전직', '호영-전체 전직', '아델-전체 전직', '카인-전체 전직', '라라-전체 전직', '칼리-전체 전직', '렌-전체 전직', '레테-전체 전직',
];

const CLASS_SET = new Set(RANKING_CLASSES);

/**
 * 직업 순위 class 인자. 순위 응답 줄 (class_name, sub_class_name) 이 있으면 그것, 없으면 basic 직업 이름 (character_class) 으로 표에서 찾음.
 * 실측 (2026-12-18): 아란은 class_name 「아란」, sub_class_name 「」 = 「아란-전체 전직」. 표에 없으면 null (부르지 않음)
 */
export function rankingClassOf(cls: string | undefined, row?: { class_name?: unknown; sub_class_name?: unknown } | null): string | null {
  const main = typeof row?.class_name === 'string' ? row.class_name : '';
  const sub = typeof row?.sub_class_name === 'string' ? row.sub_class_name : '';
  if (main) {
    const v = sub ? `${main}-${sub}` : `${main}-전체 전직`;
    if (CLASS_SET.has(v)) return v;
  }
  const c = (cls ?? '').trim();
  if (!c) return null;
  const exact = RANKING_CLASSES.find((x) => x.slice(x.indexOf('-') + 1) === c);
  if (exact) return exact;
  return CLASS_SET.has(`${c}-전체 전직`) ? `${c}-전체 전직` : null;
}

/** class 인자에서 화면에 보일 직업 이름 (「마법사-비숍」 -> 「비숍」, 「아란-전체 전직」 -> 「아란」) */
export const jobLabel = (v: string): string => (v.endsWith('-전체 전직') ? v.slice(0, -'-전체 전직'.length) : v.slice(v.indexOf('-') + 1));

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** user/union-raider 응답 -> 블록 요약. 응답 없음 (4xx) 이면 null, 블록 0개면 n 0 */
export function raidSummary(json: Json): RaidSummary | null {
  if (!json || !Array.isArray(json.union_block)) return null;
  const blocks = (json.union_block as Array<Record<string, unknown>>)
    .map((b) => ({ cls: typeof b?.block_class === 'string' ? b.block_class : '', lv: num(b?.block_level) ?? 0 }))
    .filter((b) => b.cls && b.lv > 0);
  const top = blocks.reduce<{ cls: string; lv: number } | null>((m, b) => (!m || b.lv > m.lv ? b : m), null);
  return { n: blocks.length, sum: blocks.reduce((s, b) => s + b.lv, 0), top, classes: [...new Set(blocks.map((b) => b.cls))].sort() };
}

/** character/cashitem-equipment 응답 -> 장착 캐시 장비 이름 (정렬, 중복 없음). 응답 없음이면 null */
export function cashNames(json: Json): string[] | null {
  if (!json || !Array.isArray(json.cash_item_equipment_base)) return null;
  const names = (json.cash_item_equipment_base as Array<Record<string, unknown>>).map((x) => (typeof x?.cash_item_name === 'string' ? x.cash_item_name.trim() : '')).filter(Boolean);
  return [...new Set(names)].sort();
}

/** battle-practice/replay-id 응답 -> 가장 최근 리플레이 (기간 번호, 등록일 순). 등록 안 한 캐릭터 (400) 나 빈 목록은 null */
export function latestReplay(json: Json): { id: string; period: number | null; date: string } | null {
  const list = Array.isArray(json?.replay_list) ? (json!.replay_list as Array<Record<string, unknown>>) : [];
  const rows = list
    .map((r) => ({ id: typeof r?.replay_id === 'string' ? r.replay_id : '', period: num(r?.period_no), date: typeof r?.register_date === 'string' ? r.register_date.slice(0, 10) : '' }))
    .filter((r) => r.id);
  rows.sort((a, b) => (a.period ?? -1) - (b.period ?? -1) || a.date.localeCompare(b.date));
  return rows.at(-1) ?? null;
}

/** battle-practice/result 응답 -> 요약 (점유율 상위 스킬 셋). 응답 없음이면 null */
export function practiceSummary(replay: { id: string; period: number | null; date: string }, json: Json): PracticeSummary | null {
  if (!json) return null;
  const dps = num(json.total_dps);
  if (dps == null) return null;
  const skills = (Array.isArray(json.skill_statistic) ? (json.skill_statistic as Array<Record<string, unknown>>) : [])
    .map((s) => ({ name: typeof s?.skill_name === 'string' ? s.skill_name : '', pct: num(String(s?.damage_percent ?? '').replace('%', '')) ?? 0 }))
    .filter((s) => s.name)
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 3);
  const date = typeof json.register_date === 'string' && json.register_date ? json.register_date.slice(0, 10) : replay.date;
  return { id: replay.id, period: replay.period, date, dps, ms: num(json.total_play_time) ?? 0, skills };
}

// ---------------------------------------------------------------- 화면 값

export interface ExtraMember {
  id: string;
  name: string;
  cls?: string;
  hidden?: boolean;
  weekly?: WeeklyLog;
  series: Array<{ d: string; lv: number; union?: number | null }>;
}

/** 직업 순위 소식 문턱 (이 안에 처음 들면) */
export const JOB_RANK_TIERS = [10, 50, 100] as const;

const sortedList = (log: WeeklyLog | undefined): WeeklyEntry[] => [...(log?.list ?? [])].filter((e) => isDate(e.w) && isDate(e.d)).sort((a, b) => a.w.localeCompare(b.w));

/**
 * 직업 순위 (6): 마지막으로 받은 직업 순위. 응답이 빈 배열인 주 (순위 밖이거나 그날 집계 전) 는 null 로 저장되어 있어
 * 그 앞의 마지막 값을 「지난 기록」 으로 보임 (같은 직업일 때만). 문턱 (10, 50, 100) 안에 새로 들면 소식 한 줄
 */
export function jobRankView(members: ExtraMember[], today: string) {
  const week = isDate(today) ? weekStart(today) : '';
  const rows = members
    .filter((m) => !m.hidden)
    .map((m) => {
      const list = sortedList(m.weekly).filter((e) => e.jobRank !== undefined);
      const cur = list.at(-1) ?? null;
      // 같은 월드, 같은 직업의 값만 이어 봄 (월드 리프나 전직 뒤 옛 순위는 다른 판)
      const same = (a: WeeklyEntry, b: WeeklyEntry | null) => !b || ((a.world ?? '') === (b.world ?? '') && a.jobClass === b.jobClass);
      const known = [...list].reverse().find((e) => e.jobRank != null && same(e, cur)) ?? null;
      const prevKnown = known ? [...list].reverse().find((e) => e.w < known.w && e.jobRank != null && same(e, known)) ?? null : null;
      const rank = known?.jobRank ?? null;
      const prev = prevKnown?.jobRank ?? null;
      const tier = rank == null ? null : (JOB_RANK_TIERS.find((t) => rank <= t) ?? null);
      const enteredTier = tier != null && (prev == null || prev > tier) && !!prevKnown;
      const cls = known?.jobClass ?? cur?.jobClass ?? null;
      return {
        memberId: m.id,
        name: m.name,
        world: known?.world ?? cur?.world ?? null,
        job: cls ? jobLabel(cls) : null,
        rank,
        /** 순위 변화: 양수 = 오름 */
        delta: rank != null && prev != null ? prev - rank : null,
        /** 순위 기준일 (그제 date) */
        d: known ? (known.rd ?? known.d) : null,
        /** 이번 주에 받았는데 빈 응답이라 지난 값을 보임 */
        stale: !!cur && cur.jobRank == null && rank != null,
        thisWeek: !!cur && cur.w === week,
        none: !cur,
        text: rank == null ? null : `${known?.world ? known.world + ' ' : ''}${cls ? jobLabel(cls) : ''} ${rank.toLocaleString('en-US')}위`.trim(),
        news: enteredTier ? `${m.name} ${cls ? jobLabel(cls) + ' ' : ''}직업 ${tier}위 안 진입 (${rank!.toLocaleString('en-US')}위)` : null,
      };
    });
  return { rows: rows.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.name.localeCompare(b.name)) };
}

/** 부캐 성장으로 보는 최소 레벨 합 증가 */
export const ALT_GAIN_MIN = 5;

/** 그 날짜 이하 마지막 점 */
const pointOn = (m: ExtraMember, d: string) => [...m.series].filter((p) => p.d <= d).at(-1) ?? null;

/**
 * 본캐 부캐 감지 (16): 공격대 가장 높은 블록이 이 캐릭터보다 높으면 부캐 (본캐 직업과 레벨), 아니면 본캐.
 * 부캐 성장 = 공격대 블록 레벨 합 증가 - 이 캐릭터 레벨 증가 (앞 주 대비), 새 직업 블록. 일일 점의 유니온 레벨로도 7일 근사 (호출 0)
 */
export function altView(members: ExtraMember[], today: string) {
  const rows = members
    .filter((m) => !m.hidden)
    .map((m) => {
      const list = sortedList(m.weekly).filter((e) => e.raid);
      const cur = list.at(-1) ?? null;
      const prev = list.at(-2) ?? null;
      const myLv = (d: string) => pointOn(m, d)?.lv ?? null;
      const lvNow = cur ? myLv(cur.d) : null;
      const top = cur?.raid?.top ?? null;
      // 공격대 날짜 (어제) 와 일일 점의 레벨이 하루 어긋날 수 있어, 같은 직업이 한 레벨 차이면 이 캐릭터 자신으로 봄
      const self = !!top && top.cls === (m.cls ?? '') && lvNow != null && top.lv - lvNow <= 1;
      const role: 'main' | 'alt' | null = !cur || lvNow == null || !top ? null : top.lv > lvNow && !self ? 'alt' : 'main';
      let weekAltGain: number | null = null;
      let newClasses: string[] = [];
      if (cur?.raid && prev?.raid) {
        const lvPrev = myLv(prev.d);
        const own = lvNow != null && lvPrev != null ? Math.max(0, lvNow - lvPrev) : 0;
        weekAltGain = Math.max(0, cur.raid.sum - prev.raid.sum - own);
        const before = new Set(prev.raid.classes);
        newClasses = cur.raid.classes.filter((c) => !before.has(c));
      }
      // 일일 유니온 레벨 근사: 최근 7일 유니온 증가 - 본인 레벨 증가
      const last = pointOn(m, today);
      const base = last ? [...m.series].filter((p) => p.d <= today && p.d >= addDays(today, -7) && p.union != null).at(0) ?? null : null;
      const dailyAltGain = last?.union != null && base?.union != null && base.d < last.d ? Math.max(0, last.union - base.union - Math.max(0, last.lv - base.lv)) : null;
      // 레벨 몇 개 차이는 날짜 어긋남 (공격대는 어제, 레벨은 일일 점) 일 수 있어 문턱 아래는 안 셈
      // 공격대 두 주 비교가 있으면 그것만, 없을 때만 일일 유니온 근사
      const gain = weekAltGain ?? dailyAltGain ?? 0;
      const growing = gain >= ALT_GAIN_MIN || newClasses.length > 0;
      const parts: string[] = [];
      if (weekAltGain != null && weekAltGain >= ALT_GAIN_MIN) parts.push(`공격대 +${weekAltGain}`);
      else if (weekAltGain == null && dailyAltGain != null && dailyAltGain >= ALT_GAIN_MIN) parts.push(`유니온 +${dailyAltGain} (7일)`);
      if (newClasses.length) parts.push(`새 직업 ${newClasses.join(', ')}`);
      return {
        memberId: m.id,
        name: m.name,
        role,
        main: role === 'alt' && top ? { cls: top.cls, lv: top.lv } : null,
        blocks: cur?.raid?.n ?? null,
        blockSum: cur?.raid?.sum ?? null,
        weekAltGain,
        dailyAltGain,
        newClasses,
        growing,
        /** 화면 한 줄 (「공격대 +35, 새 직업 라라」). 성장 아니면 빈 문자열 */
        detail: growing ? parts.join(', ') : '',
        d: cur?.d ?? null,
        text: growing ? `${m.name} 부캐 키우는 중 (${parts.join(', ')})` : null,
      };
    });
  return { rows };
}

/**
 * 패션왕 (8): 주간 기록마다 장착 캐시 장비 이름 집합. 앞 주와 다르면 그 주에 갈아입음.
 * 패션왕 = 보관 주 (최근 8주) 안 갈아입은 주가 가장 많은 사람 (동점 모두, 0 이면 없음)
 */
export function fashionView(members: ExtraMember[], today: string) {
  const week = isDate(today) ? weekStart(today) : '';
  const rows = members
    .filter((m) => !m.hidden)
    .map((m) => {
      const list = sortedList(m.weekly).filter((e) => Array.isArray(e.cash));
      let changes = 0;
      let lastChange: string | null = null;
      let added: string[] = [];
      for (let i = 1; i < list.length; i++) {
        const a = list[i - 1].cash!;
        const b = list[i].cash!;
        if (a.join('\n') !== b.join('\n')) {
          changes++;
          lastChange = list[i].w;
          const had = new Set(a);
          added = b.filter((x) => !had.has(x)).slice(0, 3);
        }
      }
      return { memberId: m.id, name: m.name, weeks: list.length, changes, lastChange, newThisWeek: lastChange != null && lastChange === week, added: lastChange === list.at(-1)?.w ? added : [], items: list.at(-1)?.cash?.length ?? null };
    });
  const top = Math.max(0, ...rows.map((r) => r.changes));
  return { kings: top > 0 ? rows.filter((r) => r.changes === top).map((r) => r.memberId) : [], rows: rows.sort((a, b) => b.changes - a.changes || a.name.localeCompare(b.name)) };
}

/** 연무장 (58): 리플레이를 등록한 멤버끼리 초당 평균 데미지. 이번 주 등록이면 「새 기록」. 리플레이 id 는 내보내지 않음 */
export function practiceView(members: ExtraMember[], today: string) {
  const week = isDate(today) ? weekStart(today) : '';
  const rows = members
    .filter((m) => !m.hidden)
    .map((m) => {
      const p = [...sortedList(m.weekly)].reverse().find((e) => e.practice)?.practice ?? null;
      return p
        ? { memberId: m.id, name: m.name, dps: p.dps, seconds: Math.round(p.ms / 1000), date: p.date, period: p.period, skills: p.skills, fresh: isDate(p.date) && weekStart(p.date) === week }
        : { memberId: m.id, name: m.name, dps: null, seconds: null, date: null, period: null, skills: [], fresh: false };
    });
  rows.sort((a, b) => (b.dps ?? -1) - (a.dps ?? -1) || a.name.localeCompare(b.name));
  const top = rows[0]?.dps ?? null;
  return { leader: top != null ? rows.filter((r) => r.dps === top).map((r) => r.memberId) : [], rows };
}

/** 계정 묶음 응답의 extra 한 덩어리 */
export function weeklyExtra(members: ExtraMember[], today: string) {
  return { jobRank: jobRankView(members, today), alts: altView(members, today), fashion: fashionView(members, today), practice: practiceView(members, today) };
}
