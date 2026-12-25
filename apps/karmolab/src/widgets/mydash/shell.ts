/**
 * 개인 대시보드 셸.
 *
 * 무엇인가: **공개 배포된 정적 화면 하나**가, 보는 사람의 GitHub 토큰으로 **private 저장소를
 * 직접** 읽어 그린다. 이 사이트의 서버는 그 데이터를 0바이트도 안 만진다. 브라우저가
 * `api.github.com` 을 직접 부르고, 받은 것은 화면에서 끝남.
 *
 * **인가를 우리가 안 짠다.** 로그인은 누구나 된다. 그런데 private 저장소를 읽을 권한이
 * 없는 토큰은 GitHub 이 **404** 를 준다(403 이 아니다. 있는지조차 안 알려 준다).
 * 그게 인가다. 우리가 사용자 명부를 들고 이 사람은 되고 저 사람은 안 된다를 판정하면,
 * 그 판정이 틀리는 날 데이터가 샘. GitHub 의 판정은 우리가 틀릴 수 없음.
 *
 * ★ **릴레이가 하나 필요하다** (ADR 전제 수정).
 *   기기 흐름의 두 창구(`github.com/login/device/code`, `github.com/login/oauth/access_token`)는
 *   `github.com` 에 있고 **CORS 를 안 엶**. 브라우저가 직접 부르면 preflight 에서 막힘.
 *   (`api.github.com` 은 엶. 그래서 **토큰을 받은 뒤부터는** 릴레이가 안 낌.)
 *   그래서 정적 사이트만이 아니라 **정적 사이트 + 작은 릴레이 하나**다. 릴레이는 기기 코드와
 *   토큰만 지나보내고 아무것도 저장 안 함. 저장소 데이터는 릴레이를 안 거침.
 *   GitHub **App** 의 기기 흐름은 client secret 이 없어도 되므로, 릴레이에 비밀이 없음.
 *
 * 설정은 코드에 안 박는다. `data/mydash-config.json` 을 읽는다 (예시는 같은 폴더의
 * `mydash-config.example.json`). 없으면 화면이 무엇을 채워야 하는지 적어 줌.
 *
 * ★ **쓰기는 읽기와 브랜치가 다르다.** 읽기는 `branch` (생성기가 굽는 main), 쓰기는
 * `eventsBranch` (orphan 브랜치 하나). 사람 손 기록만 거기 쌓이고 main 은 안 건드림.
 * 쓰기 모양은 새 파일 생성 하나뿐이라 sha 도 덮어쓰기도 없음.
 */
import { dashRegistry, esc, httpsUrl } from './kit';
import type { DashEntry, DashPanel, DashPanelCtx, DashReadOpts, DashRepoWrite } from './kit';
import { cachedEtag, cachedRead, clearReads, saveRead } from './read-cache';
import mydashCss from './mydash.css';
import { LOBBY_BACKGROUNDS, applyLobbyLook } from './lobby-look';
import { roomIcon } from './room-icons';
import { isAliasName, resolveRoom, roomUrlName } from './room-alias';
import { writeHash, type UrlWrite } from './nav-url';
import dashCss from './dash.css';
import discordChannelsCss from './discord-channels.css';
import byeoruCss from './byeoru.css';
import keysCss from './keys.css';
import automationsCss from './automations.css';
import careerCss from './career.css';
import motionCss from './motion.css';
import { MOTION_LEVELS, motionLevel, setMotionLevel } from './motion';
import { t, loadNamespace } from '../../lib/i18n';
import { startPlannerSync } from '../planner/sync-store';

(function (): void {
  'use strict';

  type Config = {
    /** 기기 흐름 릴레이의 뿌리 주소. 끝의 빗금은 있어도 없어도 된다. */
    relay: string;
    owner: string;
    repo: string;
    branch?: string;
    /** 사람 손 기록이 쌓이는 orphan 브랜치. 없으면 `karmolab-dashboard` */
    eventsBranch?: string;
  };

  type Saved = {
    token: string;
    /** epoch ms. GitHub App 사용자 토큰은 보통 8시간이다. null = 안 밝힘 */
    expiresAt: number | null;
    refresh: string | null;
    refreshExpiresAt: number | null;
  };

  const API = 'https://api.github.com';
  const STORE_KEY = 'karmolab.mydash.gh';
  /** 생성기가 `<경로>.gz` 를 같이 쓰는 파일. 읽을 때 gz 를 먼저 받음 (fetchFresh) */
  const GZ_PATHS = ['data/bookmarks/summary.json', 'data/cards/index.json'];
  const OUTBOX_KEY = 'karmolab.mydash.outbox';
  const DEVICE_KEY = 'karmolab.mydash.device';
  const CONFIG_URL = '/apps/karmolab/data/mydash-config.json';
  const DEFAULT_EVENTS_BRANCH = 'karmolab-dashboard';
  /* 사람 손이 머무는 방 (판정, 내 상태). 뒤에서 새 판이 와도 강제로 다시 안 그림.
     방 안의 한 보기만 그런 경우 (플래너의 목표 보기) 는 패널 칸에 `data-busy` 를 달아 알림 (roomBusy) */
  const WRITE_PANELS = ['bookmarks', 'user-presence'];
  /* 쓰기가 403, 404 로 막혔을 때 사람이 손볼 곳. 토큰을 다시 받아도 안 풀림 */
  const PERM_MSG = 'GitHub App 권한 Contents 를 Read & write 로 바꾸고 설치 화면에서 승인';

  const reg = dashRegistry();

  /* ── 토큰 보관. **모든 접근을 try/catch 로 감싼다.**
     사파리 비공개 모드, 저장소 꽉 참, 서드파티 차단에서 localStorage 는 **읽기도** 던진다.
     한 번 던지면 위젯 전체가 안 뜬다. 못 저장하는 판에서는 이번 화면만 쓰고 잊는 것이 맞다. */
  let memoryToken: Saved | null = null;
  /* 마지막 쓰기가 던졌으면 저장소의 판이 낡은 것. 그때만 memoryToken 이 정본 */
  let storeFailed = false;

  /* ★ **매번 localStorage 를 다시 읽는다.** 탭 여럿이 같은 토큰 자리를 나눠 씀.
     한 탭이 갱신하면 GitHub 갱신 토큰은 일회용이라 다른 탭이 들고 있던 판은 죽은 것.
     메모리 판을 먼저 쓰면 그 죽은 판으로 갱신하다 bad_refresh_token 을 받음 */
  function loadSaved(): Saved | null {
    if (storeFailed) return memoryToken;
    try {
      const raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      const v = JSON.parse(raw) as Saved;
      if (!v || typeof v.token !== 'string' || !v.token) return null;
      return v;
    } catch {
      return memoryToken;
    }
  }

  function saveToken(v: Saved | null): void {
    memoryToken = v;
    try {
      if (v) window.localStorage.setItem(STORE_KEY, JSON.stringify(v));
      else window.localStorage.removeItem(STORE_KEY);
      storeFailed = false;
    } catch {
      /* 못 적었다. 이번 화면 동안은 memoryToken 으로 산다. 새로고침하면 다시 로그인이다. */
      storeFailed = true;
    }
    /* 토큰을 버리면 읽은 판도 버림. 다음 로그인이 다른 계정이어도 남의 파일이 먼저 안 뜨게 */
    if (!v) void clearReads();
  }

  /**
   * 죽은 토큰 버리기. **지금 저장된 판이 그 죽은 것일 때만.**
   * 그 사이 다른 탭이 새 토큰을 적었으면 그것은 살아 있으니 둠
   */
  function dropToken(dead: (now: Saved) => boolean): void {
    const now = loadSaved();
    if (!now || dead(now)) saveToken(null);
  }

  /* ── 기기 이름 ─────────────────────────────────────────────────
     이벤트 파일 이름 뒤에 붙는 6자 hex. 폰과 데스크톱이 같은 밀리초에 같은 항목을 건드려도
     경로가 안 겹치게 하는 것이 전부. 사람이나 브라우저를 식별하는 값이 아님.
     저장이 막힌 브라우저에서는 이번 화면 동안만 사는 값. 그래도 경로는 안 겹침 */
  let deviceCache: string | null = null;
  /** hex 글자 `bytes * 2` 개. crypto 가 막힌 판에서만 Math.random 후퇴 */
  function makeHex(bytes: number): string {
    try {
      const buf = new Uint8Array(bytes);
      window.crypto.getRandomValues(buf);
      return Array.from(buf).map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      let out = '';
      for (let i = 0; i < bytes; i++) out += Math.floor(Math.random() * 256).toString(16).padStart(2, '0');
      return out;
    }
  }
  function deviceId(): string {
    if (deviceCache) return deviceCache;
    try {
      const got = window.localStorage.getItem(DEVICE_KEY);
      if (got && /^[0-9a-f]{6}$/.test(got)) {
        deviceCache = got;
        return got;
      }
    } catch {
      /* 못 읽었다. 새로 만든다 */
    }
    const made = makeHex(3);
    deviceCache = made;
    try {
      window.localStorage.setItem(DEVICE_KEY, made);
    } catch {
      /* 못 적었다. 이번 화면 동안만 이 이름 */
    }
    return made;
  }

  /* ── 탭 이름 ───────────────────────────────────────────────────
     이벤트 파일 이름의 마지막 4자 hex (`<epoch-ms>-<device6>-<nonce4>.json`).
     기기 이름만으로는 **한 기기의 탭 둘**이 안 갈림. 같은 브라우저의 탭 둘이 같은 밀리초에
     같은 항목을 건드리면 경로가 통째로 겹쳐, 뒤에 간 것이 422 로 막히고 outbox 가 그것을
     이미 간 것으로 보고 버림. 그 한 자리를 이 4자가 막음.
     저장 안 함. 탭 수명 동안만 고정이면 되고, 새로고침하면 새 값이어도 맞음 */
  let nonceCache: string | null = null;
  function tabNonce(): string {
    if (!nonceCache) nonceCache = makeHex(2);
    return nonceCache;
  }

  /* ── outbox ────────────────────────────────────────────────────
     못 보낸 쓰기 줄. 여기 남은 것은 **아직 GitHub 에 안 간 것**뿐이라, 다음 로드나 online 에
     그대로 다시 보냄. 이벤트가 append 전용이고 경로가 시각과 기기와 탭으로 정해져 있어 두 번
     보내도 같은 경로라, 먼저 간 것이 있으면 GitHub 이 422 로 막음. 그래서 재전송이 안전

     ★ **메모리 캐시를 두지 않는다.** localStorage 는 이 탭만의 것이 아니라 같은 출처의
     **모든 탭이 같이 쓰는 자리**다. 한 번 읽어 들고 있으면, 다른 탭이 그 사이에 넣은 줄이
     이 탭의 옛 벌에 밀려 통째로 사라진다 (두 탭을 열어 두면 뒤에 저장한 탭이 이긴다).
     그래서 읽기도 쓰기도 **매번 localStorage 를 다시 읽고**, 쓰기는 지금 있는 줄 위에 얹는다.
     'storage' 이벤트는 안 듣는다. 매번 다시 읽으면 알 이유가 없고, 이 창이 만든 변경은
     어차피 그 이벤트가 안 온다 */
  type OutboxItem = { path: string; value: unknown; message: string; at: string };
  /**
   * 저장이 아예 막힌 판(사파리 비공개, 저장소 꽉 참, 서드파티 차단)의 후퇴 자리.
   * null 이면 localStorage 가 정본. 한 번이라도 던지면 이 자리가 정본이 되고, 그때부터
   * 이번 화면 동안만 삶. 그런 판에는 다른 탭과 나눠 쓸 자리 자체가 없어 덮어쓰기도 없음.
   */
  let outboxFallback: OutboxItem[] | null = null;

  function parseOutbox(raw: string | null): OutboxItem[] {
    try {
      const arr = raw ? (JSON.parse(raw) as unknown) : [];
      if (!Array.isArray(arr)) return [];
      return arr.filter(
        (x): x is OutboxItem =>
          !!x && typeof (x as OutboxItem).path === 'string' && typeof (x as OutboxItem).message === 'string'
      );
    } catch {
      /* 남이 쓴 글자이거나 반쯤 적히다 만 것. 빈 줄로 친다 */
      return [];
    }
  }

  /** 부를 때마다 localStorage 를 다시 읽음. 반환은 **부르는 쪽 것**이라 마음대로 손대도 됨 */
  function readOutbox(): OutboxItem[] {
    if (outboxFallback) return outboxFallback.slice();
    try {
      return parseOutbox(window.localStorage.getItem(OUTBOX_KEY));
    } catch {
      outboxFallback = [];
      return [];
    }
  }

  function saveOutbox(list: OutboxItem[]): void {
    if (outboxFallback) {
      outboxFallback = list.slice();
      return;
    }
    try {
      if (list.length) window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(list));
      else window.localStorage.removeItem(OUTBOX_KEY);
    } catch {
      /* 못 적었다. 여기서부터 이번 화면 동안은 메모리가 정본 */
      outboxFallback = list.slice();
    }
  }

  /** 만료 30초 전부터는 만료로 친다. 요청 도중에 죽는 것보다 미리 갱신하는 편이 낫다. */
  function isExpired(v: Saved): boolean {
    return v.expiresAt !== null && v.expiresAt - 30000 < Date.now();
  }

  /* ── 실패의 종류 구분. 화면이 다르게 말해야 하는 것만 구분.
     ratelimit 은 auth 와 별도 갈래. 요청 한도에 걸린 사람에게 로그인이 풀렸다고 말하면
     멀쩡한 토큰을 버리고 재로그인하는 문제 방지. */
  /* perm 은 auth 와 다름. 토큰은 멀쩡한데 그 토큰에 쓰기 권한이 없는 것이라, 지우고 다시
     로그인해도 같은 자리에서 또 막힘. 사람이 GitHub App 설치 화면을 손봐야 풀림.
     exists 는 실패가 아니라 **이미 간 것**. 같은 경로를 두 번 보내면 GitHub 이 422 로 막고,
     outbox 는 그것을 성공으로 보고 버림 (재전송으로 이벤트가 두 벌 생기지 않게). */
  type FailKind = 'auth' | 'perm' | 'exists' | 'ratelimit' | 'notfound' | 'config' | 'net';
  class DashError extends Error {
    kind: FailKind;
    /** 429 를 준 쪽이 알려 준 대기 초. 없으면 부르는 쪽이 알아서 정함. */
    retryAfterSec: number | null;
    constructor(kind: FailKind, message: string, retryAfterSec: number | null = null) {
      super(message);
      this.kind = kind;
      this.retryAfterSec = retryAfterSec;
    }
  }

  /* ── 설정 ─────────────────────────────────────────────────────── */
  let configCache: Config | null = null;
  async function getConfig(): Promise<Config> {
    if (configCache) return configCache;
    let res: Response;
    try {
      res = await fetch(CONFIG_URL, { cache: 'no-cache' });
    } catch {
      throw new DashError('net', '설정 파일을 못 받았다');
    }
    if (!res.ok) throw new DashError('config', '설정 파일이 없다');
    let v: Partial<Config>;
    try {
      v = (await res.json()) as Partial<Config>;
    } catch {
      throw new DashError('config', '설정 파일이 JSON 이 아니다');
    }
    if (!v.relay || !v.owner || !v.repo) throw new DashError('config', '설정에 relay, owner, repo 가 있어야 한다');
    /* 로컬 dev 서버(127.0.0.1, localhost)에서는 릴레이가 origin 을 거부한다. dev.mjs 의 /__relay 대행으로 */
    const local = /^(127\.0\.0\.1|localhost)$/.test(window.location.hostname);
    configCache = {
      relay: local ? window.location.origin + '/__relay' : String(v.relay).replace(/\/+$/, ''),
      owner: v.owner,
      repo: v.repo,
      branch: v.branch || 'main',
      eventsBranch: v.eventsBranch || DEFAULT_EVENTS_BRANCH,
    };
    return configCache;
  }

  /* ── 기기 흐름 ─────────────────────────────────────────────────── */
  type DeviceStart = { device_code: string; user_code: string; verification_uri: string; expires_in: number; interval: number };
  type TokenReply = {
    access_token?: string;
    expires_in?: number;
    refresh_token?: string;
    refresh_token_expires_in?: number;
    error?: string;
  };

  /* 몸통에 error 를 실어 보내는 것이 정상인 창구.
     기기 흐름 폴링의 authorization_pending 과 slow_down 은 실패가 아니라 진행 중이고,
     갱신의 실패는 저장 토큰을 지울지 말지를 부르는 쪽이 가려야 한다. 그래서 이 둘만 예외. */
  const BODY_ERROR_LEAVES = ['/device/token', '/device/refresh'];

  async function relayPost<T>(cfg: Config, leaf: string, body: Record<string, string>): Promise<T> {
    let res: Response;
    try {
      res = await fetch(cfg.relay + leaf, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      /* 여기서 죽는 가장 흔한 이유는 릴레이가 CORS 를 안 열었거나 주소가 틀린 것이다. */
      throw new DashError('net', '릴레이에 못 닿았다. 주소와 CORS 를 확인');
    }
    /* 401 만 인증 실패로 친다. 5xx 와 그 밖은 그때 못 닿은 것이라 토큰을 버릴 이유가 아니다. */
    if (res.status === 401) throw new DashError('auth', '릴레이가 401 을 줬다');
    /* 429 는 못 닿은 것이 아니라 잠깐 기다리라는 뜻. net 으로 던지면 폴링이 로그인 화면으로
       떨어져 흐름이 끊긴다. ratelimit 으로 갈라 부르는 쪽이 기다렸다 다시 오게 함. */
    if (res.status === 429) {
      const raw = Number(res.headers.get('retry-after'));
      const sec = Number.isFinite(raw) && raw > 0 ? Math.ceil(raw) : null;
      throw new DashError('ratelimit', '릴레이 요청 한도. 잠시 뒤 다시', sec);
    }
    if (!res.ok) throw new DashError('net', '릴레이가 ' + res.status + ' 를 줬다');
    let data: unknown;
    try {
      data = await res.json();
    } catch {
      throw new DashError('net', '릴레이 응답이 JSON 이 아니다');
    }
    if (!data || typeof data !== 'object') throw new DashError('net', '릴레이 응답이 객체가 아니다');
    const rec = data as Record<string, unknown>;
    /* ★ GitHub 은 HTTP 200 몸통에 {"error": ...} 를 넣는다. 안 보면 화면이 받는 중에 멈춘다. */
    if (!BODY_ERROR_LEAVES.includes(leaf) && typeof rec.error === 'string' && rec.error) {
      throw new DashError('net', 'GitHub: ' + rec.error);
    }
    if (leaf === '/device/code') {
      for (const key of ['device_code', 'user_code', 'verification_uri']) {
        if (typeof rec[key] !== 'string' || !rec[key]) {
          throw new DashError('net', '릴레이 응답에 ' + key + ' 가 없다');
        }
      }
    }
    return data as T;
  }

  function tokenFrom(reply: TokenReply): Saved {
    const now = Date.now();
    return {
      token: reply.access_token as string,
      expiresAt: typeof reply.expires_in === 'number' ? now + reply.expires_in * 1000 : null,
      refresh: reply.refresh_token || null,
      refreshExpiresAt:
        typeof reply.refresh_token_expires_in === 'number' ? now + reply.refresh_token_expires_in * 1000 : null,
    };
  }

  /**
   * 갱신 결과 셋.
   * - ok: 새 토큰
   * - dead: GitHub 명시적 거절. `used` 는 거절당한 판. 저장된 것이 그 판일 때만 삭제
   * - keep: 네트워크나 5xx. **삭제 안 함**. 이번 요청만 실패, 다음에 재시도
   */
  type RefreshOut = { kind: 'ok'; saved: Saved } | { kind: 'dead'; used: Saved | null } | { kind: 'keep' };

  /** GitHub 이 이 이름을 대면 갱신 토큰이 죽은 것. 그 밖의 이름은 다음에 다시 해 본다. */
  const DEAD_REFRESH_ERRORS = ['bad_refresh_token', 'unauthorized_client', 'incorrect_client_credentials', 'access_denied'];

  async function refreshOnce(cfg: Config, saved: Saved): Promise<RefreshOut> {
    if (!saved.refresh) return { kind: 'dead', used: saved };
    if (saved.refreshExpiresAt !== null && saved.refreshExpiresAt < Date.now()) return { kind: 'dead', used: saved };
    let reply: TokenReply;
    try {
      reply = await relayPost<TokenReply>(cfg, '/device/refresh', { refresh_token: saved.refresh });
    } catch (e) {
      return (e as DashError).kind === 'auth' ? { kind: 'dead', used: saved } : { kind: 'keep' };
    }
    if (reply.error) return DEAD_REFRESH_ERRORS.includes(reply.error) ? { kind: 'dead', used: saved } : { kind: 'keep' };
    if (!reply.access_token) return { kind: 'keep' };
    const next = tokenFrom(reply);
    saveToken(next);
    return { kind: 'ok', saved: next };
  }

  /* 패널 둘이 같은 순간에 읽으면 갱신이 두 번 나가고, 늦게 온 쪽이 먼저 받은 토큰 덮어쓰기 발생.
     진행 중인 갱신 하나로 병합. */
  let refreshing: Promise<RefreshOut> | null = null;

  /**
   * 탭 사이 갱신 하나. 잠금 안에서 저장소를 다시 읽고, 다른 탭이 이미 새 토큰을 적었으면
   * 그것을 씀. 갱신 토큰이 일회용이라 두 탭이 같은 판으로 갱신하면 늦은 쪽이 죽음.
   * 잠금이 없는 브라우저는 그냥 갱신. 그 판의 경합은 `liveToken` 의 dead 재확인이 받음
   */
  function refreshShared(cfg: Config, saved: Saved): Promise<RefreshOut> {
    const run = (): Promise<RefreshOut> => {
      const now = loadSaved();
      if (!now) return Promise.resolve({ kind: 'dead', used: null });
      if (now.token !== saved.token && !isExpired(now)) return Promise.resolve({ kind: 'ok', saved: now });
      return refreshOnce(cfg, now);
    };
    const locks = (navigator as unknown as {
      locks?: { request<T>(name: string, cb: () => Promise<T>): Promise<T> };
    }).locks;
    if (!locks) return run();
    /* 잠금 자체가 막힌 판 (불투명 출처) 만 잠금 없이 다시. 갱신이 이미 나간 뒤면 그대로 던짐 */
    let ran = false;
    try {
      return locks
        .request(STORE_KEY + '.refresh', () => {
          ran = true;
          return run();
        })
        .catch((e: unknown) => {
          if (ran) throw e;
          return run();
        });
    } catch {
      return run();
    }
  }

  function refresh(cfg: Config, saved: Saved): Promise<RefreshOut> {
    if (refreshing) return refreshing;
    const p = refreshShared(cfg, saved).then(
      (out) => {
        if (refreshing === p) refreshing = null;
        return out;
      },
      (e) => {
        if (refreshing === p) refreshing = null;
        throw e;
      }
    );
    refreshing = p;
    return p;
  }

  /**
   * 지금 쓸 수 있는 토큰. 없거나 죽었으면 null.
   * 갱신을 못 해 본 것(네트워크, 5xx)은 null 이 아니라 예외. 로그인이 풀린 것과 별개.
   */
  async function liveToken(cfg: Config): Promise<string | null> {
    const saved = loadSaved();
    if (!saved) return null;
    /* 만료를 안 밝힌 토큰은 만료가 없는 토큰. 갱신을 시도조차 안 하고 그대로 쓴다. */
    if (saved.expiresAt === null) return saved.token;
    if (!isExpired(saved)) return saved.token;
    const out = await refresh(cfg, saved);
    if (out.kind === 'ok') return out.saved.token;
    if (out.kind === 'dead') {
      /* 잠금 없는 판에서 다른 탭이 먼저 갱신했으면 저장소에 산 토큰이 있음. 그것을 씀 */
      const used = out.used;
      if (!used) return null;
      const now = loadSaved();
      if (now && now.token !== used.token && !isExpired(now)) return now.token;
      dropToken((s) => s.refresh === used.refresh);
      return null;
    }
    throw new DashError('net', '토큰 갱신에 못 닿았다. 잠시 뒤 다시');
  }

  /* ── 저장소 읽기와 쓰기 ─────────────────────────────────────────── */

  /** 경로 조각마다 encode. 빗금은 그대로 둬야 GitHub 이 폴더로 읽는다 */
  function encPath(path: string): string {
    return path.split('/').map(encodeURIComponent).join('/');
  }

  /** utf-8 을 base64 로. GitHub contents API 는 base64 만 받는다. 이벤트 파일은 작다 */
  function toBase64(text: string): string {
    const bytes = new TextEncoder().encode(text);
    let raw = '';
    for (const b of bytes) raw += String.fromCharCode(b);
    return window.btoa(raw);
  }

  /* 한 번에 하나만. 로그인 직후와 online 이 겹치면 같은 줄을 두 번 보냄 */
  let flushing: Promise<{ sent: number; left: number }> | null = null;

  /** 읽은 판 캐시의 열쇠. 셸이 방마다 읽은 파일을 셀 때도 같은 것 */
  function cacheKey(cfg: Config, path: string, opts?: DashReadOpts): string {
    return cfg.owner + '/' + cfg.repo + '@' + (opts?.ref || cfg.branch || 'main') + ':' + path;
  }

  function makeRepo(cfg: Config, onFresh?: (key: string) => void): DashRepoWrite {
    /** 이 화면 수명에 뒤에서 새 판을 받은 파일. 한 파일은 한 번만 */
    const revalidated = new Set<string>();
    const eventsBranch = cfg.eventsBranch || DEFAULT_EVENTS_BRANCH;

    /** contents 주소 하나. `extra` 는 `&per_page=100` 처럼 이미 encode 된 덧붙임 */
    function contentsUrl(path: string, ref?: string, extra?: string): string {
      return (
        API + '/repos/' + cfg.owner + '/' + cfg.repo + '/contents/' + encPath(path) +
        '?ref=' + encodeURIComponent(ref || cfg.branch || 'main') + (extra || '')
      );
    }

    /**
     * 절대 주소 하나를 GitHub 에서 받아 옴. 상태 갈래는 여기 한 곳.
     * `label` 은 실패 문구에 넣을 이름 (보통 경로). 주소를 그대로 보이면 토큰 자리까지 길어짐.
     *
     * 주소를 통째로 받는 이유는 목록의 다음 장. Link 머리표가 준 주소를 그대로 다시 부름.
     */
    async function callUrl(url: string, accept: string, label: string, retried = false, etag?: string, fresh = false): Promise<Response> {
      const token = await liveToken(cfg);
      if (!token) throw new DashError('auth', '로그인이 필요하다');
      let res: Response;
      const headers: Record<string, string> = { authorization: 'Bearer ' + token, accept, 'x-github-api-version': '2022-11-28' };
      /* 판 표식이 있으면 바뀌었을 때만 본문. 브라우저 HTTP 캐시가 끼면 304 가 200 으로 바뀌어 와 no-store */
      if (etag) headers['if-none-match'] = etag;
      try {
        res = await fetch(url, etag ? { headers, cache: 'no-store' } : fresh ? { headers, cache: 'no-cache' } : { headers });
      } catch {
        throw new DashError('net', 'GitHub 에 못 닿았다');
      }
      if (etag && res.status === 304) return res;
      if (res.status === 401) {
        /* 토큰이 죽었다. 그 사이 다른 탭이 새 토큰을 적었으면 그것으로 한 번 더 */
        const now = loadSaved();
        if (!retried && now && now.token !== token) return callUrl(url, accept, label, true, etag, fresh);
        dropToken((s) => s.token === token);
        throw new DashError('auth', '토큰이 만료됐다');
      }
      if (res.status === 404) {
        /* ★ **여기가 인가.** 권한이 없는 토큰도, 파일이 없는 경우도 똑같이 404.
           GitHub 이 일부러 안 가른다(있는지조차 안 알려 준다). 우리도 안 가른다. */
        throw new DashError('notfound', label + ' 를 못 읽는다 (없거나, 이 계정에 권한이 없다)');
      }
      if (res.status === 403 || res.status === 429) {
        /* 403 은 로그인이 풀린 것과 무관. 요청 한도가 대부분이고, 토큰은 정상.
           한도 머리표가 있으면 풀리는 시각까지 표시. */
        const left = res.headers.get('x-ratelimit-remaining');
        const reset = Number(res.headers.get('x-ratelimit-reset'));
        if (left !== null && Number.isFinite(reset) && reset > 0) {
          const at = new Date(reset * 1000);
          const hhmm = String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0');
          throw new DashError('ratelimit', 'GitHub 요청 한도. ' + hhmm + ' 뒤 다시');
        }
        throw new DashError('ratelimit', 'GitHub 이 막았다 (요청 한도이거나 App 권한 부족)');
      }
      if (!res.ok) throw new DashError('net', 'GitHub 이 ' + res.status + ' 를 줬다');
      return res;
    }

    /**
     * Link 머리표의 다음 장 주소. 없으면 null.
     *
     * GitHub 이 준 주소지만 그대로 믿지 않는다. 이 주소에는 **토큰이 실려 나간다.**
     * `api.github.com` 으로 시작하는 것만 받음.
     */
    function nextPageUrl(header: string | null): string | null {
      if (!header) return null;
      for (const part of header.split(',')) {
        const m = /<([^>]+)>\s*;\s*rel\s*=\s*"?next"?/i.exec(part);
        if (m && m[1].indexOf(API + '/') === 0) return m[1];
      }
      return null;
    }

    /** 본문과 판 표식. `etag` 를 주면 안 바뀐 판은 text null (304) */
    async function fetchFresh(path: string, ref?: string, etag?: string): Promise<{ text: string | null; etag: string | null }> {
      /* 큰 파일은 생성기가 옆에 .gz 를 같이 둔다. API 원문 받기는 압축이 없어 북마크 14MB 가 61초 (2026-10-09 실측).
         gz 3MB 를 받아 브라우저에서 풂. gz 가 없거나 못 풀면 원래 파일로 */
      if (GZ_PATHS.indexOf(path) >= 0 && typeof DecompressionStream === 'function') {
        try {
          const gz = await callUrl(contentsUrl(path + '.gz', ref), 'application/vnd.github.raw', path + '.gz', false, etag);
          if (gz.status === 304) return { text: null, etag: etag || null };
          if (gz.body) {
            const text = await new Response(gz.body.pipeThrough(new DecompressionStream('gzip'))).text();
            return { text, etag: gz.headers.get('etag') };
          }
        } catch {
          /* 원래 파일로 */
        }
      }
      const res = await callUrl(contentsUrl(path, ref), 'application/vnd.github.raw', path, false, etag);
      if (res.status === 304) return { text: null, etag: etag || null };
      return { text: await res.text(), etag: res.headers.get('etag') };
    }

    /**
     * 마지막 판이 있으면 그것을 바로 돌려주고, 이 화면 수명에 한 번 뒤에서 새 판을 받음.
     * 새 판이 다르면 저장하고 `onFresh` 로 알린다 (셸이 보던 방을 다시 그림). 다시 그릴 때는
     * 이미 받은 새 판이 저장돼 있어 같은 파일은 재수신 없음
     */
    async function readText(path: string, opts?: DashReadOpts): Promise<string> {
      const key = cacheKey(cfg, path, opts);
      const old = await cachedRead(key);
      if (opts?.fresh) {
        const etag = old === null ? undefined : (await cachedEtag(key)) || undefined;
        const got = await fetchFresh(path, opts.ref, etag);
        const text = got.text ?? old ?? '';
        await saveRead(key, text, got.etag);
        revalidated.add(key);
        return text;
      }
      if (old === null) {
        const got = await fetchFresh(path, opts?.ref);
        const text = got.text || '';
        void saveRead(key, text, got.etag);
        revalidated.add(key);
        return text;
      }
      /* 이벤트 브랜치 파일은 경로가 유일하고 한 번 쓰면 안 바뀜. 다시 물으면 파일 수만큼 요청만 늘어남 */
      if ((opts?.ref || '') === eventsBranch) return old;
      if (!revalidated.has(key)) {
        revalidated.add(key);
        void cachedEtag(key)
          .then((etag) => fetchFresh(path, opts?.ref, etag || undefined))
          .then(async (got) => {
            if (got.text === null) return;
            await saveRead(key, got.text, got.etag);
            if (got.text === old) return;
            onFresh?.(key);
          })
          .catch(() => undefined);
      }
      return old;
    }

    /**
     * 새 파일 하나. **덮어쓰기 없음.** sha 를 안 보내므로 같은 경로가 이미 있으면 422.
     *
     * 실패 갈래를 여기서 갈라 둔다. 읽기의 404 는 "없거나 권한 없음" 이지만, 쓰기의 404 와 403 은
     * 같은 하나다. 이 저장소가 보이는 토큰으로 쓰기만 막힌 것 (App 권한이 Read-only).
     * 그래서 auth 로 안 던진다. 토큰을 지우고 다시 로그인해도 같은 자리에서 또 막히고,
     * 사람은 왜 로그인이 자꾸 풀리나만 보게 됨
     */
    async function putNewJson(path: string, value: unknown, message: string): Promise<void> {
      const token = await liveToken(cfg);
      if (!token) throw new DashError('auth', '로그인이 필요하다');
      const body = JSON.stringify({
        /* 접두는 셸이 지킨다. 이벤트 브랜치 로그에서 화면이 만든 커밋을 한눈에 고르게 */
        message: message.indexOf('dash: ') === 0 ? message : 'dash: ' + message,
        content: toBase64(JSON.stringify(value, null, 2) + '\n'),
        branch: eventsBranch,
      });
      let res: Response;
      try {
        res = await fetch(API + '/repos/' + cfg.owner + '/' + cfg.repo + '/contents/' + encPath(path), {
          method: 'PUT',
          headers: {
            authorization: 'Bearer ' + token,
            accept: 'application/vnd.github+json',
            'content-type': 'application/json',
            'x-github-api-version': '2022-11-28',
          },
          body,
        });
      } catch {
        throw new DashError('net', 'GitHub 에 못 닿았다');
      }
      if (res.status === 401) {
        /* 다른 탭이 새 토큰을 적었으면 지우지 않음. 줄은 outbox 에 남아 다음에 감 */
        dropToken((s) => s.token === token);
        throw new DashError('auth', '토큰이 만료됐다');
      }
      if (res.status === 403 || res.status === 404) throw new DashError('perm', PERM_MSG);
      /* 이미 있는 경로. 409 는 브랜치가 그 사이에 움직인 것이라 다시 보내면 됨 */
      if (res.status === 422) throw new DashError('exists', path + ' 는 이미 있다');
      if (res.status === 429) throw new DashError('ratelimit', 'GitHub 요청 한도. 잠시 뒤 다시');
      if (!res.ok) throw new DashError('net', 'GitHub 이 ' + res.status + ' 를 줬다');
    }

    /** git 데이터 API 한 번. 쓰기 실패 갈래는 putNewJson 과 같다 */
    async function gitSend(method: string, tail: string, payload?: unknown): Promise<{ sha?: string; object?: { sha: string }; tree?: { sha: string } }> {
      const token = await liveToken(cfg);
      if (!token) throw new DashError('auth', '로그인이 필요하다');
      let res: Response;
      try {
        res = await fetch(API + '/repos/' + cfg.owner + '/' + cfg.repo + '/git/' + tail, {
          method,
          headers: {
            authorization: 'Bearer ' + token,
            accept: 'application/vnd.github+json',
            'content-type': 'application/json',
            'x-github-api-version': '2022-11-28',
          },
          body: payload === undefined ? undefined : JSON.stringify(payload),
        });
      } catch {
        throw new DashError('net', 'GitHub 에 못 닿았다');
      }
      if (res.status === 401) {
        dropToken((s) => s.token === token);
        throw new DashError('auth', '토큰이 만료됐다');
      }
      if (res.status === 403 || res.status === 404) throw new DashError('perm', PERM_MSG);
      /* ref 갱신의 422 는 브랜치가 그 사이 움직인 것 (fast-forward 아님) */
      if (res.status === 422) throw new DashError('exists', tail + ' 422');
      if (res.status === 429) throw new DashError('ratelimit', 'GitHub 요청 한도. 잠시 뒤 다시');
      if (!res.ok) throw new DashError('net', 'GitHub 이 ' + res.status + ' 를 줬다');
      return res.json();
    }

    /**
     * 새 파일 여럿을 **커밋 하나로**. 요청 수는 건수와 무관하게 다섯 (ref, commit, tree, commit, ref).
     * 파일마다 contents PUT 은 같은 브랜치 쓰기 대기로 건당 1초 남짓
     * (여러 건 설정의 한 건씩 느린 진행 원인, 2026-10-09 사용자 지적).
     *
     * 경로 중복 방지는 호출자 몫 (시각 + 기기 + 탭). 트리 쓰기는 같은 경로 덮어쓰기라
     * putNewJson 의 422 검사 없음. 그 사이 브랜치 이동 시 새 끝에서 재시도 (3번까지)
     */
    async function putNewJsonMany(files: Array<{ path: string; value: unknown }>, message: string): Promise<void> {
      if (!files.length) return;
      const branch = encPath(eventsBranch);
      const tree = files.map((f) => ({
        path: f.path,
        mode: '100644',
        type: 'blob',
        content: JSON.stringify(f.value, null, 2) + '\n',
      }));
      const msg = message.indexOf('dash: ') === 0 ? message : 'dash: ' + message;
      for (let attempt = 0; ; attempt++) {
        const head = await gitSend('GET', 'ref/heads/' + branch);
        const parent = head.object?.sha || '';
        const base = await gitSend('GET', 'commits/' + parent);
        const made = await gitSend('POST', 'trees', { base_tree: base.tree?.sha, tree });
        const commit = await gitSend('POST', 'commits', { message: msg, tree: made.sha, parents: [parent] });
        try {
          await gitSend('PATCH', 'refs/heads/' + branch, { sha: commit.sha, force: false });
          return;
        } catch (e) {
          if ((e as DashError).kind !== 'exists' || attempt >= 2) throw e;
        }
      }
    }

    /* 지금 저장소에 있는 줄 위에 얹는다. 들고 있던 벌에 얹으면 다른 탭이 그 사이에 넣은 것이 날아감 */
    function enqueueJson(path: string, value: unknown, message: string): void {
      const list = readOutbox();
      list.push({ path, value, message, at: new Date().toISOString() });
      saveOutbox(list);
    }

    /**
     * 앞에서부터 하나씩. **순서를 지킨다.** 같은 항목에 대한 두 이벤트가 뒤집혀 가면
     * 늦은 것이 이기는 규칙이 뒤집힌 순서로 적용됨.
     *
     * - exists: 먼저 간 것. 버리고 다음
     * - 그 밖: 멈추고 남김. 권한이든 네트워크든 다음 것도 같은 자리에서 막힘
     */
    async function flushOnce(): Promise<{ sent: number; left: number }> {
      let sent = 0;
      for (;;) {
        /* 보내는 사이에 사람이 또 태그를 달 수 있음. 그래서 매번 지금 줄을 다시 읽고,
           지울 때도 방금 보낸 경로 하나만 뺌. 통째로 덮으면 그 사이 들어온 것이 사라짐 */
        const list = readOutbox();
        if (!list.length) return { sent, left: 0 };
        const head = list[0];
        try {
          await putNewJson(head.path, head.value, head.message);
          sent++;
        } catch (e) {
          if ((e as DashError).kind !== 'exists') return { sent, left: readOutbox().length };
        }
        saveOutbox(readOutbox().filter((x) => x.path !== head.path));
      }
    }

    function flushOutbox(): Promise<{ sent: number; left: number }> {
      if (flushing) return flushing;
      const p = flushOnce().then(
        (out) => {
          if (flushing === p) flushing = null;
          return out;
        },
        (e) => {
          if (flushing === p) flushing = null;
          throw e;
        }
      );
      flushing = p;
      return p;
    }

    /** 그림 판 보관함. Cache Storage 가 없거나 막힌 창은 매번 받음 */
    const BLOB_CACHE = 'dash-repo-blobs-v1';
    async function blobCache(): Promise<Cache | null> {
      try {
        return typeof caches === 'undefined' ? null : await caches.open(BLOB_CACHE);
      } catch {
        return null;
      }
    }
    async function fetchBlob(path: string, key: string, box: Cache | null, etag?: string): Promise<Blob | null> {
      const res = await callUrl(contentsUrl(path), 'application/vnd.github.raw', path, false, etag);
      if (res.status === 304) return null;
      const blob = await res.blob();
      if (box) {
        const headers: Record<string, string> = { 'content-type': blob.type || 'application/octet-stream' };
        const tag = res.headers.get('etag');
        if (tag) headers.etag = tag;
        void box.put('https://dash.cache/' + encodeURIComponent(key), new Response(blob, { headers })).catch(() => undefined);
      }
      return blob;
    }
    async function readBlob(path: string): Promise<Blob> {
      const key = cacheKey(cfg, path);
      const box = await blobCache();
      const hit = box ? await box.match('https://dash.cache/' + encodeURIComponent(key)).catch(() => undefined) : undefined;
      if (!hit) {
        revalidated.add(key);
        return (await fetchBlob(path, key, box))!;
      }
      if (!revalidated.has(key)) {
        revalidated.add(key);
        void fetchBlob(path, key, box, hit.headers.get('etag') || undefined).catch(() => undefined);
      }
      return hit.blob();
    }

    return {
      readText,
      readBlob,
      async readJson<T>(path: string, opts?: DashReadOpts): Promise<T> {
        const text = await readText(path, opts);
        try {
          return JSON.parse(text) as T;
        } catch {
          throw new DashError('net', path + ' 가 JSON 이 아니다');
        }
      },
      /**
       * 폴더 하나를 **끝까지**. 없는 폴더는 빈 배열. 이벤트는 달마다 폴더가 생기므로,
       * 이번 달 폴더가 아직 없는 것이 정상인 상태. 그것까지 실패로 던지면 패널이 첫 화면에서
       * 오류 카드를 봄.
       *
       * ★ **한 장으로 안 끝난다.** contents API 는 장을 나눠 준다. 안 나누고 한 번만 부르면
       * 앞에서 최대 1,000 개까지만 오고 나머지는 **조용히 빠진다** (실패가 아니라 짧은 목록이
       * 온다. 패널은 그것이 전부인 줄 안다). 한 달에 이벤트가 1,000 건을 넘으면 그 달의 판정이
       * 통째로 사라지는 자리. `per_page=100` 을 걸고 Link 머리표의 next 를 끝까지 따라감.
       *
       * 배열이 아니면 빈 배열. 폴더가 아니라 파일 하나를 가리키면 객체가 온다. 목록을 물었는데
       * 목록이 아닌 것은 없는 것과 같이 친다 (없는 달과 같은 자리라 던지면 또 오류 카드).
       */
      async list(path: string, opts?: DashReadOpts): Promise<DashEntry[]> {
        const out: DashEntry[] = [];
        let url: string | null = contentsUrl(path, opts?.ref, '&per_page=100');
        /* 서버가 자기 자신을 next 로 주는 판에서 영원히 도는 것 방지. 100장이면 1만 개 */
        for (let page = 0; url && page < 100; page++) {
          let res: Response;
          try {
            res = await callUrl(url, 'application/vnd.github+json', path);
          } catch (e) {
            if ((e as DashError).kind === 'notfound') return page === 0 ? [] : out;
            throw e;
          }
          let raw: unknown;
          try {
            raw = await res.json();
          } catch {
            throw new DashError('net', path + ' 목록이 JSON 이 아니다');
          }
          if (!Array.isArray(raw)) return page === 0 ? [] : out;
          for (const e of raw as Array<{ name: string; path: string; type: string; size?: number }>) {
            out.push({
              name: e.name,
              path: e.path,
              type: e.type === 'dir' ? 'dir' : 'file',
              size: e.size || 0,
            });
          }
          url = nextPageUrl(res.headers.get('link'));
        }
        return out;
      },
      /**
       * 브랜치 하나의 파일 전부. **요청 한 번**.
       *
       * 이벤트 폴더는 없는 것이 정상인 자리다. 그것을 `list` 로 물으면 GitHub 이 404 를 주고,
       * 셸이 빈 배열로 바꿔도 브라우저 콘솔에는 빨간 404 가 남는다 (fetch 가 낸 줄이라 코드가
       * 못 지움). 트리는 브랜치가 있으면 200 이라 콘솔이 조용함
       *
       * 브랜치가 아예 없으면 그때만 404 고, 그것은 아직 아무것도 안 쓴 상태라 빈 배열.
       * `truncated` 는 미처리. 10만 항목 위에서만 잘리고, 그때는 `list` 로 돌아갈 자리
       */
      async tree(ref?: string): Promise<DashEntry[]> {
        const branch = ref || cfg.branch || 'main';
        const url =
          API + '/repos/' + cfg.owner + '/' + cfg.repo + '/git/trees/' +
          encodeURIComponent(branch) + '?recursive=1';
        let res: Response;
        try {
          /* 응답에 60초 보관이 붙어 와, 그대로 두면 방금 쓴 이벤트가 새로고침 뒤 1분 동안 안 보임. 늘 새 판인지 물음 */
          res = await callUrl(url, 'application/vnd.github+json', branch + ' 트리', false, undefined, true);
        } catch (e) {
          if ((e as DashError).kind === 'notfound') return [];
          throw e;
        }
        let raw: unknown;
        try {
          raw = await res.json();
        } catch {
          throw new DashError('net', branch + ' 트리가 JSON 이 아니다');
        }
        const list = (raw as { tree?: unknown }).tree;
        if ((raw as { truncated?: boolean }).truncated) throw new DashError('net', branch + ' 파일 목록이 일부만 도착했습니다.');
        if (!Array.isArray(list)) return [];
        const out: DashEntry[] = [];
        for (const e of list as Array<{ path?: string; type?: string; size?: number }>) {
          const p = typeof e.path === 'string' ? e.path : '';
          if (!p) continue;
          const at = p.lastIndexOf('/');
          out.push({
            name: at >= 0 ? p.slice(at + 1) : p,
            path: p,
            type: e.type === 'tree' ? 'dir' : 'file',
            size: e.size || 0,
          });
        }
        return out;
      },
      putNewJson,
      putNewJsonMany,
      enqueueJson,
      queued: (prefix) => readOutbox().filter((x) => x.path.startsWith(prefix)).map((x) => x.value),
      flushOutbox,
      eventsBranch,
      deviceId: deviceId(),
      /* 파일 이름은 패널이 만든다. 셸은 안 겹치는 조각만 준다 (기기 6자 + 탭 4자) */
      nonce: tabNonce(),
    };
  }

  /* ── 모양 ──────────────────────────────────────────────────────── */
  const STYLE_ID = 'mydash-style';
  function ensureStyle(): void {
    if (document.getElementById(STYLE_ID)) return;
    const el = document.createElement('style');
    el.id = STYLE_ID;
    /* 오락실(`arcade.css`)과 같은 방식. 위젯 옆의 `.css` 를 글자로 묶어 여기서 삽입
       위젯이 지연 로드라 셸의 캐시 목록을 안 건드리고 같이 실려 온다. */
    /* dash 장은 셸 CSS 가 없어 토큰과 공용 부품을 dash.css 가 채운다 */
    el.textContent = mydashCss + dashCss + discordChannelsCss + byeoruCss + keysCss + automationsCss + careerCss + motionCss;
    document.head.appendChild(el);
  }

  /* ── 목록 ───────────────────────────────────────────────────────
     ★ **목록이 탭이다.** 넓은 화면은 메뉴 (`.myd-menu`, ESC 메뉴 칸), 좁은 화면은 내용 위 가로 줄 (`.myd-strip`).
     패널 명부(`dashRegistry`)는 그대로 쓰되, 사람이 보는 자리는 이 표가 정한다. 북마크 방은 `mode: 'judge'` 로 열린다 (새로 들어온 순 열람, 판정은 상세).
     판정 대기 자리는 2026-09-23 에 북마크로 합침. 카톡 메모는 아직 패널이 없어
     자리만 있다(누르면 준비 중 한 줄).

     여기 없는 패널은 화면에 안 뜬다. 패널을 새로 붙이면 이 표에도 한 줄 넣는다. */
  type NavItem = {
    /** 주소(`?dash=`)에 남는 이름. 영소문자와 붙임표만 */
    id: string;
    label: string;
    /** 열 패널 id. 없으면 아직 패널이 없는 자리 */
    panel?: string;
    /** 패널에 넘길 갈래 (`DashPanelCtx.mode`) */
    mode?: string;
  };
  type NavGroup = { label: string; items: NavItem[] };

  /** 묶음 셋. i18n 이 늦게 오므로 부를 때마다 다시 만든다 */
  function navGroups(): NavGroup[] {
    return [
      {
        label: t('mydash.nav.now', undefined, '지금'),
        items: [
          { id: 'today', label: t('mydash.nav.home', undefined, '홈'), panel: 'home' },
          { id: 'appearance', label: '꾸미기', panel: 'appearance' },
          { id: 'user-presence', label: '내 상태', panel: 'user-presence' },
          { id: 'byeoru', label: '벼루 관리', panel: 'byeoru' },
          { id: 'automations', label: '자동화', panel: 'automations' },
          /* 앱 키와 기계 환경 변수를 한곳에. AI 사용 방과 머신 방에 흩어져 있던 것 (사용자 2026-12-25 "그리하자") */
          { id: 'keys', label: '키', panel: 'keys' },
        ],
      },
      {
        label: t('mydash.nav.kept', undefined, '모은 것'),
        items: [
          /* 그림일지. 하루마다 썸네일 한 장 (사용자 2026-12-24 "KarmoDash 좀 내가 마음에 들게") */
          { id: 'journal', label: '그림일지', panel: 'journal' },
          /* 판정 대기는 따로 방이 아니라 북마크 방의 상태 칩 (사용자 2026-09-23 합침, 기본 화면은 전체).
             카톡 메모 방도 없앰. 스크랩과 직접 적은 메모를 한 곳에서 보고 나눔 (사용자 2026-09-24 "일단 북마크로 하자").
             카톡 정리 방도 북마크에 병합 (사용자 2026-12-02), 옛 주소 `#kakao-daily` 는 room-alias.ts */
          { id: 'bookmarks', label: t('mydash.nav.bookmarks', undefined, '북마크'), panel: 'bookmarks', mode: 'judge' },
          { id: 'discord-channels', label: '디코 채널', panel: 'discord-channels' },
        ],
      },
      {
        label: t('mydash.nav.measured', undefined, '재는 것'),
        items: [
          { id: 'ai', label: t('mydash.nav.ai', undefined, 'AI 사용'), panel: 'ai-usage' },
          /* 머신 방. 옛 PC 성능 자리 (change.dash-machines, 2026-09-25) */
          { id: 'machines', label: t('mydash.nav.machines', undefined, '머신'), panel: 'machines' },
          /* 커리어 방. 지원서별 자소서 시안과 합격 사례 (사용자 2026-11-11). 정본 memo data/career */
          { id: 'career', label: '커리어', panel: 'career' },
          /* 플래너 (캘린더, 일기, 칸반, 연속일). 옛 캘린더 방 자리 (사용자 2026-09-23).
             오늘 방 (`daily`) 과 목표 방 (`goals`) 은 플래너의 보기로 합침 (사용자 2026-12-02). 옛 주소는 room-alias.ts */
          { id: 'planner', label: t('widgets.planner.title', undefined, '플래너'), panel: 'planner' },
          { id: 'discovery', label: '행사와 AI 소식', panel: 'discovery' },
        ],
      },
    ];
  }

  function navItems(): NavItem[] {
    const out: NavItem[] = [];
    for (const g of navGroups()) for (const it of g.items) out.push(it);
    return out;
  }

  /* ── 주소 ───────────────────────────────────────────────────────
     이 장 (`dash/index.html`) 이 곧 대시보드. 방은 해시로, 기본 방 (오늘) 은 주소를 비운다.
     방 이동은 `pushState` 로 항목을 쌓는다 (사용자 2026-12-02 "KarmoLab 처럼 뒤로 가기, 앞으로 가기가 되게").
     옛 결정 ("목록을 훑는 동안 뒤로 가기가 스무 번 쌓이지 않게 replaceState") 은 뒤집음.
     같은 주소는 안 쌓고 (nav-url.ts), 처음 열기와 뒤로 가기에서 돌아온 열기는 `replace` 라 항목을 안 늘린다. */
  function urlItem(): string {
    try {
      return decodeURIComponent(location.hash.replace(/^#/, ''));
    } catch {
      return '';
    }
  }
  /** 지금 `setUrlItem` 이 쓸 방식. 기본은 쌓기. 처음 열기와 뒤로 가기 처리는 `openFromUrl` 이 잠깐 `replace` 로 */
  let urlHow: UrlWrite = 'push';
  /**
   * 방 이름 뒤 `/` 는 방 안의 자리 (`#machines/Mois2`). 적고 읽는 쪽은 패널
   * 같은 방 다시 열기 (뒤에서 새 판을 받아 다시 그리기) 는 그 자리 유지
   * 목록에서 누르면 `keepSub` 거짓으로 방의 첫 화면
   */
  function setUrlItem(id: string, keepSub = true): void {
    const cur = urlItem();
    if (keepSub && id && cur.indexOf(id + '/') === 0) return;
    /* 주소를 못 고쳐도 화면은 바뀐다. 새로고침 때 첫 항목으로 돌아갈 뿐 (writeHash 가 삼킴) */
    writeHash(id, urlHow);
  }

  type EscMenuCells = {
    title: string;
    cells: Array<{ id: string; icon: string; label: string }>;
    pick: (id: string) => void;
    tools?: Array<{ label: () => string; pick: () => void }>;
    foot?: { label: string; pick: () => void };
  };

  /* dash 의 밝기와 배경 (사용자 2026-09-24 "테마 어디서 바꿈?"). lab 과 도메인이 달라 lab 설정이 안 넘어옴.
     열쇠 이름은 lab 과 같게 (`toolbox_theme`, `toolbox_home_bg`). 첫 칠은 dash/index.html 머리의 짧은 스크립트 */
  const THEME_KEY = 'toolbox_theme';
  const BG_KEY = 'toolbox_home_bg';
  /* 이름은 lab 설정의 첫 화면 배경 목록과 같게 (toolbox.ts HOME_BGS) */
  const BGS: Array<{ id: string; label: string }> = LOBBY_BACKGROUNDS.map(item => ({ id: item.id, label: item.name }));
  function readKey(k: string): string {
    try {
      return localStorage.getItem(k) || '';
    } catch {
      return '';
    }
  }
  function writeKey(k: string, v: string): void {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* 못 적으면 이번 화면만 */
    }
  }
  const lookTheme = (): string => (readKey(THEME_KEY) === 'light' ? 'light' : 'dark');
  const lookBg = (): string => (BGS.some((b) => b.id === readKey(BG_KEY)) ? readKey(BG_KEY) : 'auto');
  function applyLook(): void {
    const html = document.documentElement;
    html.setAttribute('data-theme', lookTheme());
    const bg = lookBg();
    if (bg === 'auto') html.removeAttribute('data-home-bg');
    else html.setAttribute('data-home-bg', bg);
    applyLobbyLook();
    window.dispatchEvent(new Event('dash-lobby-change'));
  }
  const lookTools = (): Array<{ label: () => string; pick: () => void }> => [
    {
      label: () =>
        t('mydash.menu.theme', undefined, '테마') + ' ' +
        (lookTheme() === 'light' ? t('settings.opt.light', undefined, '라이트') : t('settings.opt.dark', undefined, '다크')),
      pick: () => {
        writeKey(THEME_KEY, lookTheme() === 'light' ? 'dark' : 'light');
        applyLook();
      },
    },
    {
      label: () => t('mydash.menu.bg', undefined, '배경') + ' ' + (BGS.find((b) => b.id === lookBg()) || BGS[0]).label,
      pick: () => {
        const i = BGS.findIndex((b) => b.id === lookBg());
        writeKey(BG_KEY, BGS[(i + 1) % BGS.length].id);
        applyLook();
      },
    },
    {
      /* 켬, 줄임, 끔을 한 번 누를 때마다 돈다. 꾸미기 방에서 연출별로 끌 수 있음 (motion.ts) */
      label: () => '움직임 ' + (MOTION_LEVELS.find((m) => m.id === motionLevel()) || MOTION_LEVELS[0]).label,
      pick: () => {
        const i = MOTION_LEVELS.findIndex((m) => m.id === motionLevel());
        setMotionLevel(MOTION_LEVELS[(i + 1) % MOTION_LEVELS.length].id);
      },
    },
  ];
  type EscMenu = { open: () => void; use: (next: EscMenuCells | null) => void };
  function escMenu(): EscMenu | undefined {
    return (window as unknown as { KarmoEscMenu?: EscMenu }).KarmoEscMenu;
  }

  /* ── 그리기 ────────────────────────────────────────────────────── */
  function render(root: HTMLElement): void {
    ensureStyle();
    applyLook();
    root.innerHTML =
      '<div class="myd">' +
      '<button type="button" class="myd-menu" aria-haspopup="dialog" aria-label="' +
      esc(t('mydash.shell.menu', undefined, '메뉴')) + '">&#9776;</button>' +
      '<nav class="myd-strip" aria-label="' + esc(t('mydash.shell.title', undefined, '내 대시보드')) + '">' +
      '<div class="myd-groups"></div>' +
      '<button type="button" class="myd-item myd-strip-out" data-logout="strip" hidden></button>' +
      '</nav>' +
      '<section class="myd-main">' +
      '<div class="myd-head"><h2 class="myd-title"></h2><span class="myd-stat"></span>' +
      '<span class="myd-acct"></span>' +
      '<button type="button" class="myd-btn ghost" data-logout="1" hidden></button></div>' +
      '<div class="myd-body"></div>' +
      '</section>' +
      '</div>';
    const acctEl = root.querySelector('.myd-acct') as HTMLElement;
    const outBtn = root.querySelector('[data-logout="1"]') as HTMLButtonElement;
    /* 좁은 화면과 레일의 가로 줄 끝. 머리 줄의 계정과 나가기는 거기서 숨긴다 (폰 390 에서 한 행을 통째로 먹었다) */
    const stripOut = root.querySelector('[data-logout="strip"]') as HTMLButtonElement;
    const navEl = root.querySelector('.myd-groups') as HTMLElement;
    const titleEl = root.querySelector('.myd-title') as HTMLElement;
    const statEl = root.querySelector('.myd-stat') as HTMLElement;
    const bodyEl = root.querySelector('.myd-body') as HTMLElement;

    outBtn.textContent = t('mydash.shell.logout', undefined, '나가기');
    stripOut.textContent = outBtn.textContent;

    /* dash 전용 front 의 메뉴 버튼 (D2b 시안). 넓은 화면에는 셸 사이드바가 없어 방을 옮길 곳이 없음.
       ESC 메뉴 판 (lib/esc-menu.ts) 에 칸을 대시보드 방으로 바꿔 끼워 연다. 로그인 뒤에만 */
    const menuBtn = root.querySelector('.myd-menu') as HTMLButtonElement;
    /* 칸 한 벌은 여기 보관, 누를 때 끼움.
       로그인이 ESC 메뉴 조각 (boot-late.js, defer) 보다 먼저 끝나면 그때의 use() 는 헛돎.
       그래서 전역 KarmoEscMenuPending 에도 남김. 조각이 뒤에 떠도 주움 */
    let menuCells: EscMenuCells | null = null;
    function setMenuCells(next: EscMenuCells | null): void {
      menuCells = next;
      (window as unknown as { KarmoEscMenuPending?: EscMenuCells | null }).KarmoEscMenuPending = next;
      escMenu()?.use(next);
    }
    menuBtn.addEventListener('click', () => {
      const m = escMenu();
      if (!m || !menuCells) return;
      m.use(menuCells);
      m.open();
    });

    /* 패널이 붙여 둔 뒷정리. 패널을 갈아 끼울 때마다 부른다. 안 부르면 타이머가 쌓인다. */
    let cleanups: Array<() => void> = [];
    /* 지금 보던 자리를 다시 그리는 함수. 오류 카드의 다시 시도 가 호출.
       로그인 화면으로 갈 때마다 비운다. */
    let reopen: (() => void) | null = null;
    /* ★ **패널마다 제 칸 하나.** 셸이 `bodyEl` 을 그대로 건네면 늦게 끝난 async render 가
       이미 다음 패널이 그려 놓은 화면 위에 덮어쓰기 (패널을 빨리 두 번 바꿀 때).
       그래서 패널을 열 때마다 새 div 를 만들어 붙이고 그 div 만 건넴. 갈아 끼울 때 이전 div 는
       DOM 에서 떼므로, 늦게 온 render 는 떨어진 div 에 그리기. 화면에는 아무 일 없음. */
    let panelBox: HTMLElement | null = null;
    /** online 이벤트 떼는 손. 대시보드 한 판에 하나 */
    let stopOnline: (() => void) | null = null;
    let stopPlannerSync: (() => void) | null = null;
    /* 머리말 한 줄(statEl)과 실패 보고는 화면에 하나뿐이라 칸으로 못 가름. 세대 번호로 가름.
       지금 세대가 아닌 패널이 부르면 무시. */
    let panelGen = 0;
    /** 지금 열린 목록 항목 id */
    let currentItem = '';
    /** 목록의 작은 수. 홈이 채운다. 목록을 다시 그려도 남게 여기 든다 */
    const counts: Record<string, string> = {};

    function disposePanel(): void {
      panelGen++;
      for (const fn of cleanups) {
        try {
          fn();
        } catch {
          /* 치우다 죽어도 다음 것은 치운다 */
        }
      }
      cleanups = [];
      if (panelBox) {
        panelBox.remove();
        panelBox = null;
      }
    }
    function say(html: string): void {
      disposePanel();
      bodyEl.innerHTML = html;
    }

    /** 목록에 있는 그 항목. 없으면 null */
    function itemById(id: string): NavItem | null {
      /* 옛 주소는 room-alias.ts. 방 안의 자리 (`machines/Mois2`) 는 방 이름만 보고 자리는 패널이 읽음 */
      const want = resolveRoom(id).room;
      return navItems().filter((x) => x.id === want)[0] || null;
    }
    /** 그 항목이 열 패널. 코드가 아직 안 실렸으면 null */
    function panelFor(it: NavItem): DashPanel | null {
      if (!it.panel) return null;
      return reg.panels.filter((p) => p.id === it.panel)[0] || null;
    }

    /**
     * 목록을 처음부터 다시 그린다. `enabled` 가 거짓이면 회색으로 보이되 못 누름
     * (로그인 전. 무엇이 있는 화면인지는 보이고, 눌러 봐야 읽을 것이 없다).
     */
    function paintNav(enabled: boolean): void {
      navEl.textContent = '';
      for (const g of navGroups()) {
        const box = document.createElement('div');
        box.className = 'myd-group';
        for (const it of g.items) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'myd-item' + (it.id === currentItem ? ' on' : '');
          b.setAttribute('data-item', it.id);
          if (it.panel) b.setAttribute('data-panel', it.panel);
          b.disabled = !enabled;
          const label = document.createElement('span');
          label.className = 'myd-label';
          label.textContent = it.label;
          const n = document.createElement('span');
          n.className = 'myd-n';
          n.setAttribute('data-n', it.id);
          n.textContent = counts[it.id] || '';
          b.appendChild(label);
          b.appendChild(n);
          b.addEventListener('click', () => {
            pickRoom(it.id);
          });
          box.appendChild(b);
        }
        navEl.appendChild(box);
      }
    }

    function markNav(): void {
      for (const b of Array.from(navEl.querySelectorAll('.myd-item'))) {
        const on = b.getAttribute('data-item') === currentItem;
        b.classList.toggle('on', on);
        /* 좁은 화면의 가로 줄은 넘기는 줄. 지금 방이 끝에 잘려 글자가 안 보이던 것 (390 폭 플래너, 2026-10-07).
           그 줄 안에서만 옆으로 밀고 페이지는 안 움직임 */
        const row = b.closest('.myd-groups') as HTMLElement | null;
        if (on && row && row.scrollWidth > row.clientWidth) {
          const el = b as HTMLElement;
          const left = el.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
          const right = left + el.offsetWidth;
          if (left < row.scrollLeft) row.scrollLeft = Math.max(0, left - 8);
          else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth + 8;
        }
      }
    }

    /** 목록 오른쪽 작은 수. 홈이 읽은 값을 그대로 쓴다 */
    function setCount(id: string, value: string): void {
      counts[id] = value;
      const el = navEl.querySelector('[data-n="' + id + '"]');
      if (el) el.textContent = value;
    }

    /** 여는 손. 로그인 뒤에 `showDashboard` 가 갈아 끼운다 */
    let openItem = (id: string): void => {
      /* 로그인 전에는 목록이 회색이라 여기 올 일이 없다 */
      void id;
    };

    /* ── 로그인 전 화면.
       이 사이트는 공개다. 남이 이 주소를 열 수 있고, 열면 **이게 뭔지**와 **왜 안 보이는지**가
       바로 보여야 한다. 데이터는 한 줄도 안 그린다. 로그인 전에는 그릴 데이터가 아예 없다
       (셸이 아무것도 안 받아 왔다). 대신 무엇을 읽는 화면인지는 밝힌다.

       ★ 화면틀은 로그인 전에도 보인다 (사용자 2026-09-16). 목록은 살아 있고, 오늘은 빈 카드
       일곱, 다른 자리는 로그인 안내. 로그인 카드가 화면을 통째로 차지하던 것을 위쪽 한 장으로. */
    function showLoggedOut(cfg: Config | null, why?: string): void {
      stopPlannerSync?.();
      stopPlannerSync = null;
      reopen = null;
      acctEl.textContent = '';
      outBtn.hidden = true;
      stripOut.hidden = true;
      statEl.textContent = '';

      function wireLogin(): void {
        const btn = bodyEl.querySelector('[data-login]') as HTMLButtonElement | null;
        btn?.addEventListener('click', () => void startLogin());
      }

      /* 로그인 전의 열기. 화면틀이 있는 패널(홈)은 그것을, 나머지는 안내 한 장 */
      openItem = (id: string): void => {
        const it = itemById(id);
        if (!it) return;
        currentItem = it.id;
        markNav();
        setUrlItem(roomUrlName(id, it.id));
        titleEl.textContent = it.label;
        const panel = panelFor(it);
        disposePanel();
        /* 로그인해야 들어간다 (사용자 2026-09-22). 빈 패널 뼈대도 안 그린다 */
        bodyEl.innerHTML =
          '<div class="myd-card myd-card--login">' +
          (why ? '<div class="myd-warn">' + esc(why) + '</div>' : '') +
          '<div class="myd-row"><button class="myd-btn" data-login="1">GitHub 로 로그인</button></div>' +
          '</div>';
        wireLogin();
      };

      paintNav(true);
      const raw = urlItem();
      openFromUrl(itemById(raw) ? raw : 'today');
      /* 로그인 전 dash front 는 목록도 제목도 없다. 문 하나 */
      titleEl.textContent = '';
      root.classList.add('myd--gate');
    }

    function showConfigHelp(msg: string): void {
      paintNav(false);
      titleEl.textContent = t('mydash.shell.title', undefined, '내 대시보드');
      say(
        '<div class="myd-card">' +
          '<div class="myd-warn">아직 설정이 없습니다. ' + esc(msg) + '</div>' +
          '<div class="myd-note">' +
          '<code>apps/karmolab/data/mydash-config.json</code> 을 만들어야 합니다. ' +
          '같은 폴더의 <code>mydash-config.example.json</code> 을 복사해 <code>relay</code>, ' +
          '<code>owner</code>, <code>repo</code> 를 채우세요. ' +
          '비밀값은 여기 들어가지 않습니다. client id 와 secret 은 릴레이 쪽 환경변수입니다.' +
          '</div></div>'
      );
    }

    /** 기기 흐름. 폰에서는 코드를 눌러 복사하고 새 탭에서 붙여 넣는 흐름이 된다. */
    async function startLogin(): Promise<void> {
      let cfg: Config;
      try {
        cfg = await getConfig();
      } catch (e) {
        const err = e as DashError;
        if (err.kind === 'config') showConfigHelp(err.message);
        else showLoggedOut(null, err.message);
        return;
      }
      say('<div class="myd-card"><div class="myd-note">GitHub 에 기기 코드를 받는 중...</div></div>');
      let start: DeviceStart;
      try {
        start = await relayPost<DeviceStart>(cfg, '/device/code', {});
      } catch (e) {
        showLoggedOut(cfg, (e as Error).message);
        return;
      }
      const deadline = Date.now() + (start.expires_in || 900) * 1000;
      /* 릴레이가 준 주소다. https 가 아니면 링크로 안 걸고 글자로만 보여 준다. */
      const openUrl = httpsUrl(start.verification_uri);
      say(
        '<div class="myd-card">' +
          '<div class="myd-note">아래 코드를 GitHub 에 넣으세요. 이 화면은 그대로 두면 됩니다.</div>' +
          '<div class="myd-code" data-code="1">' + esc(start.user_code) + '</div>' +
          '<div class="myd-row">' +
          (openUrl
            ? '<a class="myd-btn" target="_blank" rel="noopener noreferrer" href="' +
              esc(openUrl) + '">GitHub 열기</a>'
            : '<span class="myd-note">' + esc(start.verification_uri) + ' 를 직접 여세요.</span>') +
          '<button class="myd-btn ghost" data-copy="1">코드 복사</button>' +
          '<button class="myd-btn ghost" data-cancel="1">그만두기</button>' +
          '</div>' +
          '<div class="myd-note" data-poll="1">기다리는 중...</div>' +
          '</div>'
      );
      const pollEl = bodyEl.querySelector('[data-poll]') as HTMLElement;
      let stopped = false;
      (bodyEl.querySelector('[data-cancel]') as HTMLElement | null)?.addEventListener('click', () => {
        stopped = true;
        showLoggedOut(cfg);
      });
      (bodyEl.querySelector('[data-copy]') as HTMLElement | null)?.addEventListener('click', () => {
        /* 클립보드는 권한과 https 를 탄다. 안 되면 코드가 화면에 그대로 있으니 손으로 옮기면 된다. */
        try {
          void navigator.clipboard?.writeText(start.user_code);
          pollEl.textContent = '복사했습니다. GitHub 에 붙여 넣으세요.';
        } catch {
          pollEl.textContent = '복사가 안 됩니다. 코드를 손으로 옮기세요.';
        }
      });
      cleanups.push(() => {
        stopped = true;
      });

      let wait = Math.max(5, start.interval || 5) * 1000;
      const tick = async (): Promise<void> => {
        if (stopped) return;
        if (Date.now() > deadline) {
          showLoggedOut(cfg, '코드가 만료됐습니다. 다시 시작하세요.');
          return;
        }
        let reply: TokenReply;
        try {
          reply = await relayPost<TokenReply>(cfg, '/device/token', { device_code: start.device_code });
        } catch (e) {
          const err = e as DashError;
          /* 릴레이 한도는 실패가 아니라 진행 중. slow_down 과 같은 자리에서 처리.
             흐름을 안 끊고 retry-after (없으면 지금 간격의 2배) 만큼 쉬었다 다시 */
          if (err && err.kind === 'ratelimit') {
            const backoff = err.retryAfterSec ? err.retryAfterSec * 1000 : wait * 2;
            pollEl.textContent = '요청이 몰려 잠시 쉬는 중...';
            window.setTimeout(() => void tick(), backoff);
            return;
          }
          showLoggedOut(cfg, (e as Error).message);
          return;
        }
        if (reply.access_token) {
          saveToken(tokenFrom(reply));
          void showDashboard(cfg);
          return;
        }
        if (reply.error === 'authorization_pending') {
          pollEl.textContent = '아직 기다리는 중...';
        } else if (reply.error === 'slow_down') {
          /* GitHub 이 너무 자주라고 하면 **5초 더** 늘린다. 안 늘리면 계속 slow_down 만 온다. */
          wait += 5000;
        } else if (reply.error === 'expired_token') {
          showLoggedOut(cfg, '코드가 만료됐습니다. 다시 시작하세요.');
          return;
        } else if (reply.error === 'access_denied') {
          showLoggedOut(cfg, '승인을 취소했습니다.');
          return;
        } else if (reply.error) {
          showLoggedOut(cfg, 'GitHub: ' + reply.error);
          return;
        }
        window.setTimeout(() => void tick(), wait);
      };
      window.setTimeout(() => void tick(), wait);
    }

    /**
     * 밀린 쓰기를 지금 보낸다. 화면에는 **보낸 것이 있을 때만** 한 줄.
     * 0 건이면 아무 말도 안 함. 아무 일 없는 화면에 매번 줄이 붙으면 사람이 안 읽게 됨.
     */
    async function flushAndSay(repo: DashRepoWrite): Promise<void> {
      let out: { sent: number; left: number };
      try {
        out = await repo.flushOutbox();
      } catch {
        /* 여기서 죽어도 화면은 그대로. 남은 것은 outbox 에 있고 다음 기회에 다시 */
        return;
      }
      if (out.sent > 0) {
        statEl.textContent = '밀린 기록 ' + out.sent + '건 보냄' + (out.left ? ', ' + out.left + '건 남음' : '');
      }
    }

    /* 오프라인에서 쌓인 것을 그물이 돌아온 순간에 보냄. 대시보드 한 판에 하나만 걺 */
    function watchOnline(repo: DashRepoWrite): void {
      if (stopOnline) return;
      const onOnline = (): void => void flushAndSay(repo);
      window.addEventListener('online', onOnline);
      stopOnline = (): void => {
        window.removeEventListener('online', onOnline);
        stopOnline = null;
      };
    }

    function logout(cfg: Config): void {
      /* 읽은 판도 같이 비움 (saveToken) */
      saveToken(null);
      setMenuCells(null);
      /* 토큰이 없으면 보낼 수도 없음. 남은 outbox 는 안 지움. 다시 로그인하면 그때 감 */
      stopOnline?.();
      for (const k of Object.keys(counts)) delete counts[k];
      writeHash('', 'replace');
      showLoggedOut(cfg);
    }

    /* ── 로그인 뒤 ── */
    async function showDashboard(cfg: Config): Promise<void> {
      stopPlannerSync?.();
      const sessionScope = {};
      root.classList.remove('myd--gate');
      /* 뒤에서 받은 새 판이 다르면 보던 방을 다시 그림. 여러 파일이 연달아 와도 한 번만.
         ★ 그 파일을 **지금 방이 읽었을 때만.** 다른 방 파일로 다시 그리면 판정 초안, 거름, 스크롤이 사라짐.
         쓰는 방이거나 입력 칸에 손이 있으면 강제로 안 그리고 다시 그리기 버튼만 띄움 */
      let freshTimer = 0;
      /** 지금 방이 연 뒤 읽은 파일 열쇠. 방을 열 때마다 새 벌 */
      let roomKeys = new Set<string>();
      const freshKeys = new Set<string>();
      const repo = makeRepo(cfg, (key) => {
        freshKeys.add(key);
        window.clearTimeout(freshTimer);
        freshTimer = window.setTimeout(() => {
          const hit = Array.from(freshKeys).some((k) => roomKeys.has(k));
          freshKeys.clear();
          if (!hit || !reopen) return;
          if (roomBusy()) showFreshNote();
          else reopen();
        }, 400);
      });
      stopPlannerSync = startPlannerSync(repo, cfg.owner + '/' + cfg.repo + '/' + repo.eventsBranch);

      /** 지금 방을 다시 그리면 입력이 사라지는 판. 쓰는 방, 또는 입력 칸에 커서 */
      function roomBusy(): boolean {
        const id = panelBox?.getAttribute('data-panel-box') || '';
        if (WRITE_PANELS.includes(id) || panelBox?.hasAttribute('data-busy')) return true;
        const el = document.activeElement as HTMLElement | null;
        if (!el || !bodyEl.contains(el)) return false;
        return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
      }

      /** 다시 그리기 버튼 한 줄. 방 칸 바로 위. 방을 갈면 bodyEl 과 같이 사라짐 */
      function showFreshNote(): void {
        if (!panelBox || bodyEl.querySelector('[data-fresh]')) return;
        const note = document.createElement('div');
        note.className = 'myd-row';
        note.setAttribute('data-fresh', '1');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'myd-btn ghost';
        btn.textContent = '새 판 있음, 다시 그리기';
        btn.addEventListener('click', () => {
          if (reopen) reopen();
        });
        note.appendChild(btn);
        bodyEl.insertBefore(note, panelBox);
      }
      /* 로그인 뒤 한 번. 지난 화면에서 그물이 끊겨 못 보낸 것이 남아 있을 수 있음 */
      void flushAndSay(repo);
      watchOnline(repo);
      acctEl.textContent = cfg.owner + '/' + cfg.repo;
      acctEl.title = cfg.owner + '/' + cfg.repo;
      outBtn.hidden = false;
      outBtn.onclick = (): void => logout(cfg);
      stripOut.hidden = false;
      stripOut.title = cfg.owner + '/' + cfg.repo;
      // 가로 줄 끝에 늘 떠 있어 탭을 넘기다 눌림. 한 번 물음
      stripOut.onclick = (): void => { if (window.confirm(t('mydash.shell.logoutAsk', undefined, '이 기기에서 나갈까요?'))) logout(cfg); };
      {
        setMenuCells({
          title: t('shell.menu.dashboard', undefined, '대시보드'),
          cells: navItems().map((it) => ({ id: it.id, icon: roomIcon(it.id), label: it.label })),
          pick: (id) => pickRoom(id),
          tools: lookTools(),
          foot: { label: outBtn.textContent || '', pick: () => logout(cfg) },
        });
      }

      /** 아직 패널이 없는 자리. 자리는 두고 그 말만 한다 */
      function showSoon(it: NavItem): void {
        titleEl.textContent = it.label;
        statEl.textContent = '';
        say(
          '<div class="myd-card"><div class="myd-note">' +
            esc(t('mydash.shell.soon', undefined, '아직 준비 중입니다. 자리만 잡아 뒀습니다.')) +
            '</div></div>'
        );
      }

      /** 패널 코드가 안 실린 자리. 지연 로드가 반쯤 실패하면 여기로 온다 */
      function showMissing(it: NavItem): void {
        titleEl.textContent = it.label;
        statEl.textContent = '';
        say(
          '<div class="myd-card"><div class="myd-warn">' +
            esc(t('mydash.shell.noPanel', undefined, '이 화면의 코드가 안 실렸습니다. 새로고침하세요.')) +
            '</div></div>'
        );
      }

      function openPanel(it: NavItem, panel: DashPanel): void {
        disposePanel();
        bodyEl.textContent = '';
        titleEl.textContent = it.label;

        /* 이 패널의 칸. 다음 패널로 넘어가면 `disposePanel` 이 떼어 냄. */
        const gen = panelGen;
        const isCurrent = (): boolean => gen === panelGen;
        const mine = document.createElement('div');
        mine.setAttribute('data-panel-box', panel.id);
        bodyEl.appendChild(mine);
        panelBox = mine;

        const status = (text: string): void => {
          if (!isCurrent()) return;
          statEl.textContent = text;
        };
        statEl.textContent = '';
        /* 이 방이 읽은 파일을 세는 겉. 뒤에서 온 새 판이 이 방 것인지 가를 때 씀 */
        const keys = new Set<string>();
        roomKeys = keys;
        const roomRepo: DashRepoWrite = {
          ...repo,
          readText: (p, o) => {
            keys.add(cacheKey(cfg, p, o));
            return repo.readText(p, o);
          },
          readJson: <T>(p: string, o?: DashReadOpts): Promise<T> => {
            keys.add(cacheKey(cfg, p, o));
            return repo.readJson<T>(p, o);
          },
        };
        const ctx: DashPanelCtx<DashRepoWrite> = {
          root: mine,
          repo: roomRepo,
          sessionCacheScope: sessionScope,
          /* 링크 조립용 이름 셋. 패널이 근거에서 원본 파일로 내려갈 때 씀 */
          repoInfo: { owner: cfg.owner, repo: cfg.repo, branch: cfg.branch || 'main' },
          status,
          mode: it.mode,
          setCount: (id, value) => {
            if (!isCurrent()) return;
            setCount(id, value);
          },
          openItem: (id) => {
            if (!isCurrent()) return;
            openItem(id);
          },
          openMenu: () => {
            if (!isCurrent()) return;
            menuBtn.click();
          },
          isCurrent,
          ghToken: () => liveToken(cfg),
          /* 이미 넘어간 패널이 뒤늦게 맡기면 다음 패널 목록에 섞임. 그 자리에서 치우기. */
          onDispose: (fn) => {
            if (!isCurrent()) {
              try {
                fn();
              } catch {
                /* 치우다 죽어도 화면은 그대로 */
              }
              return;
            }
            cleanups.push(fn);
          },
        };
        try {
          /* ★ **갈래는 타입에만 있다.** 저장소 객체는 하나고, 읽기 패널의 ctx 타입에는
             putNewJson 이 없어 부를 수가 없음. 화면 쪽 차단 문구는 없앰 (쓰기가 붙었다).
             토큰에 쓰기 권한이 있는지는 여기서 못 알아냄. 첫 쓰기가 403, 404 로 막힐 때
             `perm` 으로 안내 (makeRepo 의 putNewJson). */
          const out = panel.render(ctx);
          void Promise.resolve(out).catch((e: unknown) => {
            if (isCurrent()) onPanelFail(cfg, e);
          });
        } catch (e) {
          onPanelFail(cfg, e);
        }
      }

      openItem = (id: string): void => {
        const it = itemById(id);
        if (!it) return;
        currentItem = it.id;
        markNav();
        /* 별칭이 방 안의 보기를 가리키면 (`daily` -> `planner/today`) 주소에 그 보기까지 적어 패널이 읽게 */
        setUrlItem(roomUrlName(id, it.id));
        roomKeys = new Set<string>();
        reopen = (): void => {
          currentItem = '';
          openItem(it.id);
        };
        if (!it.panel) {
          showSoon(it);
          return;
        }
        const panel = panelFor(it);
        if (!panel) {
          showMissing(it);
          return;
        }
        openPanel(it, panel);
      };

      paintNav(true);
      /* 새로고침해도 같은 화면. 주소에 남은 자리가 먼저고, 없거나 모르는 이름이면 오늘. 처음 열기는 항목을 안 쌓는다 */
      const raw = urlItem();
      openFromUrl(itemById(raw) ? raw : 'today');
    }

    /**
     * 패널이 던진 것. 여기서 막히면 화면이 끝이라 나갈 길이 늘 하나는 있어야 함
     *
     * ★ **토큰을 지우는 것은 auth 뿐.** 401 을 받은 것만 로그인이 풀린 것.
     * 나머지는 토큰이 멀쩡한데 다른 이유로 못 읽은 것이라, 지우면 멀쩡한 로그인을 버리고
     * 기기 흐름을 처음부터 다시 타게 됨 (한도에 걸린 사람에게 더 많은 요청을 시킴).
     * - ratelimit, net: 잠깐 못 닿음. 그대로 두고 다시 시도
     * - notfound: 파일 하나가 없거나 그 경로에 권한이 없는 것. **토큰 문제가 아님.**
     *   경로를 문구에 그대로 보이고 다시 시도. 계정을 바꾸려면 목록 맨 아래 나가기
     * - perm: 읽기는 되는데 쓰기가 막힌 것. 토큰을 지우면 안 됨. 다시 로그인해도 같은 자리에서
     *   또 막히고, 사람이 보는 것은 로그인이 자꾸 풀리는 화면뿐. GitHub App 설치 화면에서
     *   Contents 를 Read & write 로 바꾸고 승인해야 풀림
     * - config: 설정 파일 문제. 토큰과 무관하므로 안내만
     */
    function onPanelFail(cfg: Config, e: unknown): void {
      const err = e as DashError;
      const kind: FailKind = err && err.kind ? err.kind : 'net';
      const msg = err && err.message ? err.message : '알 수 없는 실패';
      if (kind === 'auth') {
        showLoggedOut(cfg, '로그인이 풀렸습니다. 다시 로그인하세요.');
        return;
      }
      statEl.textContent = '';
      if (kind === 'config') {
        showConfigHelp(msg);
        return;
      }
      say(
        '<div class="myd-card"><div class="myd-warn">' +
          esc(msg) +
          '</div>' +
          (kind === 'notfound'
            ? '<div class="myd-note">로그인은 그대로입니다. 저장소에 그 경로가 없거나, ' +
              '이 계정이 그 경로를 못 읽습니다. 계정을 바꾸려면 목록 맨 아래 나가기.</div>'
            : '') +
          (kind === 'perm'
            ? '<div class="myd-note">로그인은 그대로입니다. 읽기는 되는데 <b>쓰기 권한</b>이 ' +
              '없습니다. GitHub 의 App 설치 화면에서 Repository permissions 의 Contents 를 ' +
              'Read &amp; write 로 바꾸고 승인한 뒤 다시 시도하세요. 다시 로그인하지 않아도 ' +
              '됩니다. 못 보낸 기록은 이 기기에 남아 있다가 권한이 풀리면 같이 올라갑니다.</div>'
            : '') +
          '<div class="myd-row"><button class="myd-btn ghost" data-retry="1">다시 시도</button></div>' +
          '</div>'
      );
      (bodyEl.querySelector('[data-retry]') as HTMLElement | null)?.addEventListener('click', () => {
        /* 토큰은 그대로. 보던 자리만 다시 그린다. 없으면 목록부터 다시. */
        if (reopen) reopen();
        else void showDashboard(cfg);
      });
    }

    /**
     * 목록, ESC 메뉴에서 방 고르기 (다른 화면으로 가는 이동이라 항목을 쌓음).
     * 지금 방을 다시 누르면 그 방의 자리 (`#planner/goals`) 는 두고 다시 그리기만.
     * 첫 화면 주소로 되돌려 쌓으면 AI 사용, 커리어처럼 첫 화면 주소를 제 손으로 다듬는 방에서
     * 같은 화면이 항목으로 두 번 쌓임 (`#ai` 를 쌓고 곧 `#ai/usage` 로 바뀜). 방 안의 이동은 방 안 버튼 몫
     */
    function pickRoom(id: string): void {
      setUrlItem(id, id === currentItem);
      openItem(id);
    }

    /**
     * 주소를 따라 방 열기 (처음 열기, 뒤로 가기, 앞으로 가기, 주소창의 해시 수정). 항목은 안 쌓음.
     * 돌아온 항목이 별칭이면 새 주소로 바꿔 적되 (`replace`) 항목 수는 그대로. 같은 주소는 nav-url 이 거름
     */
    function openFromUrl(id: string): void {
      const prev = urlHow;
      urlHow = 'replace';
      try {
        openItem(id);
      } finally {
        urlHow = prev;
      }
    }

    /* `popstate` 와 `hashchange` 둘 다 듣는다. 뒤로 가기는 둘 다 오고 (같은 일은 두 번째가 헛돎: 이미 그 방),
       해시만 고친 것은 `hashchange`. `pushState` 와 `replaceState` 는 둘 다 안 냄. 방 안의 자리 (`#planner/goals`) 는
       그 방의 패널이 `hashchange` 로 따라감. 로그인 문 (`.myd--gate`) 에서는 문 그대로, 주소만 둔다 (로그인하면 주소를 읽음) */
    const syncFromUrl = (): void => {
      if (!root.isConnected || root.classList.contains('myd--gate')) return;
      const raw = urlItem();
      const it = itemById(raw);
      const id = it ? it.id : 'today';
      /* 별칭 (#daily, #judge) 은 같은 방 안에서도 보기가 바뀌고 주소도 새로 적어야 하므로 다시 연다 */
      const aliased = it !== null && isAliasName(raw);
      if (id !== currentItem || aliased || (!it && raw !== '')) openFromUrl(it ? raw : id);
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('hashchange', syncFromUrl);

    /* ── 첫 진입 ── */
    paintNav(false);
    titleEl.textContent = t('mydash.shell.title', undefined, '내 대시보드');
    void (async () => {
      let cfg: Config;
      try {
        cfg = await getConfig();
      } catch (e) {
        const err = e as DashError;
        if (err.kind === 'config') showConfigHelp(err.message);
        else showLoggedOut(null, err.message);
        return;
      }
      let token: string | null;
      try {
        token = await liveToken(cfg);
      } catch (e) {
        /* 갱신을 못 해 본 것. 저장 토큰은 그대로 두고 이번 화면만 로그인 길로 보낸다. */
        showLoggedOut(cfg, (e as Error).message);
        return;
      }
      if (token) void showDashboard(cfg);
      else showLoggedOut(cfg);
    })();
  }

  /* 목록의 이름은 그리는 그 순간에 정해진다. 옮긴 말을 미리 받아 둔다 */
  void loadNamespace('mydash').catch(() => undefined);

  /* dash 전용 장 (`dash-app.ts`) 이 부르는 자리 */
  (window as unknown as { KarmoDashShell?: { render: (el: HTMLElement) => void } }).KarmoDashShell = { render };
})();

export {};
