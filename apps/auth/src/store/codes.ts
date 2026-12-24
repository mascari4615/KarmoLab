// 사람이 옮겨 적는 코드. 복구 코드 (장부에 해시만) 와 다른 기기 로그인 코드 (메모리에만)
import crypto from 'node:crypto';
import type { AuthDb } from '../db.ts';
import { TtlMap } from '../ttl-map.ts';

export const RECOVERY_CODE_COUNT = 8;
export const LINK_CODE_TTL_MS = 5 * 60 * 1000;
/** 한 계정이 동시에 들고 있는 연결 코드. 넘으면 자기 옛 코드부터 버림 */
const LINKS_PER_ACCOUNT = 5;

/** 헷갈리는 글자 (0/O, 1/I/l) 제외 */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** 복구 코드와 데스크톱 표: 31 글자 x 28 = 138 비트 */
export const LONG_CODE_LENGTH = 28;
/** 손으로 치는 연결 코드: 59 비트, 5분, 실패 상한 */
export const TYPED_CODE_LENGTH = 12;

function randomCode(length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return out;
}

/** 옮겨 적기 쉽게 네 자씩 */
const grouped = (code: string): string => code.match(/.{1,4}/g)!.join('-');

const normalize = (raw: unknown): string => String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** 맞힐 여지가 있는 길이 (옛 복구 코드, 손으로 치는 연결 코드). 긴 입력은 짧은 코드의 해시와 맞을 수 없음 */
export const isShortCode = (raw: unknown): boolean => normalize(raw).length < LONG_CODE_LENGTH;

/** 옛 장부와 같은 섞기. 이미 적어 둔 복구 코드가 그대로 통함. 대소문자와 붙임표 무시 */
export function hashCode(raw: string): string {
  const normalized = normalize(raw);
  return crypto.createHash('sha256').update(`karmolab-code:${normalized}`).digest('hex');
}

export class Codes {
  private readonly db: AuthDb;
  private readonly now: () => number;
  private readonly typedLinks: TtlMap<string>;
  private readonly desktopLinks: TtlMap<string>;

  constructor(db: AuthDb, now: () => number) {
    this.db = db;
    this.now = now;
    const perAccount = { of: (accountId: string) => accountId, max: LINKS_PER_ACCOUNT };
    this.typedLinks = new TtlMap(LINK_CODE_TTL_MS, now, perAccount);
    this.desktopLinks = new TtlMap(LINK_CODE_TTL_MS, now, perAccount);
  }

  /** 있던 코드는 버리고 새로. 원문은 이 반환값뿐 */
  issueRecovery(accountId: string): string[] {
    return this.db.tx(() => {
      this.db.sql.prepare('DELETE FROM recovery_codes WHERE account_id = ?').run(accountId);
      const insert = this.db.sql.prepare('INSERT INTO recovery_codes (hash, account_id) VALUES (?, ?)');
      return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
        const code = grouped(randomCode(LONG_CODE_LENGTH));
        insert.run(hashCode(code), accountId);
        return code;
      });
    });
  }

  recoveryLeft(accountId: string): number {
    const row = this.db.sql.prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE account_id = ? AND used_at IS NULL').get(accountId);
    return (row as { n: number }).n;
  }

  /** 한 장은 한 번만. 맞으면 그 계정 id */
  consumeRecovery(raw: unknown): string | null {
    const row = this.db.sql
      .prepare('UPDATE recovery_codes SET used_at = ? WHERE hash = ? AND used_at IS NULL RETURNING account_id')
      .get(new Date(this.now()).toISOString(), hashCode(String(raw ?? '')));
    return (row?.account_id as string | undefined) ?? null;
  }

  /** 사람이 옮겨 치는 코드 */
  issueLink(accountId: string): { code: string; expiresAt: string } {
    const code = grouped(randomCode(TYPED_CODE_LENGTH));
    const expiresAt = this.typedLinks.set(hashCode(code), accountId);
    return { code, expiresAt: new Date(expiresAt).toISOString() };
  }

  /** 데스크톱 앱으로 되돌려 보내는 표. 아무도 안 치므로 길게 */
  issueDesktopLink(accountId: string): string {
    const code = randomCode(LONG_CODE_LENGTH);
    this.desktopLinks.set(hashCode(code), accountId);
    return code;
  }

  consumeLink(raw: unknown): string | null {
    const hash = hashCode(String(raw ?? ''));
    return this.typedLinks.take(hash) ?? this.desktopLinks.take(hash);
  }

  /** 맞혀 보기가 몰렸을 때. 손으로 치는 코드만 버림 (긴 표는 맞힐 수 없음) */
  dropTypedLinks(): void {
    this.typedLinks.clear();
  }
}
