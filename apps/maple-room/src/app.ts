/**
 * HTTP 요청 처리. 화면과 API 를 한 주소에서. 같은 출처라 CORS 설정 없음.
 * - 라우트는 src/routes/*.ts 하나씩. 여기는 순서대로 물어보고 아무도 안 맡으면 404
 * - 남용 방지 = 방별 갱신 간격, 방 수와 멤버 수 상한, 하루 넥슨 호출 예산, 본문 크기 상한
 */
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { DailyHmac } from './daily-hmac.ts';
import type { MapleRoomStore } from './store.ts';
import { crewRoute } from './routes/crew.ts';
import { knowRoute } from './routes/know.ts';
import { BadBody, clientIp, normalizeIp, send, type Route } from './http.ts';
import { oldHostRoute } from './origin.ts';
import { gamesRoute } from './routes/games.ts';
import { roomsRoute, type RoomsOptions } from './routes/rooms.ts';
import { signIn } from './editors.ts';
import { myRoomsRoute } from './routes/my-rooms.ts';
import { sessionRoute } from './routes/session.ts';
import { Sessions } from './session.ts';
import { demoRoute } from './routes/demo.ts';
import { derivedRoute } from './routes/derived.ts';
import { votesRoute } from './routes/votes.ts';
import { recapRoute } from './routes/recap.ts';
import { recordsRoute } from './routes/records.ts';
import { accountRoute } from './routes/account.ts';
import { contestsRoute } from './routes/contests.ts';
import { insightsRoute } from './routes/insights.ts';
import { shareRoute } from './routes/share.ts';
import { settingsRoute } from './routes/settings.ts';
import { memberPrefsRoute } from './routes/member-prefs.ts';
import { seasonsRoute } from './routes/seasons.ts';
import { spotlightRoute } from './routes/spotlight.ts';
import { dresserRoute } from './routes/dresser.ts';
import { VoteStore } from './votes.ts';
import { assetBuild, staticRoute } from './routes/static.ts';
import { socialRoute } from './routes/social.ts';
import { SocialStore } from './social.ts';
import { healthRoute } from './routes/health.ts';
import { miraeRoute, type MiraeOptions } from './routes/mirae.ts';
import { detailRoute } from './routes/detail.ts';
import { discordRoute } from './routes/discord.ts';
import { DiscordPlays } from './discord-plays.ts';
import type { History } from './history.ts';
import { imgRoute, type ImgRouteOptions } from './routes/img.ts';
import { DetailCollector } from './collect/detail.ts';
import { NexonMapleClient } from './collect/nexon.ts';

/** 기본 포트. 4620 은 런처 컴패니언 서버 몫이라 피함 */
export const DEFAULT_PORT = 4630;

export type HandlerOptions = Omit<RoomsOptions, 'viewer'> & {
  /** 로그인 세션 (계정 서버 주소와 열쇠를 가짐). 없으면 로그인 닫힘. 변경 목록 읽기 (start, stop) 는 부른 쪽 몫 */
  sessions?: Sessions;
  /** 상세 탭 수집기. store 와 같은 넥슨 클라이언트로 (하루 예산 공유). 안 주면 키 없는 수집기 */
  collector?: DetailCollector;
  /** 투표 저장소. 없으면 메모리만 (시험) */
  votes?: VoteStore;
  /** 방 안 쓰기 놀이 저장소 (응원, 예측, 개인 목표, 내기). 없으면 메모리만 (시험) */
  social?: SocialStore;
  /** 디스코드 게임 기록. 없으면 메모리만 (시험) */
  discord?: DiscordPlays;
  /** 달마다 남긴 지난 기록 (history.ts). 없으면 멤버가 든 것만 (시험) */
  history?: History;
  /** 시계 (투표 창 판정). 시험이 바꿈 */
  now?: () => number;
  /** 접근 로그 한 줄 받는 곳. 기본 console.log, 시험은 끔 */
  accessLog?: ((line: string) => void) | null;
  /** 그림 대리 디스크 캐시 (기본 OS 임시 폴더) */
  imageCacheDir?: string;
  /** 그림 대리 받기 도구와 시계. 시험이 바꿈 */
  img?: ImgRouteOptions;
  /** 미래시 일정 받기 도구와 시계. 시험이 바꿈 */
  mirae?: MiraeOptions;
};

/**
 * 로그용 경로. 방 코드는 보기 링크 비밀이라 `:code`, 멤버 id 는 `:id`.
 * 그 밖에 코드처럼 생긴 조각 (영숫자 10자 이상) 도 `:x` (잘못 친 주소에 코드가 섞인 경우)
 */
export function redactPath(pathname: string): string {
  return pathname
    .replace(/^\/api\/rooms\/[^/]+/, '/api/rooms/:code')
    .replace(/^(\/api\/rooms\/:code\/members\/)[^/]+/, '$1:id')
    .split('/')
    .map((part) => (/^[A-Za-z0-9%]{10,}$/.test(part) ? ':x' : part))
    .join('/');
}

/**
 * 접근 로그 한 줄. 시각, 메서드, 가린 경로, 상태, 걸린 ms, IP 가명 8자.
 * - 쿼리 없음. 편집 키는 머리글, 닉네임은 본문이라 안 남음
 * - IP 가명 = 날마다 바뀌는 메모리 열쇠의 HMAC (평범한 해시는 전수 대입으로 되돌려짐)
 * - /healthz, 화면 파일은 안 남김 (스모크와 새로고침 소음)
 */
function logLine(req: IncomingMessage, res: ServerResponse, pathname: string, started: number, ipTag: string): string {
  return `[maple-room] ${new Date().toISOString()} ${req.method} ${redactPath(pathname)} ${res.statusCode} ${Date.now() - started}ms ip=${ipTag}`;
}

const QUIET_PATHS = /^\/(?:healthz|js\/|css\/|fonts\/|v\/|robots\.txt$)/;

export function createHandler(store: MapleRoomStore, publicDir: string, demoPath: string, options: HandlerOptions = {}) {
  const accessLog = options.accessLog === undefined ? (line: string) => console.log(line) : options.accessLog;
  const ipTags = new DailyHmac();
  // 새 라우트 = routes/<이름>.ts 하나 + 이 목록 한 줄
  const votes = options.votes ?? new VoteStore(null, options.now);
  // 화면 파일 빌드 id. 셸의 /v/<id>/ 경로와 /healthz 가 같은 값
  const build = assetBuild(publicDir);
  const social = options.social ?? new SocialStore(null, options.now);
  const sessions = options.sessions ?? new Sessions({ now: options.now });
  const discord = options.discord ?? new DiscordPlays(null, options.now);
  sessions.onAccount = (from, to) => {
    store.moveAccount(from, to);
    discord.move(from, to);
  };
  sessions.onSnapshot = (ids) => discord.keep(ids);
  const routes: Route[] = [
    healthRoute(build),
    oldHostRoute(),
    gamesRoute(),
    imgRoute(options.imageCacheDir ?? path.join(os.tmpdir(), 'maple-room-img'), { trustProxy: options.trustProxy, ...options.img }),
    derivedRoute(store, demoPath), // roomsRoute 보다 앞 (/api/rooms/:code/derived)
    detailRoute(store, options.collector ?? new DetailCollector(new NexonMapleClient(undefined)), demoPath),
    votesRoute(store, votes, demoPath, { trustProxy: options.trustProxy, now: options.now }), // roomsRoute 보다 앞
    recapRoute(store, demoPath), // roomsRoute 보다 앞
    recordsRoute(store, demoPath), // roomsRoute 보다 앞
    accountRoute(store, demoPath), // roomsRoute 보다 앞 (/api/rooms/:code/account)
    contestsRoute(store, demoPath), // roomsRoute 보다 앞 (/api/rooms/:code/contests)
    insightsRoute(store, demoPath, { now: options.now }), // roomsRoute 보다 앞 (/api/rooms/:code/insights)
    socialRoute(store, social, demoPath, { trustProxy: options.trustProxy, now: options.now }), // roomsRoute 보다 앞
    crewRoute(store, social, { trustProxy: options.trustProxy, now: options.now, discord, history: options.history }), // roomsRoute 보다 앞 (/api/rooms/:code/crew)
    knowRoute(store, social, { trustProxy: options.trustProxy, now: options.now }), // roomsRoute 보다 앞 (/api/rooms/:code/know)
    shareRoute(store, demoPath), // roomsRoute 보다 앞 (/s/:code, /api/rooms/:code/clubs)
    settingsRoute(store, demoPath, { now: options.now }), // roomsRoute 보다 앞 (/api/rooms/:code/settings)
    memberPrefsRoute(store, demoPath, { now: options.now }), // roomsRoute 보다 앞 (/api/rooms/:code/prefs)
    seasonsRoute(store, demoPath, { now: options.now }), // roomsRoute 보다 앞 (/api/rooms/:code/seasons)
    spotlightRoute(store, demoPath), // roomsRoute 보다 앞 (/api/rooms/:code/spotlight)
    dresserRoute(store, votes, demoPath, { trustProxy: options.trustProxy, now: options.now }), // roomsRoute 보다 앞 (/api/rooms/:code/dresser)
    sessionRoute(sessions),
    myRoomsRoute(store),
    discordRoute(discord),
    roomsRoute(store, { ...options, viewer: (req) => sessions.viewer(req) }),
    demoRoute(demoPath),
    miraeRoute(publicDir, build, options.mirae),
    staticRoute(publicDir, build),
  ];

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const started = Date.now();
    try {
      const url = new URL(req.url ?? '/', 'http://local');
      if (accessLog && !QUIET_PATHS.test(url.pathname)) {
        const ip = normalizeIp(clientIp(req, Boolean(options.trustProxy)));
        const ipTag = ipTags.tag(ip, 8);
        res.once('finish', () => accessLog(logLine(req, res, url.pathname, started, ipTag)));
      }
      // 경로 조각은 디코드 뒤 각 검증기가 형식 확인. 깨진 인코딩은 빈 조각으로 거절
      const parts = url.pathname.split('/').filter(Boolean).map((p) => {
        try {
          return decodeURIComponent(p);
        } catch {
          return '';
        }
      });
      const who = parts[0] === 'api' ? sessions.viewer(req) : null;
      if (who) signIn(req, who.accountId);
      for (const route of routes) if (await route(req, res, url, parts)) return;
      return send(res, 404, { error: 'not_found' });
    } catch (error) {
      // 너무 큰 본문은 남은 바이트를 안 읽으므로 연결을 닫음 (keep-alive 다음 요청 꼬임 방지)
      if (error instanceof BadBody) {
        if (error.message === 'content_type') return send(res, 415, { error: 'content_type' });
        return send(res, error.message === 'too_large' ? 413 : 400, { error: 'bad_request' }, error.message === 'too_large' ? { Connection: 'close' } : {});
      }
      console.error('[maple-room] 요청 처리 실패:', error);
      if (!res.headersSent) send(res, 500, { error: 'server' });
      else res.end();
    }
  };
}
