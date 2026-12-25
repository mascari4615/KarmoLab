/**
 * 미래시 달력 화면 (GET /mirae). 게임마다 앞으로 열릴 픽업과 이벤트를 날짜 칸 하나에.
 * - 일정은 apps/mirae 의 예약 실행이 하루 세 번 만들어 MIRAE_DATA_URL 에 올림. 여기는 받아서 셸 (public/mirae.html) 에 넣어 보낼 뿐
 * - 받은 것은 10분 동안 그대로 씀. 지났으면 가진 것을 먼저 보내고 뒤에서 새로 받음. 한 시간 넘게 아무도 안 열었으면 새로 받을 때까지 기다림
 * - 못 받으면 가진 것, 가진 것도 없으면 셸의 안내. 받은 때가 자료 안에 있어 오래된 것은 화면이 스스로 알림 (js/mirae.js)
 */
import fs from 'node:fs';
import path from 'node:path';
import { PAGE_CSP, SECURITY_HEADERS, send, type Route } from '../http.ts';
import { allowMiraeFolders, registerImage } from './img.ts';
import { versionShell } from './static.ts';

export const MIRAE_DATA_URL = 'https://mirae.mascari4615.com/data.json';
const FRESH_MS = 10 * 60_000;
const STALE_MS = 60 * 60_000;
/** 못 받은 뒤 다시 물을 때까지. 원본이 멈춘 동안 화면을 열 때마다 기다리지 않게 */
const RETRY_MS = 30_000;
const TIMEOUT_MS = 5000;
const MAX_BYTES = 2_000_000;

export type MiraeOptions = { fetch?: typeof fetch; now?: () => number };

type Pics = { art?: unknown; logo?: unknown; img?: unknown; icon?: unknown };
/** 그림 주소를 같은 출처의 것으로 (img.ts). 허용한 곳의 것이 아니면 뺌 */
function own<T extends Pics>(x: T): T {
  const out = { ...x };
  for (const k of ['art', 'logo', 'img', 'icon'] as const) if (k in out) out[k] = registerImage(out[k], 'mirae') ?? undefined;
  return out;
}

/** 화면이 읽는 뼈대만 확인. 한 건마다의 규칙은 만드는 쪽 (apps/mirae/core/contract.mjs) 이 지킴 */
export function readData(text: string): string {
  const data = JSON.parse(text) as { at?: unknown; games?: Record<string, Pics & { items?: unknown; pics?: unknown }> } | null;
  const games = data && typeof data.games === 'object' && data.games ? Object.values(data.games) : [];
  if (typeof data?.at !== 'string' || !games.length || !games.every((g) => Array.isArray(g?.items))) throw new Error('shape');
  allowMiraeFolders(games.flatMap((g) => (Array.isArray(g.pics) ? g.pics : [])));
  for (const g of games) {
    Object.assign(g, own({ icon: g.icon }));
    delete g.pics;
    g.items = (g.items as (Pics & { names?: Pics[] })[]).filter((x) => Array.isArray(x?.names)).map((x) => own({ ...x, names: x.names!.map(own) }));
  }
  return JSON.stringify(data);
}

/** 셸에 자료를 넣음. `<` 를 바꿔 자료 안의 글자가 태그로 안 읽힘 */
export function miraePage(shell: string, json: string | null): string {
  const slot = 'id="data">null<';
  if (!shell.includes(slot)) throw new Error('mirae.html 에 자료 자리가 없음');
  return shell.replace(slot, () => `id="data">${(json ?? 'null').replace(/</g, '\\u003c')}<`);
}

/** 일정 받기. 한 번에 하나만 물음 */
export function miraeData(options: MiraeOptions = {}): () => Promise<string | null> {
  const get = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  let json: string | null = null;
  let gotAt = -Infinity;
  let nextAt = -Infinity;
  let asking: Promise<void> | null = null;
  const ask = async (): Promise<void> => {
    try {
      const res = await get(MIRAE_DATA_URL, { headers: { 'User-Agent': 'karmogg/1.0' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(String(res.status));
      const text = await res.text();
      if (text.length > MAX_BYTES) throw new Error('too_large');
      json = readData(text);
      gotAt = now();
      nextAt = gotAt + FRESH_MS;
    } catch (error) {
      console.error(`[maple-room] 미래시 일정 받기 실패: ${(error as Error).message}`);
      nextAt = now() + RETRY_MS;
    } finally {
      asking = null;
    }
  };
  return async () => {
    if (!asking && now() >= nextAt) asking = ask();
    if (asking && now() - gotAt > STALE_MS) await asking;
    return json;
  };
}

export function miraeRoute(publicDir: string, build: () => string, options: MiraeOptions = {}): Route {
  const shellPath = path.join(path.resolve(publicDir), 'mirae.html');
  const data = miraeData(options);
  return async (req, res, url) => {
    if (url.pathname !== '/mirae' && url.pathname !== '/mirae/') return false;
    const method = req.method ?? 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      send(res, 405, { error: 'method' });
      return true;
    }
    const body = Buffer.from(miraePage(versionShell(fs.readFileSync(shellPath, 'utf8'), build()), await data()));
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': body.length, 'Content-Security-Policy': PAGE_CSP });
    res.end(method === 'HEAD' ? undefined : body);
    return true;
  };
}
