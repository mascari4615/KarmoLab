import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Book, Page } from './book';
import type { Conductor } from './conductor';

/**
 * 마법 자리의 주소들 (`/magic/...`). 다른 출처에서 온 POST 는 webBody 앞단이 이미 거절함.
 *
 * 장은 늘 책의 목록에서 찾음. 주소로 온 이름을 파일 길로 잇지 않음
 */
export interface MagicRoutes {
  /** 처리했으면 true */
  handle(req: IncomingMessage, res: ServerResponse, url: string): boolean;
}

export interface MagicRoutesOptions {
  conductor: Conductor;
  book: Book;
  assetsDir: string;
  /** 사람이 넣어 준 재주의 수 */
  hands: () => number;
  /** 책 폴더를 탐색기로 엶 */
  openFolder?: () => Promise<unknown>;
}

/* 액자는 이 머리말로 다른 출처가 되고 (sandbox) 바깥으로 나가는 길이 다 막힘 */
const FRAME_RULES = "default-src 'none'; script-src 'unsafe-inline'; worker-src blob:; style-src 'unsafe-inline'; sandbox allow-scripts";

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const data = Buffer.from(JSON.stringify(body), 'utf8');
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': data.length });
  res.end(data);
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > 800_000) {
        reject(new Error('너무 크다'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const got: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        resolve(typeof got === 'object' && got !== null ? (got as Record<string, unknown>) : {});
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
    req.on('error', reject);
  });
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const picture = (v: unknown): Buffer | null => {
  if (typeof v !== 'string' || v === '' || v.length > 600_000) return null;
  const data = Buffer.from(v, 'base64');
  return data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP' ? data : null;
};

const view = (p: Page) => ({
  id: p.id, name: p.name, wish: p.wish, chant: p.chant, at: p.at, from: p.from, took: p.took,
  casts: p.casts, castAt: p.castAt, picture: p.hasPicture, lines: p.code.split('\n').length,
});

export function magicRoutes(options: MagicRoutesOptions): MagicRoutes {
  const { conductor, book } = options;
  const post: Record<string, (body: Record<string, unknown>) => unknown> = {
    '/magic/wish': (b) => conductor.wish(text(b.text, 400), { aloud: true }),
    '/magic/cast': (b) => ({ ok: conductor.cast(text(b.id, 200)) !== null || book.get(text(b.id, 200)) !== null }),
    '/magic/change': (b) => conductor.change(text(b.id, 200), text(b.how, 400)),
    '/magic/stop': (b) => ({ ok: conductor.stop(text(b.id, 200) || undefined) }),
    '/magic/forget': (b) => {
      const gone = book.forget(text(b.id, 200));
      if (gone !== null) conductor.stop(gone.id);
      return { ok: gone !== null };
    },
    // 끊겼다 다시 붙은 화면이 지금 떠 있는 것을 알림
    '/magic/here': (b) => ({
      ok: true,
      job: conductor.here((Array.isArray(b.live) ? b.live.slice(0, 8) : []).map((s: { id?: unknown; cast?: unknown } | null) => ({ id: text(s?.id, 200), cast: Number(s?.cast) || 0 }))),
    }),
    '/magic/tried': (b) => ({
      ok: conductor.tried(text(b.job, 80), Number(b.round) || 0, {
        ok: b.ok === true, where: text(b.where, 40), message: text(b.message, 400), stack: text(b.stack, 800), picture: picture(b.picture),
      }),
    }),
    '/magic/ended': (b) => {
      const trouble = b.why === 'broke' ? { where: text(b.where, 40), message: text(b.message, 400), stack: text(b.stack, 800) } : null;
      conductor.ended(text(b.id, 200), text(b.why, 20), trouble, Number.isInteger(b.cast) ? Number(b.cast) : undefined);
      return { ok: true };
    },
    '/magic/folder': async () => {
      await options.openFolder?.();
      return { ok: options.openFolder !== undefined };
    },
  };

  return {
    handle(req, res, url) {
      const path = url.split('?')[0] ?? '';
      const id = () => new URL(url, 'http://x').searchParams.get('id') ?? '';
      if (req.method === 'POST') {
        const act = post[path];
        if (act === undefined) return false;
        readBody(req).then(act).then((done) => sendJson(res, 200, done)).catch((e: unknown) => sendJson(res, 400, { ok: false, why: e instanceof Error ? e.message : String(e) }));
        return true;
      }
      if (path === '/magic/frame') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': FRAME_RULES, 'cache-control': 'no-store' });
        res.end(readFileSync(join(options.assetsDir, 'magic-frame.html')));
        return true;
      }
      if (path === '/magic/book.json') {
        sendJson(res, 200, { made: book.made, hands: options.hands(), pages: book.list().map(view) });
        return true;
      }
      if (path === '/magic/code') {
        const page = book.get(id());
        if (page === null) res.writeHead(404).end();
        else {
          res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
          res.end(page.code);
        }
        return true;
      }
      if (path === '/magic/picture') {
        const data = book.picture(id());
        if (data === null) res.writeHead(404).end();
        else {
          res.writeHead(200, { 'content-type': 'image/webp', 'content-length': data.length, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
          res.end(data);
        }
        return true;
      }
      return false;
    },
  };
}
