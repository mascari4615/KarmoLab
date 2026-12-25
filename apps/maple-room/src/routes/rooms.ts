/**
 * 방 API. 로그인 없이 씀 (로그인은 라이엇 ID 권한에만), 보기 = 방 코드 (10자 무작위), 편집 = 방 코드 + 편집 키 (32자).
 * - 편집 키는 X-Edit-Key 머리글로. 주소창에는 # 뒤에만 있어 서버 기록과 Referer 에 안 남음
 * - 방 목록 API 없음 (검색 제외 정책)
 *
 * - 방 하나에 게임이 섞임: 멤버마다 game. 응답의 멤버, 갱신 시각은 한 게임 보기 (room-view.ts), games = 멤버가 있는 게임 목록
 * - POST /api/rooms                               { name, game? }   -> 방 + editKey (이때 한 번만). Content-Type application/json 필수 (본문이 비어도). game 은 기본 게임 힌트만 (생략 가능), 모르거나 준비 중이면 400 game_unavailable
 * - GET  /api/rooms/:code?game=<id>                                 -> 방 (그 게임 보기, 생략 = 기본 게임). 6시간 지난 방은 자동 갱신 시작
 * - POST /api/rooms/:code/members                 { nickname, game? } -> 방 (편집 키), 넣은 게임 보기. game 생략 = '#' 있으면 tft (라이엇 ID), 아니면 maple.
 *   운영의 tft 추가 (편집 키만으로는 403 owner_only): X-Owner-Secret 또는 운영자 로그인 (편집 키 없이도 됨),
 *   또는 로그인 + 편집 키 + 소유자가 만든 방 (ownerMade). tft 방 만들기는 앞의 둘만. 멤버가 새로 들어오는 길은 여기 하나
 * - POST /api/rooms/:code/members/:id/person { with: id | null } 또는 { name } -> 방 응답. 같은 사람으로 묶기, 빼기, 묶음 이름 (편집 키)
 * - POST /api/rooms/:code/members/:id/me { on } -> { ok }: 「이게 나」 고르기 (src/me.ts). 로그인만 필요, 고른 본인에게만 보임
 * - POST /api/rooms/:code/members/:id/claim { step: start | check | release } -> { image } 또는 { ok }: 라이엇 계정 본인 확인. 로그인만 필요, 편집 키 불필요 (편집 키는 풀기만)
 * - POST /api/rooms/:code/members/:id/alts                         -> { alts: [{ name, cls, id? }] } 유니온 챔피언의 캐릭터 이름 (편집 키, 넥슨 호출 1). id = 이미 방에 있음
 * - POST /api/rooms/:code/steam-friends                            -> { friends: [{ id, name, n, image?, closed? }], hidden? } (편집 키). 방의 스팀 멤버와 친구인데 방에 없는 사람
 * - POST /api/rooms/:code/members/:id/mates                        -> { mates: [{ riotId, games }] } (롤토체스를 추가할 수 있는 사람만). 최근 20판에서 2판 이상 같이 한 방 밖 사람. 저장 안 함
 * - POST /api/rooms/:code/members/:id/hidden      { hidden }        -> 방 (편집 키), 그 멤버 게임 보기. 기록은 남김. id = 공개 id
 * - POST /api/rooms/:code/refresh                 { game? }         -> 방 (편집 키). game 또는 ?game 생략 = 기본 게임
 */
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidMemberId, isValidMemberInput, isValidRoomCode, publicId, type MapleRoomStore, type Member, type Room } from '../store.ts';
import { clientIp, isJsonRequest, normalizeIp, readJson, send, type Route } from '../http.ts';
import { accountOf, mayEdit } from '../editors.ts';
import { equipmentView } from '../collect/equipment.ts';
import { registerImage } from './img.ts';
import { DEFAULT_GAME, GAMES, isAvailableGame } from '../games/registry.ts';
import { gameIds } from '../games/registry.ts';
import type { GameId } from '../games/adapter.ts';
import { detectGame } from '../store.ts';
import { publicRecent } from '../games/tft/recent.ts';
import type { SessionAccount } from '../session.ts';
import { mineOf } from '../me.ts';
import { tftHome, type TftHome } from '../games/tft/together.ts';
import { memberGame, pickGame, roomGames, roomView } from '../room-view.ts';
import { lolHome } from '../games/lol/log.ts';
import { isRiotGame } from '../games/play.ts';
import { featIcon, steamHeader, steamHero, type SteamFeat } from '../games/steam.ts';
import { steamHome } from '../games/steam-home.ts';

export interface RoomsOptions {
  /** 설정돼 있으면 롤토체스 방 생성과 라이엇 ID 추가에 X-Owner-Secret 머리글 필요 (owner-secret.ts). 메이플 방은 누구나, 대신 소유자 몫을 남김 */
  ownerSecret?: string;
  /** 롤토체스를 모두에게 엶 (MAPLE_ROOM_TFT_OPEN=true). Riot 운영용 키 승인 전에는 끔 */
  tftOpen?: boolean;
  /** 루프백으로만 듣는 서버. CF-Connecting-IP 신뢰 */
  trustProxy?: boolean;
  /** 요청의 로그인 계정 (session.ts 쿠키). 없으면 모두 로그아웃 */
  viewer?: (req: IncomingMessage) => SessionAccount | null;
}

/** 이 요청에 롤토체스 추가가 닫혀 있을 때 화면에 실을 표시. needsLogin = 로그아웃이라 로그인 안내 */
interface TftGate {
  ownerAdds?: true;
  needsLogin?: true;
}

/** 체형이 작아 머리가 낮은 로스트아크 직업 */
const LOA_SMALL = new Set(['도화가', '기상술사', '환수사']);
/** 그림 종류 = 화면이 자르는 법. 스팀은 사진, 로스트아크는 전신 그림 (posek = 작은 체형) */
export const imageKind = (m: Member) => (m.steamId ? 'icon' : memberGame(m) === 'loa' ? (LOA_SMALL.has(m.cls) ? 'posek' : 'pose') : 'char');

/** 화면에 내보내는 멤버 필드만. ocid 와 그 앞 12자, 못 받은 날짜 목록은 서버 전용. id 는 무작위 공개 id */
function publicMember(m: Member, store: MapleRoomStore, home: TftHome | null) {
  // 메이플 = 넥슨 캐릭터 그림, TFT = Data Dragon 프로필 아이콘. 둘 다 같은 출처 대리 경로로만
  const image = registerImage(m.image, imageKind(m)) ?? registerImage(store.profileIconUrlOf(m), 'icon');
  return {
    id: publicId(m),
    name: m.name,
    // TFT 멤버만: 'gameName#tag'. 같은 gameName 의 다른 태그를 화면이 구분하는 값 (메이플 응답은 그대로)
    ...(m.riotId ? { riotId: m.riotId } : {}),
    ...(m.steamId ? { steamId: m.steamId } : {}),
    cls: m.cls,
    world: m.world,
    guild: m.guild,
    created: m.created,
    series: m.series,
    // TFT 최근 판: 지금 시즌의 시각과 등수만 (판 id 는 서버 전용)
    ...(m.recent ? publicRecent(m.recent, home?.season ?? null, home?.since) : {}),
    // 그림은 같은 출처 대리 경로로만 (넥슨, Data Dragon URL 은 안 나감)
    ...(image ? { image } : {}),
    ...(m.hidden ? { hidden: true } : {}),
    ...(m.warning ? { warning: m.warning } : {}),
    // 장비는 소식과 비교 카드만 (스냅샷은 서버 전용)
    ...(m.equipment ? { equipment: equipmentView(m.equipment) } : {}),
  };
}

/**
 * 큰 그림을 겹치지 않게 나눔: 순위 순으로, 앞사람이 쓴 그림이면 그 사람이 다음으로 많이 쓴 챔피언. 남은 것이 없으면 겹쳐도 첫 그림
 * ranked = 순위 순 [멤버 id, 많이 쓴 순 그림]. 같은 기록이면 늘 같은 결과
 */
export function spreadArt<T extends { art: string | null }>(ranked: Array<[string, T[]]>): Map<string, T | undefined> {
  const used = new Set<string | null>();
  return new Map(ranked.map(([id, list]) => {
    const pick = list.find((c) => !used.has(c.art)) ?? list[0];
    if (pick) used.add(pick.art);
    return [id, pick];
  }));
}

/** 롤토체스 첫 화면 재료. 그림은 모두 같은 출처 대리 경로로, 이름을 모르는 챔피언은 champs 에 없음 */
function tftView(home: TftHome, members: Member[], store: MapleRoomStore) {
  const champs: Record<string, { name: string; icon: string | null; cost?: number }> = {};
  for (const { u } of [...home.together.flatMap((g) => g.r), ...Object.values(home.recent).flat()]) for (const [id] of u) {
    const c = champs[id] ? undefined : store.championOf(id);
    if (c) champs[id] = { name: c.name, icon: registerImage(c.icon, 'icon'), ...(c.cost ? { cost: c.cost } : {}) };
  }
  // 배치 전 (점수 0) 은 맨 뒤, 점수가 같으면 방에 넣은 순
  const score = (m: Member) => m.series.at(-1)?.lv ?? 0;
  const arts = spreadArt([...members].sort((a, b) => score(b) - score(a)).map((m) => {
    const id = publicId(m);
    return [id, (home.favorites[id] ?? []).flatMap((c) => store.championOf(c) ?? []).filter((c) => c.art)];
  }));
  const people = Object.fromEntries(
    members.map((m) => {
      const id = publicId(m), art = arts.get(id);
      return [id, { emblem: registerImage(store.emblemUrlOf(m), 'icon'), art: registerImage(art?.art, 'art'), artName: art?.name ?? null, stars: home.stars[id] ?? 0 }];
    }),
  );
  return { season: home.season, together: home.together, recent: home.recent, style: home.style, quits: home.quits, shift: home.shift, company: home.company, champs, people };
}

/** 롤 화면 재료. 챔피언 번호를 이름과 그림으로 */
function lolView(room: Room, members: Member[], store: MapleRoomStore) {
  // 물음표 핑을 끈 사람은 모든 계정의 핑을 뺌. 켠 것은 계정마다 적혀 있고 사람은 묶음으로 봄 (routes/crew.ts deep 과 같은 규칙)
  const hushed = (id: string) => (room.people?.find((p) => p.members.includes(id))?.members ?? [id]).some((x) => room.quiet?.[x]?.includes('ping'));
  const noPings = (log: Member['lol']) => log && { ...log, games: log.games.map(({ pg: _, ...g }) => g) };
  const home = lolHome(members.map((m) => ({ id: publicId(m), log: hushed(publicId(m)) ? noPings(m.lol) : m.lol })));
  const champs: Record<string, { name: string; icon: string | null }> = {};
  for (const { c } of [...Object.values(home.recent).flat(), ...Object.values(home.favorites).flat(), ...home.together.flatMap((g) => g.r)]) {
    const hit = champs[c] ? undefined : store.lolChampionOf(c);
    if (hit) champs[c] = { name: hit.name, icon: registerImage(hit.icon, 'icon') };
  }
  const people = Object.fromEntries(members.map((m) => {
    const id = publicId(m);
    const top = home.favorites[id]?.[0];
    return [id, { emblem: registerImage(store.emblemUrlOf(m), 'icon'), art: registerImage(top && store.lolChampionOf(top.c)?.art, 'art') }];
  }));
  return { ...home, champs, people };
}

/** 스팀 화면 재료. 이름과 그림은 화면에 나오는 게임만 */
function steamView(members: Member[], store: MapleRoomStore) {
  const shop = store.steamShop;
  shop?.want(new Set(members.flatMap((m) => Object.keys(m.steam?.games ?? {}))));
  const { names, feats, ...home } = steamHome(members.map((m) => ({ id: publicId(m), log: m.steam })), (app) => shop?.get(app));
  const games = Object.fromEntries(Object.entries(names).map(([id, name]) => [id, { name, image: registerImage(steamHeader(id, shop?.get(id)?.header), 'art') }]));
  const withIcon = <T extends SteamFeat>({ i: _, ...f }: T, icon: string | null) => ({ ...f, icon: registerImage(icon, 'icon') });
  const art = Object.fromEntries(Object.entries(home.people).map(([id, p]) => {
    const app = p.two[0]?.[0] || p.top[0]?.[0];
    return [id, app ? registerImage(steamHero(app, shop?.get(app)?.hero), 'art') : null];
  }));
  return { ...home, feats: { recent: feats.recent.map((f) => withIcon(f, featIcon(f))), rare: feats.rare.map((f) => withIcon(f, featIcon(f))) }, games, art };
}

/** 로스트아크 화면 재료. 아이템 레벨과 전투력은 멤버의 하루 점에 있음 */
const loaView = (members: Member[]) => ({ people: Object.fromEntries(members.map((m) => [publicId(m), m.loa ?? { exp: 0, roster: [] }])) });

/** 사람 묶음 (보이는 멤버 둘 이상만). 편집하거나 로그인했으면 모든 게임의 멤버도 (묶기, 빼기, 나 고르기) */
function peopleView(room: Room, store: MapleRoomStore, canEdit: boolean, mine: ReturnType<typeof mineOf> | null) {
  const shown = room.members.filter((m) => !m.hidden);
  const ids = new Set(shown.map(publicId));
  const people = (room.people ?? []).map((p) => ({ ...p, members: p.members.filter((id) => ids.has(id)) })).filter((p) => p.members.length > 1);
  const roster = shown.map((m) => {
    const { id, name, cls, world, image, riotId, warning } = publicMember(m, store, null);
    return { id, name, game: memberGame(m), cls, world, ...(image ? { image } : {}), ...(riotId ? { riotId } : {}), ...(warning ? { warning } : {}), ...(mine?.ids.has(id) ? { mine: true } : {}), ...(mine?.sure.has(id) ? { sure: true } : {}) };
  });
  return { ...(people.length ? { people } : {}), ...(canEdit || mine ? { roster } : {}), ...(canEdit ? { removed: room.members.filter((m) => m.hidden).map((m) => ({ id: publicId(m), name: m.name, game: memberGame(m) })) } : {}) };
}

/** 보기 링크에는 숨긴 멤버 제외. 편집 키 해시는 어디에도 안 나감. game = 보는 게임 (멤버, 갱신 시각, 몫이 그 게임 것) */
function view(full: Room, store: MapleRoomStore, canEdit: boolean, game: GameId, gate: TftGate, me?: string) {
  const room = roomView(full, game);
  const shown = room.members.filter((m) => !m.hidden);
  const mine = me ? mineOf(full, me) : null;
  // 상점 정보를 찾기 시작하므로 filling 을 보기 전에 만듦
  const steam = game === 'steam' ? steamView(shown, store) : null;
  const home = game === 'tft' ? tftHome(shown.map((m) => ({ id: publicId(m), log: m.recent })), room.members.map((m) => m.recent)) : null;
  return {
    code: room.code,
    name: room.name,
    game,
    /** 멤버가 있는 게임. 편집 키면 등록된 게임 전부 (count 0 = 아직 멤버 없음, 화면의 + 가 이걸 봄). available = 키가 있어 추가와 갱신이 되나. ownerAdds = 이 요청은 추가 못 함 (화면이 이유를 보임) */
    games: (canEdit ? gameIds() : roomGames(full)).map((id) => ({ id, name: GAMES[id].name, count: full.members.filter((m) => !m.hidden && memberGame(m) === id).length, available: store.hasKeyFor(id), ...(isRiotGame(id) ? gate : {}) })),
    refreshedAt: room.refreshedAt,
    busy: store.isBusy(room.code),
    /** 최근 판을 뒤에서 채우는 중 (방은 안 잠김). 화면이 다시 읽을 신호 */
    filling: game === 'steam' ? store.isFilling(room.code, game) || !!store.steamShop?.busy : isRiotGame(game) && store.isFilling(room.code, game),
    canEdit,
    /** 로그인한 계정에 연결된 방인가. 로그아웃이면 없음 */
    ...(me ? { linked: store.isEditor(room.code, me) } : {}),
    /** 오늘 방 몫이 다해 못 받은 날짜가 남음. 다음 날 이어서 */
    deferred: store.isDeferred(room.code, game),
    quotaLeft: store.quotaLeft(room.code, game),
    /** 오늘 보는 게임의 전체 예산에서 남은 호출 수 (메이플 = 넥슨, TFT = Riot) */
    budgetLeft: store.budgetLeftOf(room.code, game),
    /** 마지막 갱신 결과 (끝난 시각, 일시 오류로 못 받은 수) */
    lastRun: room.lastRun ?? null,
    /** 자동 갱신 간격 ms (몫에 맞춰 6~24시간) */
    autoRefreshMs: store.autoRefreshAfter(room.code, game),
    /** 이 방 기록을 마지막으로 받은 시각 (수동 갱신, 자동 갱신, 매일 수집, 멤버 추가 중 가장 늦은 것). 없으면 null */
    dataAt: dataAt(room),
    ...(home ? { tft: tftView(home, shown, store) } : {}),
    ...(game === 'lol' ? { lol: lolView(full, shown, store) } : steam ? { steam } : game === 'loa' ? { loa: loaView(shown) } : {}),
    ...peopleView(full, store, canEdit, mine),
    members: (canEdit ? room.members : shown).map((m) => ({ ...publicMember(m, store, home), ...(room.settings?.prefs?.[publicId(m)]?.pose ? { pose: room.settings.prefs[publicId(m)]!.pose } : {}), ...(room.settings?.prefs?.[publicId(m)]?.spectator ? { watch: true } : {}), ...(m.claim ? { verified: true } : {}), ...(mine?.ids.has(publicId(m)) ? { mine: true } : {}), ...freshness(room, m, store.isBusy(room.code)) })),
  };
}

/** 방 기록을 받은 가장 늦은 시각 (refreshedAt 은 수동, 자동 갱신만 바꿔 매일 수집만 돈 방은 0). 키 거절로 멈춘 갱신은 받은 것이 없어 안 셈 */
export function dataAt(room: Room): number | null {
  const ran = room.lastRun?.stop === 'no_key' ? 0 : Math.max(room.refreshedAt || 0, room.lastRun?.at ?? 0);
  const at = Math.max(ran, room.lastAddedAt ?? 0, ...room.members.map((m) => m.liveAt ?? 0));
  return at > 0 ? at : null;
}

/**
 * 멤버별 신선도. lastFetchedAt = 오늘 기록 (실시간) 을 마지막으로 받은 시각.
 * stale = 그 뒤에 시작한 갱신이 끝났는데 이 멤버 값은 못 받음 (일시 오류, 몫 부족, 신원 경고). 갱신 중이면 판정 안 함
 */
export function freshness(room: Room, m: Room['members'][number], busy: boolean): { lastFetchedAt: number | null; stale?: true } {
  const at = m.liveAt ?? null;
  const missed = !busy && !m.hidden && room.refreshedAt > 0 && (room.lastRun?.at ?? 0) >= room.refreshedAt && (at ?? 0) < room.refreshedAt;
  return { lastFetchedAt: at, ...(missed ? { stale: true as const } : {}) };
}

const upstreamError = (error: unknown) => {
  const message = error instanceof Error ? error.message : '';
  if (message === 'budget') return { status: 503, error: 'budget' };
  if (message === 'quota') return { status: 429, error: 'quota' };
  if (message === 'add_quota') return { status: 429, error: 'add_quota' };
  // Riot 키 만료 (TFT) 는 키 없음과 같은 종류
  if (message === 'no_key') return { status: 503, error: 'no_key' };
  return { status: 502, error: 'upstream' };
};

/** 길이 고정 해시끼리 비교 */
const sameSecret = (want: string, got: unknown): boolean => {
  if (typeof got !== 'string' || !got) return false;
  const a = crypto.createHash('sha256').update(want).digest();
  const b = crypto.createHash('sha256').update(got).digest();
  return crypto.timingSafeEqual(a, b);
};

export function roomsRoute(store: MapleRoomStore, options: RoomsOptions = {}): Route {
  const guarded = Boolean(options.ownerSecret);
  // 롤토체스 방 만들기와 라이엇 ID 추가가 소유자만인지
  const ownerOnly = guarded && !options.tftOpen;
  const isOwner = (req: IncomingMessage) => options.ownerSecret !== undefined && sameSecret(options.ownerSecret, req.headers['x-owner-secret']);
  const viewer = (req: IncomingMessage) => options.viewer?.(req) ?? null;
  /** 소유자와 같은 권한: 소유자 값 또는 운영자 로그인 */
  const isManager = (req: IncomingMessage) => isOwner(req) || viewer(req)?.admin === true;
  const mayAddTft = (req: IncomingMessage, room: Room, canEdit: boolean) =>
    !ownerOnly || isManager(req) || (canEdit && room.ownerMade === true && viewer(req) !== null);
  const gateOf = (req: IncomingMessage, room: Room, canEdit: boolean): TftGate =>
    mayAddTft(req, room, canEdit) ? {} : { ownerAdds: true, ...(viewer(req) ? {} : { needsLogin: true as const }) };
  async function api(req: IncomingMessage, res: ServerResponse, parts: string[], url: URL): Promise<void> {
    const query = url.searchParams;
    const method = req.method ?? 'GET';
    // /api/rooms
    if (parts.length === 1) {
      // soon = 아직 모두에게 안 연 게임 (스위치가 꺼졌거나 키가 없음). 첫 화면이 「준비 중」 으로 보임
      if (method === 'GET') return send(res, 200, { create: 'open', soon: gameIds().filter((id) => id !== DEFAULT_GAME && ((ownerOnly && isRiotGame(id) && !isManager(req)) || !isAvailableGame(id))) });
      if (method !== 'POST') return send(res, 405, { error: 'method' });
      // 다른 사이트의 form POST (text/plain, 머리글 없는 단순 요청) 로 방을 만들지 못하게. JSON 은 프리플라이트를 거침
      if (!isJsonRequest(req)) return send(res, 415, { error: 'content_type' }, { Connection: 'close' });
      const body = await readJson(req);
      const owner = isManager(req);
      // 게임 선택은 방 생성 한도를 쓰기 전에 거절
      const game = body.game ?? DEFAULT_GAME;
      if (isRiotGame(game) && ownerOnly && !owner) return send(res, 403, { error: 'owner_only' });
      if (!isAvailableGame(game)) return send(res, 400, { error: 'game_unavailable' });
      // 소유자 값이 맞은 요청은 소유자라 IP 별 상한을 안 봄 (Dash 를 거치면 IP 가 늘 같음). 서비스 하루 상한은 그대로
      const ip = owner ? '' : normalizeIp(clientIp(req, Boolean(options.trustProxy)));
      const created = store.createRoom(body.name, ip, game, guarded && !owner);
      if (created === 'full') return send(res, 429, { error: 'rooms_full' });
      if (created === 'ip_limit') return send(res, 429, { error: 'ip_limit' });
      if (created === 'day_limit') return send(res, 429, { error: 'day_limit' });
      if (created === 'busy') return send(res, 503, { error: 'busy' });
      if (isRiotGame(game) && owner) store.markOwnerMade(created.room.code);
      const maker = accountOf(req);
      if (maker) store.addEditor(created.room.code, maker);
      return send(res, 200, { ...view(created.room, store, true, pickGame(created.room, game), gateOf(req, created.room, true)), editKey: created.editKey });
    }
    const code = parts[1];
    if (!isValidRoomCode(code)) return send(res, parts.length === 2 ? 404 : 400, { error: parts.length === 2 ? 'no_room' : 'bad_request' });
    const canEdit = mayEdit(store, code, req);
    // /api/rooms/:code
    if (parts.length === 2) {
      if (method !== 'GET') return send(res, 405, { error: 'method' });
      if (!store.getRoom(code)) {
        // 없는 이유만 (다른 방 정보는 안 냄): 오래 안 써서 정리됐으면 retired + 정리 시각, 아니면 unknown
        const retiredAt = store.retiredAt(code);
        return send(res, 404, retiredAt === null ? { error: 'no_room', reason: 'unknown' } : { error: 'no_room', reason: 'retired', retiredAt });
      }
      // ?check=1: 있는지만 (열람과 자동 갱신을 안 일으킴. 내 방 목록의 백그라운드 확인용)
      if (query.get('check') === '1') return send(res, 200, { exists: true });
      store.touch(code);
      // 로그인한 채 편집 링크로 방을 열면 그 계정에 연결. 다음부터 로그인만으로 편집
      const account = accountOf(req);
      if (account && canEdit) store.addEditor(code, account);
      const game = pickGame(store.getRoom(code)!, query.get('game'));
      store.autoRefreshIfStale(code, game);
      if (isRiotGame(game)) await store.artReady(undefined, game);
      return send(res, 200, view(store.getRoom(code)!, store, canEdit, game, gateOf(req, store.getRoom(code)!, canEdit), viewer(req)?.accountId));
    }
    if (method !== 'POST') return send(res, 405, { error: 'method' });
    const body = await readJson(req);
    if (!store.getRoom(code)) return send(res, 404, { error: 'no_room' });
    if (parts.length === 5 && parts[2] === 'members' && parts[4] === 'me') {
      if (!isValidMemberId(parts[3]) || typeof body.on !== 'boolean') return send(res, 400, { error: 'bad_request' });
      const account = accountOf(req);
      if (!account) return send(res, 401, { error: 'needs_login' });
      const result = store.pickMe(code, account, parts[3], body.on);
      return result === 'ok' || result === 'same' ? send(res, 200, { ok: true }) : send(res, { no_member: 404, me_limit: 429, taken: 409, verified: 409, me_full: 409 }[result], { error: result });
    }
    if (parts.length === 5 && parts[2] === 'members' && parts[4] === 'claim') {
      const step = body.step;
      if (!isValidMemberId(parts[3]) || (step !== 'start' && step !== 'check' && step !== 'release')) return send(res, 400, { error: 'bad_request' });
      const who = viewer(req);
      const freeing = step === 'release' && canEdit;
      if (!who && !freeing) return send(res, 401, { error: 'needs_login' });
      try {
        const result = await store.claim(code, parts[3], who?.accountId ?? '', step, canEdit);
        if (typeof result === 'object') return send(res, 200, { image: registerImage(result.image, 'icon') });
        if (result === 'ok') return send(res, 200, { ok: true });
        return send(res, { no_member: 404, no_key: 503, claim_limit: 429, forbidden: 403, taken: 409, no_icon: 502, not_yet: 409, expired: 409 }[result], { error: result });
      } catch (error) {
        const failure = upstreamError(error);
        console.warn(`[maple-room] 계정 본인 확인: ${failure.error}`);
        return send(res, failure.status, { error: failure.error });
      }
    }
    // 스팀 친구 추천: 편집할 수 있는 사람에게만
    if (parts.length === 3 && parts[2] === 'steam-friends') {
      if (!canEdit) return send(res, 403, { error: 'forbidden' });
      try {
        const list = await store.steamFriends(code);
        if (list === 'no_member') return send(res, 404, { error: list });
        if (list === 'no_key') return send(res, 503, { error: list });
        return send(res, 200, list ? { friends: list.map(({ image, ...f }) => ({ ...f, ...(image ? { image: registerImage(image, 'icon') } : {}) })) } : { friends: [], hidden: true });
      } catch (error) {
        const failure = upstreamError(error);
        console.warn(`[maple-room] 스팀 친구: ${failure.error}`);
        return send(res, failure.status, { error: failure.error });
      }
    }
    const adding = parts.length === 3 && parts[2] === 'members';
    const asking = parts.length === 5 && parts[2] === 'members' && parts[4] === 'mates';
    if (!canEdit && !((adding || asking) && isManager(req))) return send(res, 403, { error: 'forbidden' });
    // 같이 한 사람: 추가할 수 있는 사람에게만 (다른 사람의 Riot ID 가 나감)
    if (asking) {
      if (!isValidMemberId(parts[3])) return send(res, 400, { error: 'bad_request' });
      if (!mayAddTft(req, store.getRoom(code)!, canEdit)) return send(res, 403, { error: 'owner_only' });
      try {
        const mates = await store.mates(code, parts[3]);
        if (mates === 'no_member') return send(res, 404, { error: mates });
        if (mates === 'no_key') return send(res, 503, { error: mates });
        return send(res, 200, { mates: mates.map(({ image, ...m }) => ({ ...m, ...(image ? { image: registerImage(image, 'icon') } : {}) })) });
      } catch (error) {
        const failure = upstreamError(error);
        if (failure.status !== 502) console.warn(`[maple-room] 같이 한 사람: ${failure.error}`);
        else console.error('[maple-room] 같이 한 사람 실패:', error);
        return send(res, failure.status, { error: failure.error });
      }
    }
    // 성공한 편집 키 행동만 방 활동 (정리 판정). 거절, 잘못된 요청은 안 셈
    const edited = (game: GameId) => {
      store.markActive(code);
      send(res, 200, view(store.getRoom(code)!, store, true, game, gateOf(req, store.getRoom(code)!, canEdit), viewer(req)?.accountId));
    };
    if (adding) {
      // 게임이 입력 규칙을 정함 (메이플 닉네임, TFT 라이엇 ID). 본문 칸 이름은 둘 다 nickname. game 생략 = 모양으로 판정
      if (typeof body.nickname !== 'string') return send(res, 400, { error: 'bad_request' });
      if (body.game !== undefined && !(gameIds() as unknown[]).includes(body.game)) return send(res, 400, { error: 'bad_request' });
      const game: GameId = (body.game as GameId | undefined) ?? detectGame(body.nickname);
      if (!isValidMemberInput(game, body.nickname)) return send(res, 400, { error: 'bad_request' });
      // 숨긴 멤버를 다시 넣는 것도 추가. 이미 있는 멤버의 숨김과 해제는 아래 hidden 이라 그대로
      if (isRiotGame(game) && !mayAddTft(req, store.getRoom(code)!, canEdit)) return send(res, 403, { error: 'owner_only' });
      if (!store.hasKeyFor(game)) return send(res, 503, { error: 'no_key' });
      try {
        const result = await store.addMember(code, body.nickname, game);
        if (!result.ok) {
          // 이미 있는 멤버면 지금 이름을 같이 (이름을 바꾼 친구를 옛 이름으로 다시 넣은 경우도 알아볼 수 있게)
          const body = result.member ? { error: result.error, member: { name: result.member.name, ...(result.member.riotId ? { riotId: result.member.riotId } : {}) } } : { error: result.error };
          return send(res, result.error === 'not_found' ? 404 : 409, body);
        }
      } catch (error) {
        const failure = upstreamError(error);
        // 몫 초과는 스택 없이 한 줄
        if (failure.status !== 502) console.warn(`[maple-room] 멤버 추가: ${failure.error}`);
        else console.error('[maple-room] 멤버 추가 실패:', error);
        return send(res, failure.status, { error: failure.error });
      }
      if (isRiotGame(game) && isManager(req)) store.markOwnerMade(code);
      return edited(game);
    }
    if (parts.length === 5 && parts[2] === 'members' && parts[4] === 'hidden') {
      if (!isValidMemberId(parts[3]) || typeof body.hidden !== 'boolean') return send(res, 400, { error: 'bad_request' });
      const target = store.getRoom(code)!.members.find((m) => m.pid === parts[3]);
      const was = Boolean(target?.hidden);
      const game = target ? memberGame(target) : DEFAULT_GAME;
      const result = store.setHidden(code, parts[3], body.hidden);
      if (result !== 'ok') return send(res, result === 'full' ? 409 : 404, { error: result });
      // 같은 값 다시 보내기는 활동 아님
      if (was === body.hidden) return send(res, 200, view(store.getRoom(code)!, store, true, game, gateOf(req, store.getRoom(code)!, true), viewer(req)?.accountId));
      return edited(game);
    }
    if (parts.length === 5 && parts[2] === 'members' && parts[4] === 'person') {
      const other = body.with;
      const change = typeof body.name === 'string' ? { name: body.name } : other === null ? { with: null } : typeof other === 'string' && isValidMemberId(other) ? { with: other } : null;
      if (!isValidMemberId(parts[3]) || !change) return send(res, 400, { error: 'bad_request' });
      const result = store.setPerson(code, parts[3], change);
      if (result !== 'ok') return send(res, result === 'no_member' ? 404 : 400, { error: result });
      return edited(pickGame(store.getRoom(code)!, query.get('game')));
    }
    if (parts.length === 5 && parts[2] === 'members' && parts[4] === 'alts') {
      if (!isValidMemberId(parts[3])) return send(res, 400, { error: 'bad_request' });
      try {
        const alts = await store.alts(code, parts[3]);
        return typeof alts === 'string' ? send(res, alts === 'no_key' ? 503 : 404, { error: alts }) : send(res, 200, { alts });
      } catch (error) {
        const failure = upstreamError(error);
        console.warn(`[maple-room] 같은 계정 후보: ${failure.error}`);
        return send(res, failure.status, { error: failure.error });
      }
    }
    if (parts.length === 3 && parts[2] === 'refresh') {
      const game = pickGame(store.getRoom(code)!, body.game ?? query.get('game'));
      if (!store.hasKeyFor(game)) return send(res, 503, { error: 'no_key' });
      const result = store.refresh(code, game);
      if (!result.ok) return send(res, result.error === 'quota' ? 429 : result.error === 'budget' ? 503 : 409, { error: result.error, retryMs: result.retryMs ?? 0 });
      return edited(game);
    }
    return send(res, 404, { error: 'not_found' });
  }

  return async (req, res, url, parts) => {
    if (parts[0] !== 'api' || parts[1] !== 'rooms') return false;
    await api(req, res, parts.slice(1), url);
    return true;
  };
}
