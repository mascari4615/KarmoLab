/**
 * HTTP 요청 처리. 화면과 API 를 한 주소에서. 같은 출처라 CORS 설정 없음.
 * - 라우트는 src/routes/*.ts 하나씩. 여기는 순서대로 물어보고 아무도 안 맡으면 404
 * - 남용 방지 = 방별 갱신 간격, 방 수와 멤버 수 상한, 하루 넥슨 호출 예산, 본문 크기 상한
 */
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { MapleRoomStore } from './store.ts';
import { BadBody, clientIp, normalizeIp, send, type Route } from './http.ts';
import { roomsRoute, type RoomsOptions } from './routes/rooms.ts';
import { demoRoute } from './routes/demo.ts';
import { derivedRoute } from './routes/derived.ts';
import { votesRoute } from './routes/votes.ts';
import { recapRoute } from './routes/recap.ts';
import { VoteStore } from './votes.ts';
import { staticRoute } from './routes/static.ts';
import { healthRoute } from './routes/health.ts';
import { detailRoute } from './routes/detail.ts';
import { DetailCollector } from './collect/detail.ts';
import { NexonMapleClient } from './collect/nexon.ts';

/** 기본 포트. 4620 은 런처 컴패니언 서버 몫이라 피함 */
export const DEFAULT_PORT = 4630;

export type HandlerOptions = RoomsOptions & {
  /** 상세 탭 수집기. store 와 같은 넥슨 클라이언트로 (하루 예산 공유). 안 주면 키 없는 수집기 */
  collector?: DetailCollector;
  /** 투표 저장소. 없으면 메모리만 (시험) */
  votes?: VoteStore;
  /** 시계 (투표 창 판정). 시험이 바꿈 */
  now?: () => number;
  /** 접근 로그 한 줄 받는 곳. 기본 console.log, 시험은 끔 */
  accessLog?: ((line: string) => void) | null;
};

/**
 * 접근 로그 한 줄. 시각, 메서드, 경로, 상태, 걸린 ms, IP 해시 앞 8자.
 * - 경로만 (쿼리 없음). 편집 키는 머리글, 닉네임은 본문이라 안 남음
 * - /healthz, 화면 파일은 안 남김 (스모크와 새로고침 소음)
 */
function logLine(req: IncomingMessage, res: ServerResponse, pathname: string, started: number, ip: string): string {
  const ipHash = crypto.createHash('sha256').update(ip).digest('hex').slice(0, 8);
  return `[maple-room] ${new Date().toISOString()} ${req.method} ${pathname} ${res.statusCode} ${Date.now() - started}ms ip=${ipHash}`;
}

const QUIET_PATHS = /^\/(?:healthz|js\/|css\/|robots\.txt$)/;

export function createHandler(store: MapleRoomStore, publicDir: string, demoPath: string, options: HandlerOptions = {}) {
  const accessLog = options.accessLog === undefined ? (line: string) => console.log(line) : options.accessLog;
  // 새 라우트 = routes/<이름>.ts 하나 + 이 목록 한 줄
  const votes = options.votes ?? new VoteStore(null, options.now);
  const routes: Route[] = [
    healthRoute(),
    derivedRoute(store, demoPath), // roomsRoute 보다 앞 (/api/rooms/:code/derived)
    detailRoute(store, options.collector ?? new DetailCollector(new NexonMapleClient(undefined)), demoPath),
    votesRoute(store, votes, demoPath, { trustProxy: options.trustProxy, now: options.now }), // roomsRoute 보다 앞
    recapRoute(store, demoPath), // roomsRoute 보다 앞
    roomsRoute(store, options),
    demoRoute(demoPath),
    staticRoute(publicDir),
  ];

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const started = Date.now();
    try {
      const url = new URL(req.url ?? '/', 'http://local');
      if (accessLog && !QUIET_PATHS.test(url.pathname)) {
        const ip = normalizeIp(clientIp(req, Boolean(options.trustProxy)));
        res.once('finish', () => accessLog(logLine(req, res, url.pathname, started, ip)));
      }
      // 경로 조각은 디코드 뒤 각 검증기가 형식 확인. 깨진 인코딩은 빈 조각으로 거절
      const parts = url.pathname.split('/').filter(Boolean).map((p) => {
        try {
          return decodeURIComponent(p);
        } catch {
          return '';
        }
      });
      for (const route of routes) if (await route(req, res, url, parts)) return;
      return send(res, 404, { error: 'not_found' });
    } catch (error) {
      // 너무 큰 본문은 남은 바이트를 안 읽으므로 연결을 닫음 (keep-alive 다음 요청 꼬임 방지)
      if (error instanceof BadBody) return send(res, error.message === 'too_large' ? 413 : 400, { error: 'bad_request' }, error.message === 'too_large' ? { Connection: 'close' } : {});
      console.error('[maple-room] 요청 처리 실패:', error);
      if (!res.headersSent) send(res, 500, { error: 'server' });
      else res.end();
    }
  };
}
