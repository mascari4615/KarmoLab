/**
 * 봇 자신의 로그인 (`kl_session` 쿠키). 계정 서버의 로그인 표 확인 뒤에만 생성
 * 출처 계정 서버 세션을 같이 기록, 그쪽이 끊기면 함께 끊김
 */
import crypto from 'crypto';
import path from 'path';
import { readStateFile, writeStateFile } from './karmolab-state-file';

const FILE = 'karmolab-bot-sessions-state.json';
/** 만료되면 화면이 표를 다시 받아 조용히 잇는다. 계정 서버 세션의 만료는 변경 목록에 안 실리므로 짧게 */
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REVOKED_KEEP = 1000;

interface BotSession {
  accountId: string;
  authSessionId: string;
  expiresAt: number;
}

interface SessionState {
  version: 1;
  sessions: Record<string, BotSession>;
  /** 최근에 끊긴 계정 서버 세션. 끊긴 직후에 도착한 표가 새 로그인을 못 만들게 */
  revoked: string[];
}

export class BotSessions {
  private state: SessionState;
  private readonly file: string;

  constructor(dataDir: string) {
    this.file = path.join(dataDir, FILE);
    let loaded: SessionState | null = null;
    try {
      loaded = readStateFile<SessionState>(this.file);
    } catch (error) {
      console.error('[karmolab-sessions] 로그인 장부를 못 읽어 모두 로그아웃:', error);
    }
    this.state = loaded ?? { version: 1, sessions: {}, revoked: [] };
    this.drop((session) => session.expiresAt <= Date.now());
  }

  private save(): void {
    writeStateFile(this.file, this.state);
  }

  private drop(match: (session: BotSession) => boolean): void {
    let removed = 0;
    for (const [token, session] of Object.entries(this.state.sessions)) {
      if (!match(session)) continue;
      delete this.state.sessions[token];
      removed += 1;
    }
    if (removed > 0) this.save();
  }

  create(accountId: string, authSessionId: string): { token: string; expiresAt: number } | null {
    if (this.state.revoked.includes(authSessionId)) return null;
    this.drop((session) => session.expiresAt <= Date.now());
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + SESSION_TTL_MS;
    this.state.sessions[token] = { accountId, authSessionId, expiresAt };
    this.save();
    return { token, expiresAt };
  }

  accountId(token: string | undefined | null): string | null {
    const session = token ? this.state.sessions[token] : undefined;
    return session && session.expiresAt > Date.now() ? session.accountId : null;
  }

  destroy(token: string | undefined | null): void {
    if (!token || !this.state.sessions[token]) return;
    delete this.state.sessions[token];
    this.save();
  }

  revoke(authSessionIds: string[]): void {
    const ids = new Set(authSessionIds);
    this.state.revoked = [...this.state.revoked.filter((id) => !ids.has(id)), ...ids].slice(-REVOKED_KEEP);
    this.drop((session) => ids.has(session.authSessionId));
    this.save();
  }

  destroyAccount(accountId: string): void {
    this.drop((session) => session.accountId === accountId);
  }

  destroyAll(): void {
    this.drop(() => true);
  }

  count(): number {
    return Object.keys(this.state.sessions).length;
  }
}
