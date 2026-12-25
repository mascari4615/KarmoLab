// 로그인 전의 값 (디스코드 왕복, 패스키 도전값) 을 서버에 쌓지 않고 서명해 상대에게 맡김.
// 쌓아 두면 로그인 없이 쏟아부은 요청이 남의 것을 밀어냄.
// 열쇠는 켤 때마다 새로. 다시 켜면 진행 중이던 로그인만 처음부터
import crypto from 'node:crypto';
import { TtlMap } from './ttl-map.ts';

export class Sealed {
  private readonly key = crypto.randomBytes(32);
  /** 이미 쓴 것. 밀려나면 다시 쓸 수 있게 되므로 개수 상한 없음. 부르는 쪽이 상한이나 검증을 지난 것만 넣음 */
  private readonly used: TtlMap<true>;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(ttlMs: number, now: () => number) {
    this.ttlMs = ttlMs;
    this.now = now;
    this.used = new TtlMap(ttlMs, now, undefined, Infinity);
  }

  private mac(id: string, expiresAt: string, payload: string): string {
    return crypto.createHmac('sha256', this.key).update(JSON.stringify([id, expiresAt, payload])).digest('base64url');
  }

  /** `id` 에 묶인 값. 쿠키에 그대로 넣을 수 있는 글자만 */
  seal(id: string, value: string): string {
    const expiresAt = String(this.now() + this.ttlMs);
    const payload = Buffer.from(value).toString('base64url');
    return `${expiresAt}.${payload}.${this.mac(id, expiresAt, payload)}`;
  }

  /** 우리가 낸 것이고, 안 지났고, 안 썼으면 값 */
  open(id: string, sealed: string): string | null {
    const parts = sealed.split('.');
    if (parts.length !== 3) return null;
    const [expiresAt, payload, mac] = parts as [string, string, string];
    const want = Buffer.from(this.mac(id, expiresAt, payload));
    const got = Buffer.from(mac);
    if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
    if (Number(expiresAt) <= this.now() || this.used.has(id)) return null;
    return Buffer.from(payload, 'base64url').toString();
  }

  spend(id: string): void {
    this.used.set(id, true);
  }
}
