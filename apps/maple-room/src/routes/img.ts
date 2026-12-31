/**
 * 같은 출처 그림 대리. 넥슨 그림 (캐릭터 그림, 장비와 심볼 아이콘) 을 /img/<종류>/<해시> 로 서빙해 CSP img-src 'self' 를 유지.
 * - SSRF 방지: 클라이언트는 URL 을 주지 않는다. 서버가 넥슨 응답에서 본 URL 만 registerImage 로 등록하고 해시로 가리킴
 * - 미래시의 그림은 자료에서 온 주소. 자료가 적은 폴더 안의 것과 앱 장터의 아이콘만 (allowMiraeFolders), 종류 mirae 로만
 * - 등록 조건: https, 호스트 open.api.nexon.com 정확 일치 (또는 ddragon.leagueoflegends.com 의 프로필 아이콘, 롤체 챔피언 얼굴, 티어 문장, 챔피언 큰 그림, 롤 챔피언 얼굴 경로만, 또는 스팀 호스트들과 로스트아크 그림 호스트의 정해진 경로만), 포트와 계정 정보 없음, 길이 2KB 이하
 * - 받기 조건: 리다이렉트 따라가지 않음 (3xx 는 실패), 200 만, content-type 은 png, gif, jpeg, webp 만 (svg 거절), 512KB 상한, 5초 시간 제한
 * - 디스크 캐시: MAPLE_ROOM_DATA/img-cache/<해시>.<확장자>. 7일 지나면 다시 받음. 합계 64MB, 2000개를 넘으면 오래된 것부터 지움
 * - 등록부는 메모리 (최근 4000개). 재시작 뒤에는 방이나 상세를 열 때 다시 등록되고, 디스크에 있는 그림은 등록 없이도 서빙
 * - 캐릭터 그림 동작과 표정: /img/char/<해시>?a=A02&e=E09 (화면이 쓰는 코드 허용 목록만, 넥슨 look 주소의 action, emotion).
 *   허용 목록 = 변형 수 상한 (캐시 밀어내기와 넥슨 요청 증폭 차단). public/js/face.js 와 같은 코드
 *   서버가 등록된 URL 뒤에 붙여 새 URL 을 만들고 그 해시로 따로 캐시. 클라이언트가 주는 것은 해시와 두 코드뿐
 * - 챌섭 공략 표의 아이템 그림: /img/guide/<아이템 번호>. 번호는 서버의 허용 목록 (guide-icons.ts) 에 있는 것만
 * - 캐시에 없는 변형을 넥슨에서 새로 받는 것은 IP (정규화, HMAC 가명) 마다 분당 IMG_VARIANT_FETCHES_PER_MINUTE 회.
 *   넘으면 기본 그림으로 대신 (넥슨 요청 증폭과 캐시 밀어내기 차단)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SECURITY_HEADERS, clientIp, normalizeIp, send, type Route } from '../http.ts';
import { DailyHmac } from '../daily-hmac.ts';
import { GUIDE_ICONS, nexonIconUrl } from '../guide-icons.ts';

export const IMG_KINDS = ['char', 'item', 'icon', 'art', 'pose', 'posek', 'mirae'] as const;
export type ImgKind = (typeof IMG_KINDS)[number];
export const IMG_ALLOWED_HOST = 'open.api.nexon.com';
/** 롤체 프로필 아이콘 (Data Dragon). 호스트를 통째로 풀지 않고 (호스트 + 경로 패턴) 쌍으로만 */
export const IMG_ICON_HOST = 'ddragon.leagueoflegends.com';
const ICON_PATH = /^\/cdn\/(?:\d{1,3}\.\d{1,3}\.\d{1,3}\/img\/(?:profileicon\/\d{1,7}|tft-champion\/\w{1,60}|champion\/[A-Za-z]{2,20}|tft-regalia\/[A-Z][a-z]{2,12})\.png|img\/champion\/(?:splash|loading)\/[A-Za-z]{2,20}_\d{1,3}\.jpg)$/;
/** 스팀 프로필 사진과 게임 그림. 호스트마다 그 경로 모양만 */
const STEAM_PATHS: Record<string, RegExp> = {
  'avatars.steamstatic.com': /^\/[a-f0-9]{40}(?:_medium|_full)?\.jpg$/,
  'cdn.cloudflare.steamstatic.com': /^\/steam\/apps\/\d{1,8}\/(?:header|library_hero|library_600x900)\.jpg$/,
  'shared.steamstatic.com': /^\/(?:store_item_assets\/steam\/apps\/\d{1,8}\/(?:[a-f0-9]{40}\/)?(?:header|library_hero|library_600x900|library_capsule)\w{0,40}|community_assets\/images\/apps\/\d{1,8}\/[a-f0-9]{40})\.jpg$/,
};
/** 로스트아크 캐릭터 전신 그림. v = 그림이 바뀐 때 */
const LOA_HOSTS = new Set(['cdn-lostark.game.onstove.com', 'img.lostark.co.kr']);
const LOA_PATH = /^\/armory\/\d{1,2}\/[A-F0-9]{64}\.(?:jpg|png)$/i, LOA_QUERY = /^(?:\?v=\d{1,20})?$/;
/**
 * 미래시의 그림. 오는 곳은 게임마다 자료가 적어 옴 (apps/mirae/games 의 pics). 새 게임에 이 파일을 안 고치게
 * - 자료는 우리 저장소가 만들고, 그 안의 일정 하나하나는 남의 표에서 옴. 그래서 폴더는 믿고 그림 주소는 그 폴더 안인지 봄
 * - 안쪽 이름 (한 마디, .local, .internal, 숫자 주소) 은 폴더로 안 받음
 */
const miraeFolders = new Set<string>();
/** 앱 장터의 게임 아이콘 */
const APP_ICON = /^https:\/\/is\d-ssl\.mzstatic\.com\/image\/thumb\/[\w./%-]{1,400}\/128x128bb\.webp$/;
export function allowMiraeFolders(folders: unknown[]): void {
  miraeFolders.clear();
  for (const f of folders.slice(0, 100)) {
    if (typeof f !== 'string' || !/^https:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,24}\/(?:[\w.~-]+\/)+$/.test(f) || /^https:\/\/[^/]*\.(?:local|internal|localhost|home|lan|arpa)\//.test(f)) continue;
    if (new URL(f).toString() === f) miraeFolders.add(f);
  }
}
/** 방 배경 (남의 게임 그림이라 저장소에 없음). 운영자가 <데이터 폴더>/scene/<이름>.webp 로 두면 /img/scene/<이름> 으로 서빙, 없으면 404 */
export const IMG_SCENES = ['town-hene', 'town-leafre', 'town-yeoro', 'town-chuchu', 'town-lache', 'town-arcana', 'town-morass', 'town-limen', 'town-cern', 'town-arcs', 'town-esfera', 'town-moonbridge', 'town-odium', 'town-dowon', 'town-arteria', 'town-carcion', 'icon-maple', 'icon-tft', 'icon-lol', 'icon-steam', 'icon-loa'];
export const IMG_MAX_BYTES = 512 * 1024;
export const IMG_TIMEOUT_MS = 5000;
export const IMG_CACHE_TTL_MS = 7 * 86400e3;
export const IMG_CACHE_MAX_BYTES = 64 * 1024 * 1024;
export const IMG_CACHE_MAX_FILES = 2000;
/** IP 마다 분당 새로 받는 그림 변형 (동작, 표정) 수 */
export const IMG_VARIANT_FETCHES_PER_MINUTE = 20;
const REGISTRY_MAX = 4000;
const URL_MAX = 2048;

/** 확장자 <-> content-type. svg 는 스크립트를 품을 수 있어 뺌 */
const TYPES: Record<string, string> = { png: 'image/png', gif: 'image/gif', jpg: 'image/jpeg', webp: 'image/webp' };
const EXT_OF: Record<string, string> = Object.fromEntries(Object.entries(TYPES).map(([ext, type]) => [type, ext]));
const HASH = /^[a-f0-9]{32}$/;
/** 동작: 성장, 잠수, 1등, 쉼. 표정: 역주행, 레벨업, 파괴 추정, 1등, 99% 지옥 */
const ACTIONS = new Set(['A02', 'A04', 'A05', 'A07']);
const EMOTIONS = new Set(['E03', 'E09', 'E12', 'E13', 'E20']);

/** 등록된 캐릭터 그림 URL 에 동작, 표정을 붙인 URL. 형식이 틀리면 null (빈 값은 안 붙임) */
export function lookVariant(base: string, action: string | null, emotion: string | null): string | null {
  if ((action && !ACTIONS.has(action)) || (emotion && !EMOTIONS.has(emotion))) return null;
  const u = new URL(base);
  if (action) u.searchParams.set('action', action);
  if (emotion) u.searchParams.set('emotion', emotion);
  return allowedImageUrl(u.toString());
}

/** 해시 -> 넥슨 URL. 삽입 순서 = 오래된 순 */
const registry = new Map<string, string>();

/** 넥슨 그림 URL 이 등록 조건에 맞으면 정규화한 문자열, 아니면 null */
export function allowedImageUrl(raw: unknown, mirae = false): string | null {
  if (typeof raw !== 'string' || !raw || raw.length > URL_MAX) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.port !== '' || u.username || u.password) return null;
  // 호스트마다 규칙이 따로: 넥슨은 호스트 일치, Data Dragon 은 ICON_PATH 네 경로 (쿼리 없음, 정규화된 경로로 판정)
  const okHost = u.hostname === IMG_ALLOWED_HOST || (u.hostname === IMG_ICON_HOST && !u.search && ICON_PATH.test(u.pathname))
    || (!u.search && Object.hasOwn(STEAM_PATHS, u.hostname) && STEAM_PATHS[u.hostname]!.test(u.pathname))
    || (mirae && (APP_ICON.test(u.toString()) || [...miraeFolders].some((f) => u.toString().startsWith(f))))
    || (LOA_HOSTS.has(u.hostname) && LOA_PATH.test(u.pathname) && LOA_QUERY.test(u.search));
  if (!okHost) return null;
  u.hash = '';
  return u.toString();
}

const hashOf = (url: string) => crypto.createHash('sha256').update(url).digest('hex').slice(0, 32);

/**
 * 서버가 넥슨 응답에서 본 그림 URL 을 등록하고 같은 출처 경로를 돌려줌. 조건에 안 맞으면 null.
 * 화면으로 나가는 값은 이 경로뿐 (넥슨 URL 은 안 나감)
 */
export function registerImage(raw: unknown, kind: ImgKind): string | null {
  const url = allowedImageUrl(raw, kind === 'mirae');
  if (!url) return null;
  const hash = hashOf(url);
  registry.delete(hash);
  registry.set(hash, url);
  while (registry.size > REGISTRY_MAX) registry.delete(registry.keys().next().value!);
  return `/img/${kind}/${hash}`;
}

/** 시험 전용 */
export const resetImageRegistry = () => registry.clear();

/**
 * 정리한 상세 값 안의 `icon` 필드 (넥슨 URL) 를 같은 출처 경로로 바꿈. 조건에 안 맞으면 null.
 * 제자리 수정이 아니라 새 값을 만듦 (저장본은 넥슨 URL 그대로)
 */
export function proxyIcons<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => proxyIcons(v)) as T;
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = k === 'icon' ? registerImage(v, 'item') : proxyIcons(v);
  return out as T;
}

export interface ImgFetchResult {
  status: number;
  contentType: string;
  contentLength: number | null;
  /** 몸통을 조각으로. 상한을 넘으면 받는 쪽이 멈춤 */
  body: AsyncIterable<Uint8Array> | null;
  cancel: () => void;
}
export type ImgFetcher = (url: string) => Promise<ImgFetchResult>;

const defaultFetcher: ImgFetcher = async (url) => {
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(IMG_TIMEOUT_MS), headers: { accept: 'image/png,image/webp,image/gif,image/jpeg' } });
  const len = Number(res.headers.get('content-length'));
  return {
    status: res.status,
    contentType: res.headers.get('content-type') ?? '',
    contentLength: Number.isFinite(len) && res.headers.has('content-length') ? len : null,
    body: res.body as AsyncIterable<Uint8Array> | null,
    cancel: () => void res.body?.cancel().catch(() => {}),
  };
};

class ImgError extends Error {}

/** 넥슨에서 그림 하나. 조건 위반은 ImgError */
async function download(fetcher: ImgFetcher, url: string): Promise<{ bytes: Buffer; ext: string }> {
  // 등록부에 있는 URL 이라도 받기 직전에 다시 확인
  if (allowedImageUrl(url, true) !== url) throw new ImgError('host');
  const res = await fetcher(url);
  try {
    if (res.status !== 200) throw new ImgError(`status ${res.status}`);
    const ext = EXT_OF[res.contentType.split(';')[0].trim().toLowerCase()];
    if (!ext) throw new ImgError('type');
    if (res.contentLength != null && res.contentLength > IMG_MAX_BYTES) throw new ImgError('size');
    if (!res.body) throw new ImgError('empty');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > IMG_MAX_BYTES) throw new ImgError('size');
      chunks.push(Buffer.from(chunk));
    }
    if (!size) throw new ImgError('empty');
    return { bytes: Buffer.concat(chunks), ext };
  } finally {
    res.cancel();
  }
}

export interface ImgRouteOptions {
  fetcher?: ImgFetcher;
  now?: () => number;
  maxBytes?: number;
  maxFiles?: number;
  /** 루프백으로만 듣는 서버. CF-Connecting-IP 신뢰 (변형 속도 제한의 IP) */
  trustProxy?: boolean;
}

/** GET /img/:kind/:hash. 캐시 폴더 = cacheDir */
export function imgRoute(cacheDir: string, options: ImgRouteOptions = {}): Route {
  const fetcher = options.fetcher ?? defaultFetcher;
  const now = options.now ?? (() => Date.now());
  const maxBytes = options.maxBytes ?? IMG_CACHE_MAX_BYTES;
  const maxFiles = options.maxFiles ?? IMG_CACHE_MAX_FILES;
  const inflight = new Map<string, Promise<{ bytes: Buffer; ext: string } | null>>();
  const ipTags = new DailyHmac(now);
  /** IP 가명 -> 최근 1분 새 변형 받은 시각들 */
  const variantHits = new Map<string, number[]>();
  /** 새 변형을 받아도 되면 기록하고 true */
  const allowVariant = (req: Parameters<Route>[0]): boolean => {
    const t = now();
    const key = ipTags.tag(normalizeIp(clientIp(req, Boolean(options.trustProxy))));
    const list = (variantHits.get(key) ?? []).filter((x) => t - x < 60e3);
    if (variantHits.size > 5000) for (const [k, v] of variantHits) if (!v.some((x) => t - x < 60e3)) variantHits.delete(k);
    if (list.length >= IMG_VARIANT_FETCHES_PER_MINUTE) {
      variantHits.set(key, list);
      return false;
    }
    list.push(t);
    variantHits.set(key, list);
    return true;
  };

  const cached = (hash: string): { file: string; ext: string; fresh: boolean } | null => {
    for (const ext of Object.keys(TYPES)) {
      const file = path.join(cacheDir, `${hash}.${ext}`);
      try {
        const st = fs.statSync(file);
        return { file, ext, fresh: now() - st.mtimeMs < IMG_CACHE_TTL_MS };
      } catch {
        /* 없음 */
      }
    }
    return null;
  };

  /** 합계와 개수 상한을 넘으면 오래된 (mtime) 것부터, 7일 지난 것도 지움 */
  const sweep = () => {
    try {
      const files = fs
        .readdirSync(cacheDir)
        .filter((f) => /^[a-f0-9]{32}\.[a-z]+$/.test(f))
        .map((f) => {
          const st = fs.statSync(path.join(cacheDir, f));
          return { f, size: st.size, at: st.mtimeMs };
        })
        .sort((a, b) => a.at - b.at);
      let total = files.reduce((s, x) => s + x.size, 0);
      let count = files.length;
      for (const x of files) {
        if (total <= maxBytes && count <= maxFiles && now() - x.at < IMG_CACHE_TTL_MS) break;
        fs.rmSync(path.join(cacheDir, x.f), { force: true });
        total -= x.size;
        count -= 1;
      }
    } catch (error) {
      console.error('[maple-room] 그림 캐시 정리 실패:', error);
    }
  };

  const fetchAndStore = async (hash: string, url: string) => {
    try {
      const got = await download(fetcher, url);
      try {
        fs.mkdirSync(cacheDir, { recursive: true });
        for (const ext of Object.keys(TYPES)) fs.rmSync(path.join(cacheDir, `${hash}.${ext}`), { force: true });
        const file = path.join(cacheDir, `${hash}.${got.ext}`);
        const tmp = `${file}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, got.bytes);
        fs.renameSync(tmp, file);
        // 받은 시각 = mtime (7일 판정과 오래된 순 정리의 기준)
        fs.utimesSync(file, now() / 1000, now() / 1000);
        sweep();
      } catch (error) {
        console.error('[maple-room] 그림 캐시 저장 실패:', error);
      }
      return got;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`[maple-room] 그림 받기 실패 ${hash}: ${reason}`);
      return null;
    }
  };

  const reply = (res: Parameters<Route>[1], bytes: Buffer, ext: string, head: boolean) => {
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': TYPES[ext],
      'Content-Length': bytes.length,
      // 해시 = URL 이라 같은 주소는 같은 그림. 하루 캐시
      'Cache-Control': 'public, max-age=86400',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    res.end(head ? undefined : bytes);
  };

  return async (req, res, reqUrl, parts) => {
    if (parts[0] !== 'img') return false;
    const method = req.method ?? 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      send(res, 405, { error: 'method' });
      return true;
    }
    const [, kind, baseHash] = parts;
    if (kind === 'scene' && parts.length === 3 && IMG_SCENES.includes(baseHash)) {
      let bytes: Buffer;
      try {
        bytes = fs.readFileSync(path.join(cacheDir, '..', 'scene', `${baseHash}.webp`));
      } catch {
        send(res, 404, { error: 'not_found' });
        return true;
      }
      reply(res, bytes, 'webp', method === 'HEAD');
      return true;
    }
    const guide = kind === 'guide' && /^\d{7}$/.test(baseHash ?? '') && GUIDE_ICONS.has(Number(baseHash)) ? nexonIconUrl(Number(baseHash)) : null;
    if (parts.length !== 3 || (!guide && (!(IMG_KINDS as readonly string[]).includes(kind) || !HASH.test(baseHash ?? '')))) {
      send(res, 404, { error: 'not_found' });
      return true;
    }
    // 동작, 표정 (캐릭터 그림만). 붙인 URL 의 해시가 캐시와 받기의 열쇠
    const action = reqUrl.searchParams.get('a');
    const emotion = reqUrl.searchParams.get('e');
    let hash = guide ? hashOf(guide) : baseHash;
    let url = guide ?? registry.get(baseHash);
    if (action || emotion) {
      const okCodes = kind === 'char' && (!action || ACTIONS.has(action)) && (!emotion || EMOTIONS.has(emotion));
      if (!okCodes) {
        send(res, 404, { error: 'not_found' });
        return true;
      }
      // 등록부에 없으면 (재시작 뒤) 변형 열쇠를 못 만들어 기본 그림 캐시로 대신
      const variant = url ? lookVariant(url, action, emotion) : null;
      if (variant) {
        const vHash = hashOf(variant);
        // 캐시에 있는 변형은 제한 없이, 새로 받아야 하는 변형만 IP 마다 분당 상한. 넘으면 기본 그림으로
        if (cached(vHash)?.fresh || inflight.has(vHash) || allowVariant(req)) {
          hash = vHash;
          url = variant;
        }
      }
    }
    const hit = cached(hash);
    if (hit?.fresh) {
      reply(res, fs.readFileSync(hit.file), hit.ext, method === 'HEAD');
      return true;
    }
    if (!url) {
      // 등록부에 없으면 (재시작 뒤 등) 지난 캐시라도 줌. 그것도 없으면 404
      if (hit) reply(res, fs.readFileSync(hit.file), hit.ext, method === 'HEAD');
      else send(res, 404, { error: 'not_found' });
      return true;
    }
    let job = inflight.get(hash);
    if (!job) {
      job = fetchAndStore(hash, url).finally(() => inflight.delete(hash));
      inflight.set(hash, job);
    }
    const got = await job;
    if (got) reply(res, got.bytes, got.ext, method === 'HEAD');
    else if (hit) reply(res, fs.readFileSync(hit.file), hit.ext, method === 'HEAD');
    else send(res, 502, { error: 'upstream' });
    return true;
  };
}
