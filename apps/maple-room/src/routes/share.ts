/**
 * 공유 (WP8e). 단톡방 미리보기 주소와 성향 클럽.
 * - GET /s/:code          미리보기 전용 HTML. 방별 og:title (방 이름), og:description (오늘의 한 줄 + 이어달리기) 을 넣고 /#코드 로 넘김.
 *                         방 주소 (/#코드) 는 # 뒤라 서버가 방을 몰라 미리보기를 못 줌. 이 주소는 보기 링크와 같은 권한 (읽기만)
 * - GET /s/:code/og.png   미리보기 그림 (src/og-png.ts, 글자 없는 막대)
 * - GET /s/demo, /s/demo/og.png  모의 방
 * - GET /api/rooms/:code/clubs, /api/demo/clubs  성향 클럽 (derive/clubs.ts)
 * - 편집 키는 받지도 내보내지도 않음 (경로 조각은 코드 하나뿐). 쓰기 메서드는 405. 없는 방과 형식 밖 코드는 404
 * - 숨긴 멤버는 빠짐 (보기 링크와 같음). 응답은 그 방 값만, 다른 방 정보 없음
 * - 검색 제외: X-Robots-Tag 와 meta robots noindex
 * - app.ts 목록에서 roomsRoute 보다 앞 (/api/rooms/:code/clubs)
 */
import type { ServerResponse } from 'node:http';
import { isValidRoomCode, type MapleRoomStore, type Room } from '../store.ts';
import { SECURITY_HEADERS, send, type Route } from '../http.ts';
import { bundleKey, jsonSafe, seasonRace } from '../derive/bundle.ts';
import { seasonOf, settingsKey } from '../room-settings.ts';
import { relay, todayLine } from '../derive/room.ts';
import { seasonClubs } from '../derive/clubs.ts';
import { demoSource } from './demo.ts';
import { derivedRoomOf } from './votes.ts';
import { ogImage } from '../og-png.ts';

/** 화면 색 (public/js/core.js COLORS 와 같은 값, 같은 순서). 보이는 멤버 순서로 */
const COLORS = ['#d9622b', '#2b7bd9', '#2aa36b', '#a64bd1', '#d1a21f', '#d12b6e', '#1fa7b8', '#7a8c1c', '#8a5a3c', '#5b6bd6', '#c2549f', '#6f7a86'];
const DEFAULT_ORIGIN = 'https://maple.mascari4615.com';
const DESC_MAX = 160;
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
/** 제어 문자와 줄 구분 문자 (U+2028, U+2029) */
const CONTROL = new RegExp('[' + String.fromCharCode(0x2028, 0x2029) + ']|[\x00-\x1f\x7f]', 'g');
/** 제어 문자 빼고 한 줄로, 길이 자름 */
const oneLine = (s: string, max: number): string => {
  const t = [...s.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim()];
  return t.length > max ? t.slice(0, max - 1).join('') + '…' : t.join('');
};

type Loaded = { id: string; room: Pick<Room, 'name' | 'members'> & Partial<Room>; seasonStart: string; seasonEnd?: string | null };

/** 미리보기 문구. 방 이름, 오늘의 한 줄 (닉네임 포함, 사용자 결정 추천안), 이어달리기 */
export function shareMeta(room: Pick<Room, 'name' | 'members'>, seasonStart: string): { title: string; description: string } {
  const droom = derivedRoomOf(room, seasonStart);
  const line = todayLine(droom);
  const desc = droom.tracks.length ? `${line.text}. ${relay(droom).text}` : line.text;
  return { title: oneLine(room.name || '메이플 친구방', 60), description: oneLine(desc, DESC_MAX) };
}

export function sharePage(code: string, room: Pick<Room, 'name' | 'members'>, seasonStart: string, origin: string): string {
  const { title, description } = shareMeta(room, seasonStart);
  const target = `/#${code}`;
  const page = `${origin}/s/${code}`;
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<title>${escAttr(title)} - 메이플 친구방</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="메이플 친구방">
<meta property="og:title" content="${escAttr(title)}">
<meta property="og:description" content="${escAttr(description)}">
<meta property="og:url" content="${escAttr(page)}">
<meta property="og:image" content="${escAttr(page)}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${escAttr(target)}">
</head><body><p><a href="${escAttr(target)}">${escAttr(title)} 방으로 가기</a></p></body></html>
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
  const clubCache = new Map<string, { key: string; body: unknown }>();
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
    const room = isValidRoomCode(code) ? store.getRoom(code) : null;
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
    if (clubs) {
      const hit = clubCache.get(got.id);
      if (hit && hit.key === key) send(res, 200, hit.body);
      else {
        const droom = derivedRoomOf(got.room, got.seasonStart);
        const body = jsonSafe({ name: droom.name, today: droom.today, ...seasonClubs(droom, got.seasonStart, got.seasonEnd && got.seasonEnd < droom.today ? got.seasonEnd : droom.today) });
        remember(clubCache, got.id, { key, body });
        send(res, 200, body);
      }
      return true;
    }
    if (parts.length === 2) {
      sendHtml(res, sharePage(code, got.room, got.seasonStart, origin), method === 'HEAD');
      return true;
    }
    let hit = pngCache.get(got.id);
    if (!hit || hit.key !== key) {
      hit = { key, png: ogImage(ogBars(got.room, got.seasonStart, got.seasonEnd ?? null)) };
      remember(pngCache, got.id, hit);
    }
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'image/png', 'Content-Length': hit.png.length, 'Cache-Control': 'public, max-age=600', 'Content-Security-Policy': "default-src 'none'; sandbox" });
    res.end(method === 'HEAD' ? undefined : hit.png);
    return true;
  };
}
