/**
 * 공유 (WP8e). 단톡방 미리보기 주소와 성향 클럽.
 * - GET /s/:code          미리보기 전용 HTML. og:title 은 사이트 이름 「KarmoGG」 만, og:description 없음 (방 이름, 닉네임,
 *                         오늘의 한 줄을 넣지 않음, 사용자 2026-12-18 결정). 그림은 글자 없는 막대. /#코드 로 넘김.
 *                         방 주소 (/#코드) 는 # 뒤라 서버가 방을 몰라 미리보기를 못 줌. 이 주소는 보기 링크와 같은 권한 (읽기만)
 * - GET /s/:code/og.png   미리보기 그림 (src/og-png.ts, 글자 없는 막대). 페이지는 ?v=<판> 을 붙여 가리킴, 그 판만 10분 캐시
 * - GET /s/demo, /s/demo/og.png  모의 방
 * - GET /api/rooms/:code/clubs, /api/demo/clubs  성향 클럽 (derive/clubs.ts)
 * - 편집 키는 받지도 내보내지도 않음 (경로 조각은 코드 하나뿐). 쓰기 메서드는 405. 없는 방과 형식 밖 코드는 404
 * - 숨긴 멤버는 빠짐 (보기 링크와 같음). 응답은 그 방 값만, 다른 방 정보 없음
 * - 검색 제외: X-Robots-Tag 와 meta robots noindex
 * - app.ts 목록에서 roomsRoute 보다 앞 (/api/rooms/:code/clubs)
 */
import crypto from 'node:crypto';
import { viewOf } from '../room-view.ts';
import type { ServerResponse } from 'node:http';
import { isValidRoomCode, type MapleRoomStore, type Room } from '../store.ts';
import { SECURITY_HEADERS, send, type Route } from '../http.ts';
import { bundleKey, jsonSafe, seasonRace } from '../derive/bundle.ts';
import { seasonOf, settingsKey } from '../room-settings.ts';
import { seasonClubs } from '../derive/clubs.ts';
import { demoSource } from './demo.ts';
import { derivedRoomOf } from './votes.ts';
import { ogImage } from '../og-png.ts';
import { clipRoom, periodJson, periodKey, periodOf } from '../period.ts';
import { PeriodCache } from '../period-cache.ts';

/** 화면 색 (public/css/tokens.css --p1..--p12 어두운 판, core.js COLORS 기본값과 같은 값, 같은 순서). 보이는 멤버 순서로 */
const COLORS = ['#5ea8ff', '#b892ff', '#38c9d6', '#ef7ad4', '#bcd64a', '#8a9cff', '#a9d4ff', '#d9c2ff', '#3b93b0', '#b65cc8', '#8fa34a', '#9aa3b5'];
const DEFAULT_ORIGIN = 'https://maple.mascari4615.com';
const CACHE_MAX = 32;

/** og:image 는 절대 주소가 필요. MAPLE_ROOM_ORIGIN (https 출처만) 이 없으면 운영 주소 */
export function publicOrigin(raw: string | undefined = process.env.MAPLE_ROOM_ORIGIN): string {
  try {
    const u = new URL(raw ?? '');
    if ((u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1') && u.origin !== 'null') return u.origin;
  } catch {
    /* 기본값 */
  }
  return DEFAULT_ORIGIN;
}

export const escAttr = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

type Loaded = { id: string; room: Pick<Room, 'name' | 'members'> & Partial<Room>; seasonStart: string; seasonEnd?: string | null };

/** 미리보기 제목. 사이트 이름만 (방마다 같은 값, 방 정보가 단톡방 미리보기에 안 나감) */
export const SHARE_TITLE = 'KarmoGG';

/**
 * ver = 그림 판 (방 묶음 열쇠 해시). 그림 주소에 붙여 멤버 숨김이나 기록이 바뀌면 주소가 바뀜 (앞단 캐시의 옛 그림을 안 씀, 점검 8차 하4)
 */
export function sharePage(code: string, origin: string, ver = ''): string {
  const title = SHARE_TITLE;
  const target = `/#${code}`;
  const page = `${origin}/s/${code}`;
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<title>${escAttr(title)}</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="${escAttr(title)}">
<meta property="og:title" content="${escAttr(title)}">
<meta property="og:url" content="${escAttr(page)}">
<meta property="og:image" content="${escAttr(page)}/og.png${ver ? `?v=${escAttr(ver)}` : ''}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${escAttr(target)}">
</head><body><p><a href="${escAttr(target)}">방 열기</a></p></body></html>
`;
}

/** 미리보기 그림 막대: 보이는 멤버의 시즌 증가 (방 최고 대비), 긴 순 */
export function ogBars(room: Pick<Room, 'name' | 'members'>, seasonStart: string, seasonEnd: string | null = null) {
  const droom = derivedRoomOf(room, seasonStart);
  // 시즌 끝날이 지났으면 그날에서 멈춘 레이스 (/derived 와 같은 값)
  const race = seasonRace(droom, seasonStart, seasonEnd && seasonEnd < droom.today ? seasonEnd : droom.today);
  const vals = race.lines.map((l, i) => ({ color: COLORS[i % COLORS.length], v: [...l.values].reverse().find((x) => x != null) ?? 0 }));
  const max = Math.max(0, ...vals.map((x) => x.v));
  return vals.map((x) => ({ color: x.color, value: max > 0 ? x.v / max : 0 })).sort((a, b) => b.value - a.value);
}

const PAGE_CSP_SHARE = "default-src 'none'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function sendHtml(res: ServerResponse, body: string, head: boolean): void {
  const buf = Buffer.from(body);
  res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': buf.length, 'Content-Security-Policy': PAGE_CSP_SHARE });
  res.end(head ? undefined : buf);
}

export function shareRoute(store: MapleRoomStore, demoPath: string, origin: string = publicOrigin()): Route {
  const pngCache = new Map<string, { key: string; png: Buffer }>();
  // 클럽은 방 기본과 보는 사람 기간을 따로 담음 (src/period-cache.ts, 점검 7차 하6)
  const clubCache = new PeriodCache<unknown>();
  const remember = <T>(m: Map<string, { key: string } & T>, id: string, v: { key: string } & T) => {
    m.delete(id);
    m.set(id, v);
    if (m.size > CACHE_MAX) m.delete(m.keys().next().value!);
  };

  const load = (code: string, v: string | null = null): Loaded | null => {
    // 모의 방은 원본 한 벌 (routes/demo.ts demoSource). 클럽 API 는 ?v= 변형도
    if (code === 'demo') {
      const src = demoSource(demoPath, v);
      return { id: 'demo' + src.variant, room: src.room, seasonStart: src.seasonStart };
    }
    const room = isValidRoomCode(code) ? viewOf(store, code) : null;
    return room ? { id: code, room, seasonStart: seasonOf(room).start, seasonEnd: seasonOf(room).end } : null;
  };

  return (req, res, url, parts) => {
    const page = parts[0] === 's' && (parts.length === 2 || (parts.length === 3 && parts[2] === 'og.png'));
    const clubs = (parts.length === 3 && parts[0] === 'api' && parts[1] === 'demo' && parts[2] === 'clubs') || (parts.length === 4 && parts[0] === 'api' && parts[1] === 'rooms' && parts[3] === 'clubs');
    if (parts[0] === 's' && !page) {
      send(res, 404, { error: 'not_found' });
      return true;
    }
    if (!page && !clubs) return false;
    const method = req.method ?? 'GET';
    if (method !== 'GET' && !(page && method === 'HEAD')) {
      send(res, 405, { error: 'method' });
      return true;
    }
    const code = page ? parts[1] : parts[1] === 'demo' ? 'demo' : parts[2];
    // /api/rooms/demo/clubs 같은 형식 밖 코드는 모의 방으로 새지 않게
    if (!page && parts[1] === 'rooms' && !isValidRoomCode(code)) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    const got = load(code, clubs ? url.searchParams.get('v') : null);
    if (!got) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    const key = bundleKey(got.room as Room) + settingsKey(got.room);
    // 그림 판: 열쇠 해시 12자 (열쇠에는 멤버 id 조각이 있어 그대로 안 냄)
    const ver = crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
    const roomSeason = { start: got.seasonStart, end: got.seasonEnd ?? null };
    if (clubs) {
      // 클럽 API 는 보는 사람 기간 (?from&to) 을 받음. 미리보기 (/s/) 는 늘 방 기본 (src/period.ts)
      const period = periodOf(got.room as Room, url.searchParams, roomSeason);
      const cid = got.id + periodKey(period);
      const hit = clubCache.get(cid, key, period);
      if (hit !== undefined) send(res, 200, hit);
      else {
        // 시즌 일수와 시즌 캐릭터 판정은 방 시즌, 계산 창만 보는 사람 기간 (점검 7차 중2)
        const droom = derivedRoomOf(clipRoom(got.room, period), roomSeason.start, period.to);
        const body = jsonSafe({ name: droom.name, today: droom.today, ...seasonClubs(droom, roomSeason.start, droom.today, period.from), period: periodJson(period) });
        clubCache.set(cid, key, period, body);
        send(res, 200, body);
      }
      return true;
    }
    if (parts.length === 2) {
      sendHtml(res, sharePage(code, origin, ver), method === 'HEAD');
      return true;
    }
    let hit = pngCache.get(got.id);
    if (!hit || hit.key !== key) {
      hit = { key, png: ogImage(ogBars(clipRoom(got.room, periodOf(got.room as Room, null, roomSeason)), got.seasonStart, got.seasonEnd ?? null)) };
      remember(pngCache, got.id, hit);
    }
    // 지금 판 주소 (?v=지금 열쇠) 만 앞단에 10분. 판 없는 옛 주소와 지난 판 주소는 매번 확인 (숨긴 멤버 막대가 캐시에 남지 않게)
    const cache = url.searchParams.get('v') === ver ? 'public, max-age=600' : 'no-cache';
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'image/png', 'Content-Length': hit.png.length, 'Cache-Control': cache, 'Content-Security-Policy': "default-src 'none'; sandbox" });
    res.end(method === 'HEAD' ? undefined : hit.png);
    return true;
  };
}
