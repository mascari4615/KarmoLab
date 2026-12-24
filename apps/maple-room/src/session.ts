/**
 * KarmoGG 로그인 세션. 계정 정본은 계정 서버 (apps/auth), 여기는 확인한 결과와 그 로그인의 accountId, sessionId 를 보관.
 * - 쿠키 = 무작위 값. 저장은 그 해시와 변경 목록을 읽은 자리 (epoch, cursor) 를 한 파일에 (데이터 폴더 maple-room-sessions.json)
 * - 변경 목록을 10초마다 읽어 session.revoked, account.deleted, account.merged 의 세션을 끊음. 같은 칸을 다시 처리해도 같은 결과
 * - 409 reset_required (장부를 백업에서 되살림) = 세션 전부 버리고 snapshot 부터
 * - 닫힌 쪽: 열쇠가 없거나 목록을 1분 넘게 못 읽으면 로그인도 로그인 상태도 없음. 다시 읽히면 안 끊긴 세션은 돌아옴
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { AuthClient, DEFAULT_AUTH_URL, type Change, type Position, type VerifiedTicket } from './auth-client.ts';
import { JsonFile } from './json-file.ts';

export const SESSIONS_FILE = 'maple-room-sessions.json';
export const SESSION_COOKIE = '__Host-kgg_session';
export const SESSION_TTL_MS = 7 * 86400e3;
export const SYNC_EVERY_MS = 10_000;
export const STALE_AFTER_MS = 60_000;
export const KEY_MIN_LENGTH = 32;
/** 계정 하나가 동시에 갖는 세션 상한. 넘으면 오래된 것부터 */
const PER_ACCOUNT = 20;

export interface SessionAccount {
  accountId: string;
  handle: string;
  displayName: string;
  admin: boolean;
}

export interface SessionsOptions {
  /** 계정 서버 내부 API 주소 */
  authUrl?: string;
  /** AUTH_KEY_KARMOGG. 없거나 32자 미만이면 로그인 닫힘 */
  key?: string;
  /** 저장 파일. 없으면 메모리만 (시험) */
  file?: string | null;
  now?: () => number;
}

type Entry = VerifiedTicket & { exp: number };

const cookieLine = (value: string, maxAgeSec: number) => `${SESSION_COOKIE}=${value}; Max-Age=${maxAgeSec}; Path=/; HttpOnly; Secure; SameSite=Lax`;

function cookieHash(req: IncomingMessage): string {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === SESSION_COOKIE) return hashOf(part.slice(eq + 1).trim());
  }
  return '';
}

const hashOf = (token: string): string => crypto.createHash('sha256').update(token).digest('base64url');

/** 변경 한 칸 적용. 끊긴 세션이면 null, 아니면 (갱신된) 세션 */
function applied(entry: Entry, change: Change): Entry | null {
  switch (change.type) {
    case 'session.revoked':
      return change.sessionIds.includes(entry.sessionId) ? null : entry;
    case 'account.deleted':
      return change.accountId === entry.accountId ? null : entry;
    case 'account.merged':
      return change.mergedId === entry.accountId ? null : entry;
    case 'account.updated': {
      if (change.accountId !== entry.accountId || !change.account) return entry;
      const { handle, displayName, admin } = change.account;
      return { ...entry, handle, displayName, admin: admin === true };
    }
    default:
      return entry;
  }
}

export class Sessions {
  private readonly client: AuthClient | null;
  private readonly now: () => number;
  private readonly entries = new Map<string, Entry>();
  private readonly file: JsonFile;
  private position: Position | null = null;
  private syncedAt = -Infinity;
  private queue: Promise<boolean> = Promise.resolve(false);
  private timer: NodeJS.Timeout | null = null;
  private failing = false;
  /** 표 확인 중에 읽힌 변경. 확인과 세션 저장 사이의 끊김을 놓치지 않음. 'reset' = 그사이 전부 버림 */
  private readonly pending = new Set<Array<Change | 'reset'>>();

  constructor({ authUrl = DEFAULT_AUTH_URL, key, file = null, now = Date.now }: SessionsOptions = {}) {
    this.client = key && key.length >= KEY_MIN_LENGTH ? new AuthClient(authUrl, key) : null;
    this.now = now;
    this.file = new JsonFile(file, () => ({ ...this.position, sessions: Object.fromEntries(this.entries) }));
    if (file) this.load(file);
  }

  private load(file: string): void {
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Position> & { sessions?: Record<string, Entry> };
      // 읽은 자리가 없는 저장본의 세션은 끊김 여부를 알 수 없어 버림
      if (typeof saved.epoch !== 'string' || !Number.isInteger(saved.cursor)) return;
      this.position = { epoch: saved.epoch, cursor: saved.cursor! };
      for (const [hash, entry] of Object.entries(saved.sessions ?? {})) this.entries.set(hash, entry);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('[maple-room] 로그인 저장본 읽기 실패, 모두 로그아웃');
    }
  }

  /** 열쇠가 있고 변경 목록을 최근에 읽음 */
  get available(): boolean {
    return this.client !== null && this.now() - this.syncedAt < STALE_AFTER_MS;
  }

  start(): void {
    if (!this.client || this.timer) return;
    void this.sync();
    this.timer = setInterval(() => void this.sync(), SYNC_EVERY_MS);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** 변경 목록을 끝까지 읽어 적용. 부른 뒤에 시작하는 읽기라 그 전의 변경은 모두 반영. false = 못 읽음 */
  sync(): Promise<boolean> {
    this.queue = this.queue.then(() => this.readFeed());
    return this.queue;
  }

  private async readFeed(): Promise<boolean> {
    const client = this.client;
    if (!client) return false;
    try {
      let reset = false;
      for (;;) {
        if (!this.position) {
          const { position, accountIds } = await client.snapshot();
          this.onSnapshot?.(accountIds);
          this.position = position;
        }
        const page = await client.changes(this.position);
        if (page === 'reset_required') {
          // 먼저 버리고 저장: snapshot 이 실패해도 옛 세션은 안 남음
          this.dropAll();
          if (reset) return false;
          reset = true;
          continue;
        }
        const moved = page.cursor !== this.position.cursor;
        for (const change of page.changes) this.apply(change);
        this.position = { epoch: page.epoch, cursor: page.cursor };
        if (moved || reset) this.file.save();
        if (!page.more) break;
      }
      this.syncedAt = this.now();
      if (this.failing) console.log('[maple-room] 로그인: 계정 서버 다시 연결');
      this.failing = false;
      return true;
    } catch (error) {
      if (!this.failing) console.warn(`[maple-room] 로그인: 계정 서버 변경 목록 읽기 실패 (${(error as Error).message})`);
      this.failing = true;
      return false;
    }
  }

  /** 계정이 지워지거나 합쳐짐. 방에 연결된 계정도 따라 바꿈 (app.ts). 같은 칸이 다시 와도 같은 결과 */
  onAccount: ((from: string, to: string | null) => void) | null = null;

  /** 사본부터 다시 읽음. 그사이 지워진 계정은 변경 목록에 안 나오므로 여기서 맞춤 */
  onSnapshot: ((accountIds: string[]) => void) | null = null;

  private apply(change: Change): void {
    if (change.type === 'account.deleted') this.onAccount?.(change.accountId, null);
    else if (change.type === 'account.merged') this.onAccount?.(change.mergedId, change.keepId);
    for (const journal of this.pending) journal.push(change);
    for (const [hash, entry] of this.entries) {
      const next = applied(entry, change);
      if (next) this.entries.set(hash, next);
      else this.entries.delete(hash);
    }
  }

  private dropAll(): void {
    for (const journal of this.pending) journal.push('reset');
    this.entries.clear();
    this.position = null;
    this.file.save();
  }

  /** 일회용 표를 확인해 새 세션. 같은 브라우저의 옛 세션은 버림 */
  async login(ticket: string, req: IncomingMessage): Promise<{ cookie: string } | 'bad' | 'down'> {
    if (!this.client || (!this.available && !(await this.sync()))) return 'down';
    const journal: Array<Change | 'reset'> = [];
    this.pending.add(journal);
    try {
      const verified = await this.client.verifyTicket(ticket);
      if (verified === 'bad') return 'bad';
      let entry: Entry | null = { ...verified, exp: this.now() + SESSION_TTL_MS };
      for (const change of journal) entry = entry && change !== 'reset' ? applied(entry, change) : null;
      if (!entry) return 'bad';
      const token = crypto.randomBytes(32).toString('base64url');
      this.entries.delete(cookieHash(req));
      this.entries.set(hashOf(token), entry);
      this.prune(entry.accountId);
      this.file.save();
      return { cookie: cookieLine(token, SESSION_TTL_MS / 1000) };
    } catch (error) {
      console.warn(`[maple-room] 로그인 확인 실패 (${(error as Error).message})`);
      return 'down';
    } finally {
      this.pending.delete(journal);
    }
  }

  private prune(accountId: string): void {
    const own: string[] = [];
    for (const [hash, entry] of this.entries) {
      if (entry.exp <= this.now()) this.entries.delete(hash);
      else if (entry.accountId === accountId) own.push(hash);
    }
    // Map 은 넣은 순서 = 오래된 것이 앞
    for (const hash of own.slice(0, -PER_ACCOUNT)) this.entries.delete(hash);
  }

  /** 이 세션을 버리고 쿠키를 지우는 Set-Cookie. 계정 서버의 로그인은 그대로 */
  logout(req: IncomingMessage): string {
    if (this.entries.delete(cookieHash(req))) this.file.save();
    return cookieLine('', 0);
  }

  viewer(req: IncomingMessage): SessionAccount | null {
    if (!this.available) return null;
    const entry = this.entries.get(cookieHash(req));
    if (!entry || entry.exp <= this.now()) return null;
    const { accountId, handle, displayName, admin } = entry;
    return { accountId, handle, displayName, admin };
  }
}
