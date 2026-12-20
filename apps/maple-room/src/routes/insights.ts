/**
 * 기록 해설 묶음 API (2차 아이디어 묶음 2). 저장된 기록에서 계산만, 넥슨 호출 0, 쓰기 없음.
 * - GET /api/rooms/:code/insights  보기 링크로 읽기, 숨긴 멤버 제외, 멤버는 공개 id, 이름, 직업만 (ocid 없음)
 * - GET /api/demo/insights         모의 방 (?v=day1|day2|empty 는 routes/demo.ts demoSource). 전투력 표본은 fixtures/demo-power-sample.json (가상)
 * - 담는 것: 단계형 칭호 B8 (tiers), 점수 분해 B12 (scoreParts), 성장 궁합 B16 (chemistry), 구간 최고 B17 (runs),
 *   한 줄 해설 B18 (notes), 고지 사다리 B19 (ladder), 활동 링 B23 (rings), 사건 표식 B27 (markers),
 *   전투력 백분위 B7 (powerRank), 하루 경계 B11 (boundary)
 * - 전투력 백분위 표본은 서비스의 모든 방 (이름 없이 레벨과 전투력만, 10분 메모리 캐시). 이 방 멤버 값을 먼저 넣어
 *   같은 캐릭터가 다른 방에 옛 값으로 있어도 지금 값으로 한 번만 셈
 * - 방 갱신 시각 + 멤버 마지막 점 + 매일 수집 시각 (어제 점을 확정값으로 바꿈) + 스냅샷 수 + 설정 + 표본 지문이 같으면 메모리 캐시 재사용.
 *   방 기본과 보는 사람 기간은 따로 담음 (src/period-cache.ts, 공개 모의 경로로 기간을 바꿔 불러도 방 기본 결과가 안 밀림)
 * - 응답 seasonStart 는 늘 방 시즌 시작일. 보는 사람 기간의 시작은 period.from (계산 창만 기간)
 * - app.ts 목록에서 roomsRoute 보다 앞
 */
import { scopeKey, viewOf } from '../room-view.ts';
import fs from 'node:fs';
import path from 'node:path';
import { isValidRoomCode, withPublicIds, type MapleRoomStore, type Room } from '../store.ts';
import { send, type Route } from '../http.ts';
import { bundleKey, jsonSafe } from '../derive/bundle.ts';
import { addDays, kstDate } from '../derive/common.ts';
import { seasonOf, settingsKey, type Season } from '../room-settings.ts';
import { clipRoom, computeSeason, periodJson, periodKey, periodOf } from '../period.ts';
import { buildRoom, isSeasonCharacter, lastOnOrBefore } from '../derive/exp.ts';
import { equipNewsInputs } from '../collect/equipment.ts';
import { snapshotCount, withSnapshots } from '../collect/snapshot.ts';
import { DAILY_RUN_AFTER_MIN_KST } from '../collect/daily-run.ts';
import { tiersWithSkips, type Challenge } from '../derive/double-challenge.ts';
import { scoreParts } from '../derive/score-parts.ts';
import { chemistry } from '../derive/chemistry.ts';
import { bestRunsBoard } from '../derive/best-runs.ts';
import { dayNotes } from '../derive/day-note.ts';
import { ladder } from '../derive/ladder.ts';
import { accessFrom, ringsBoard } from '../derive/rings.ts';
import { markers } from '../derive/markers.ts';
import { powerRank, POWER_RANK_RULES, type PowerSample } from '../derive/power-rank.ts';
import { dayBoundary } from '../derive/day-boundary.ts';
import { demoSource } from './demo.ts';
import { demoPrefs } from './demo.ts';
import { PeriodCache } from '../period-cache.ts';

/** 전 방 전투력 표본 캐시 (ms) */
const SAMPLE_TTL = 10 * 60 * 1000;

type SourceMember = Room['members'][number];

export function insightsBody(room: Pick<Room, 'name' | 'members'>, seasonStart: string, samples: PowerSample[], upTo?: string, challenges: Challenge[] = []): unknown {
  const visible = withSnapshots(room.members.filter((m) => !m.hidden));
  const members = visible.map((m) => ({ id: m.id, name: m.name, cls: m.cls, created: m.created, series: m.series ?? [] }));
  const droom = buildRoom({ name: room.name, members }, { virtualStart: (m) => isSeasonCharacter(m, seasonStart), ...(upTo ? { today: upTo } : {}) });
  const today = droom.today;
  const equip = equipNewsInputs(visible).map((e) => ({ d: e.d, memberId: e.memberId, kind: e.line.kind, score: e.line.score, text: e.line.text }));
  const first = droom.tracks.flatMap((t) => t.days.filter((x) => !x.virtual).map((x) => x.d)).sort()[0] ?? today;
  // 지금 레벨과 전투력: 마지막 실제 점의 레벨, 전투력은 그 점에 없으면 14일 안 마지막 값 (표본과 같은 기준)
  const now = droom.tracks.map((t) => {
    const p = lastOnOrBefore(t, today);
    const pw = [...t.days].reverse().find((x) => !x.virtual && !x.filled && x.power != null && x.d >= addDays(today, -(POWER_RANK_RULES.freshDays - 1)));
    return { memberId: t.id, lv: p && !p.virtual ? p.lv : null, power: pw?.power ?? null };
  });
  return jsonSafe({
    today,
    seasonStart,
    members: droom.tracks.map((t) => ({ id: t.id, name: t.name, cls: t.cls })),
    // 두 배 도전 성공은 한 칸 건너뛰기 (2차 B26, /prefs 전시대와 같은 셈)
    tiers: tiersWithSkips(droom, seasonStart, challenges, today),
    scoreParts: scoreParts(droom, today),
    chemistry: chemistry(droom, today, seasonStart),
    runs: bestRunsBoard(droom, today),
    notes: dayNotes(droom, today),
    ladder: ladder(droom, today),
    rings: ringsBoard(droom, accessFrom(visible), today),
    markers: markers(droom, equip, first > seasonStart ? first : seasonStart, today),
    powerRank: powerRank(now, samples),
    boundary: dayBoundary(visible, DAILY_RUN_AFTER_MIN_KST),
  });
}

/** 한 방의 표본 (보이는 멤버, today 까지 최근 14일 안 마지막 전투력). 열쇠 = ocid (없으면 내부 id) */
export function roomSamples(members: SourceMember[], today: string): PowerSample[] {
  const out: PowerSample[] = [];
  const from = addDays(today, -(POWER_RANK_RULES.freshDays - 1));
  for (const m of members) {
    if (m.hidden) continue;
    const p = [...m.series].reverse().find((x) => typeof x.power === 'number' && x.power > 0 && x.d >= from && x.d <= today);
    if (!p) continue;
    out.push({ key: m.ocid ?? m.id, lv: p.lv, power: p.power as number });
  }
  return out;
}

export function insightsRoute(store: MapleRoomStore, demoPath: string, options: { now?: () => number; cache?: PeriodCache<unknown> } = {}): Route {
  const now = options.now ?? (() => Date.now());
  // 방 기본 32칸, 보는 사람 기간 8칸 (점검 7차 하6). 시험은 options.cache 로 크기를 봄
  const cache = options.cache ?? new PeriodCache<unknown>();
  let sample: { at: number; byRoom: Map<string, PowerSample[]>; print: string } | null = null;

  /** 방별 표본 (10분 캐시). print = 표본 지문 (수와 전투력 합), 바뀔 때만 계산 캐시가 무효 */
  function roomsSample() {
    if (sample && now() - sample.at < SAMPLE_TTL) return sample;
    const today = kstDate(now());
    const codes = typeof store.dailyOrder === 'function' ? store.dailyOrder() : [];
    const byRoom = new Map(codes.map((c) => [c, roomSamples(store.getRoom(c)?.members ?? [], today)]));
    const all = [...byRoom.values()].flat();
    sample = { at: now(), byRoom, print: all.length + ':' + all.reduce((a, s) => a + s.power, 0) };
    return sample;
  }

  function compute(id0: string, room: Room, roomSeason: Season, query: URLSearchParams, samples: PowerSample[], extraKey: string, challenges: Challenge[]): unknown {
    // 기간 (src/period.ts): 방 시즌 또는 보는 사람 기간, 끝 뒤 기록은 잘라서
    const period = periodOf(room, query, roomSeason);
    const windowStart = computeSeason(period, roomSeason).start;
    const id = id0 + periodKey(period);
    const eq = room.members.reduce((n, m) => n + (m.equipment?.news?.length ?? 0), 0);
    const key = bundleKey(room) + '|eq' + eq + '|sn' + snapshotCount(room.members) + '|run' + (room.lastRun?.at ?? 0) + '|s' + roomSeason.start + settingsKey(room) + extraKey;
    const hit = cache.get(id, key, period);
    if (hit !== undefined) return hit;
    // 계산 창은 기간 시작, 응답의 seasonStart 는 방 시즌 (records 와 같은 약속, 점검 7차 중2)
    const body = { ...(insightsBody(clipRoom(withPublicIds(room), period), windowStart, samples, period.to, challenges) as object), seasonStart: roomSeason.start, period: periodJson(period) };
    cache.set(id, key, period, body);
    return body;
  }

  return (req, res, url, parts) => {
    const demo = parts.length === 3 && parts[0] === 'api' && parts[1] === 'demo' && parts[2] === 'insights';
    const real = parts.length === 4 && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'insights';
    if (!demo && !real) return false;
    if (req.method !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    if (demo) {
      const src = demoSource(demoPath, url.searchParams.get('v'));
      const fake = demoSamples(path.join(path.dirname(demoPath), 'demo-power-sample.json'));
      const last = src.room.members.flatMap((m) => m.series.map((p) => p.d)).sort().pop() ?? src.seasonStart;
      send(res, 200, compute('demo' + src.variant, src.room, { start: src.seasonStart, end: null }, url.searchParams, [...roomSamples(src.room.members, last), ...fake], '|f' + fake.length, demoPrefs(demoPath, src.from).challenges ?? []));
      return true;
    }
    const code = parts[2];
    const room = isValidRoomCode(code) ? viewOf(store, code, url.searchParams.get('game')) : null;
    if (!room) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    const s = roomsSample();
    // 이 방 멤버를 먼저 (같은 캐릭터가 다른 방에 있으면 dedupe 가 앞의 것만 남김). 이 방은 지금 기록으로 다시
    const samples = [...roomSamples(room.members, kstDate(now())), ...[...s.byRoom.entries()].filter(([c]) => c !== code).flatMap(([, list]) => list)];
    send(res, 200, compute(scopeKey(code, room.game!), room, seasonOf(room), url.searchParams, samples, '|p' + s.print, room.settings?.challenges ?? []));
    return true;
  };
}

let demoCache: { file: string; mtimeMs: number; list: PowerSample[] } | null = null;

/** 모의 표본 (가상 캐릭터 레벨과 전투력). 없거나 깨졌으면 빈 목록 */
function demoSamples(file: string): PowerSample[] {
  try {
    const mtimeMs = fs.statSync(file).mtimeMs;
    if (demoCache?.file === file && demoCache.mtimeMs === mtimeMs) return demoCache.list;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { samples: Array<[number, number]> };
    const list = raw.samples.map(([lv, power], i) => ({ key: `sample-${i}`, lv, power }));
    demoCache = { file, mtimeMs, list };
    return list;
  } catch {
    return [];
  }
}
