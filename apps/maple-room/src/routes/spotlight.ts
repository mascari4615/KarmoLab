/**
 * 3차 아이디어 묶음 API (「누가 뭐 1등」 과 한눈에 보는 그림). 저장된 기록에서 계산만, 넥슨 호출 0, 쓰기 없음.
 * - GET /api/rooms/:code/spotlight  보기 링크로 읽기, 숨긴 멤버 제외, 멤버는 공개 id, 이름, 직업만 (ocid 없음)
 * - GET /api/demo/spotlight         모의 방 (?v=day1|day2|empty, routes/demo.ts demoSource)
 * - 기간: src/period.ts (방 시즌 또는 ?from&to 보는 사람 기간), 응답 period. 기간 끝 뒤 기록은 잘라서
 * - 「구경만」 멤버 (2차 B15) 는 1등을 겨루는 판 (왕관, 상대 전적, 점유율) 에서만 뺌. 본인 기록 그림 (폼, 게이지 등) 에는 남김
 * - 담는 것: 기간 왕관 격자 C1 (awards), 상대 전적표 C2 (h2h),
 *   사냥 대 스펙 사분면 C3 (quadrant), 내일 예보 C4 (forecast), 요즘 폼 C5 (form), 경험치 점유율과 그날 1등 띠 C6, C32 (share),
 *   레벨 게이지 C7 (gauge), 플레이 스타일 C8 (style), 레벨 스플릿 C9 (splits)
 * - 둘째 묶음: 1등과의 거리 C12 (gap), 방 명장면 C13 (moments), 네 글자 유형 C25 (types), 방 계기판 C26 (meter), 축제일 C18 (festival),
 *   완벽한 주 C17 (perfect), 생성일 나이 C30 (age), 성장 줄무늬 C10 (stripes), 분포 상자 C20 (box), 등수 분포 C21 (ranks),
 *   주중 주말 C28 (weeksplit), 이번 주 노력 범위 C14 (effort), 컨디션 C19 (condition), 전투력 지수 C29 (power),
 *   레벨 기준 정렬 C15 (lvrace), 예상 적중 C27 (eta), 심볼 완성 지도와 숙제 연속 C22 C24 (symbols), 헥사 진행판 C23 (hexa), 너만 있는 것 C31 (only)
 * - 방 갱신 시각 + 멤버 마지막 점 + 매일 수집 시각 + 설정이 같으면 메모리 캐시 재사용
 * - app.ts 목록에서 roomsRoute 보다 앞
 */
import { scopeKey, viewOf } from '../room-view.ts';
import { isValidRoomCode, withPublicIds, type MapleRoomStore, type Room } from '../store.ts';
import { send, type Route } from '../http.ts';
import { bundleKey, jsonSafe } from '../derive/bundle.ts';
import { seasonOf, settingsKey, type RoomSettings, type Season } from '../room-settings.ts';
import { clipRoom, computeSeason, periodJson, periodKey, periodOf, recordSpan } from '../period.ts';
import { PeriodCache } from '../period-cache.ts';
import { buildRoom, isSeasonCharacter } from '../derive/exp.ts';
import { spectatorIds, withoutSpectators } from '../derive/member-prefs.ts';
import { awards } from '../derive/awards.ts';
import { headToHead } from '../derive/h2h.ts';
import { quadrant } from '../derive/quadrant.ts';
import { form } from '../derive/form.ts';
import { playStyle } from '../derive/play-style.ts';
import { expShare } from '../derive/exp-share.ts';
import { levelGauge } from '../derive/level-gauge.ts';
import { forecast } from '../derive/forecast.ts';
import { levelSplits } from '../derive/level-splits.ts';
import { leaderGap } from '../derive/leader-gap.ts';
import { moments } from '../derive/moments.ts';
import { growthType } from '../derive/growth-type.ts';
import { roomMeter } from '../derive/room-meter.ts';
import { festival } from '../derive/festival.ts';
import { perfectWeek } from '../derive/perfect-week.ts';
import { charAge } from '../derive/char-age.ts';
import { stripes } from '../derive/stripes.ts';
import { gainBox } from '../derive/gain-box.ts';
import { rankSpread } from '../derive/rank-spread.ts';
import { weekSplit } from '../derive/week-split.ts';
import { effortRange } from '../derive/effort-range.ts';
import { condition } from '../derive/condition.ts';
import { powerIndex } from '../derive/power-index.ts';
import { levelRace } from '../derive/level-race.ts';
import { etaCheck } from '../derive/eta-check.ts';
import { symbolMap } from '../derive/symbol-map.ts';
import { hexaProgress } from '../derive/hexa-progress.ts';
import { onlyYou } from '../derive/only-you.ts';
import { todayThresholds } from '../derive/thresholds.ts';
import { dailyMissions } from '../derive/daily-missions.ts';
import { yesterdayPodium } from '../derive/yesterday-podium.ts';
import { streakRisk } from '../derive/streak-risk.ts';
import { pairStreaks } from '../derive/pair-streaks.ts';
import { weekRace } from '../derive/week-race.ts';
import { weekBingo } from '../derive/week-bingo.ts';
import { weekVsLast } from '../derive/week-vs-last.ts';
import { thatDay } from '../derive/that-day.ts';
import { laurel } from '../derive/laurel.ts';
import { dailyFact } from '../derive/daily-fact.ts';
import { snapshotCount, withSnapshots } from '../collect/snapshot.ts';
import { demoSource } from './demo.ts';
import { roomProfile, sendIfUnavailable } from './derived.ts';
import type { GameProfile } from '../derive/profile.ts';
import { demoPrefs } from './member-prefs.ts';

export function spotlightBody(room: Pick<Room, 'name' | 'members'>, from: string, prefs: RoomSettings['prefs'] = {}, upTo?: string, profile?: GameProfile): unknown {
  const visible = room.members.filter((m) => !m.hidden);
  // 심볼, 헥사 스냅샷을 그날 점에 붙여 심볼 지도와 헥사 진행판이 읽게 (collect/snapshot.ts)
  const members = withSnapshots(visible).map((m) => ({ id: m.id, name: m.name, cls: m.cls, created: m.created, series: m.series ?? [] }));
  const droom = buildRoom({ name: room.name, members }, { virtualStart: (m) => isSeasonCharacter(m, from), ...(upTo ? { today: upTo } : {}), ...(profile ? { profile } : {}) });
  const today = droom.today;
  const comp = withoutSpectators(droom, spectatorIds(prefs));
  const compIds = new Set(comp.tracks.map((t) => t.id));
  return jsonSafe({
    today,
    from,
    members: droom.tracks.map((t) => ({ id: t.id, name: t.name, cls: t.cls })),
    awards: awards(comp, from, today),
    h2h: headToHead(comp, from, today),
    quadrant: quadrant(droom, from, today),
    form: form(droom, from, today),
    style: playStyle(droom, from, today),
    share: expShare(droom, from, today, spectatorIds(prefs)),
    gauge: levelGauge(droom, today),
    forecast: forecast(droom, today),
    splits: levelSplits(droom, from, today),
    // 3차 둘째 묶음 (C10~C30)
    gap: leaderGap(comp, from, today),
    moments: moments(droom, comp, from, today),
    types: growthType(droom, from, today),
    meter: roomMeter(droom, from, today),
    festival: festival(droom, from, today),
    perfect: perfectWeek(droom, from, today),
    age: charAge(droom, today),
    stripes: stripes(droom, from, today),
    box: gainBox(droom, from, today),
    ranks: rankSpread(comp, from, today),
    weeksplit: weekSplit(droom, from, today),
    effort: effortRange(droom, today),
    condition: condition(droom, from, today),
    power: powerIndex(droom, from, today),
    lvrace: levelRace(droom, from, today),
    eta: etaCheck(droom, from, today),
    symbols: symbolMap(droom, today),
    hexa: hexaProgress(droom, from, today),
    only: onlyYou(droom, from, today),
    // 4차 (매일 다시 열 이유, 주 마감)
    thresholds: todayThresholds(droom, compIds, from, today),
    missions: dailyMissions(droom, from, today),
    podium: yesterdayPodium(comp, from, today),
    risk: streakRisk(droom, from, today),
    pairs: pairStreaks(droom, from, today),
    week: weekRace(comp, from, today),
    bingo: weekBingo(droom, from, today),
    weekvs: weekVsLast(droom, from, today),
    thatday: thatDay(droom, compIds, from, today),
    laurel: laurel(comp, from, today),
    fact: dailyFact(droom, comp, from, today),
    // 4차 끝
  });
}

export function spotlightRoute(store: MapleRoomStore, demoPath: string): Route {
  // 방 기본과 보는 사람 기간을 따로 담음 (src/period-cache.ts, 점검 7차 하6)
  const cache = new PeriodCache<unknown>();

  function compute(id0: string, room: Room, season: Season, query: URLSearchParams, prefs?: RoomSettings['prefs']): unknown {
    const period = periodOf(room, query, season);
    const id = id0 + periodKey(period);
    const key = bundleKey(room) + '|sn' + snapshotCount(room.members) + '|run' + (room.lastRun?.at ?? 0) + settingsKey(room);
    const hit = cache.get(id, key, period);
    if (hit !== undefined) return hit;
    // past: 기간 끝이 가장 늦은 기록보다 앞 (지난 기간을 보는 중). 게이지와 예보가 「오늘」, 「내일」 대신 그날 기준으로 말함
    const last = recordSpan(room.members).last;
    const body = { ...(spotlightBody(clipRoom(withPublicIds(room), period), computeSeason(period, season).start, prefs ?? room.settings?.prefs ?? {}, period.to, roomProfile(store, room)) as object), period: periodJson(period), past: !!last && period.to < last };
    cache.set(id, key, period, body);
    return body;
  }

  return (req, res, url, parts) => {
    const demo = parts.length === 3 && parts[0] === 'api' && parts[1] === 'demo' && parts[2] === 'spotlight';
    const real = parts.length === 4 && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'spotlight';
    if (!demo && !real) return false;
    if (req.method !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    if (demo) {
      const src = demoSource(demoPath, url.searchParams.get('v'));
      send(res, 200, compute('demo' + src.variant, src.room, { start: src.seasonStart, end: null }, url.searchParams, demoPrefs(demoPath).prefs));
      return true;
    }
    const code = parts[2];
    const room = isValidRoomCode(code) ? viewOf(store, code, url.searchParams.get('game')) : null;
    if (!room) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    try {
      send(res, 200, compute(scopeKey(code, room.game!), room, seasonOf(room), url.searchParams));
    } catch (error) {
      if (!sendIfUnavailable(res, error, room.game)) throw error;
    }
    return true;
  };
}
