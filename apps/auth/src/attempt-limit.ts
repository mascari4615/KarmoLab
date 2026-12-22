// 맞혀 보기 (복구 코드, 연결 코드, 패스키) 를 막는 실패 횟수 상한. 메모리에만
// 주소별 상한은 전부에, 전체 상한은 짧은 코드 (옛 복구 코드, 손으로 치는 연결 코드) 에만.
// 긴 코드와 패스키는 맞힐 수 없으므로, 남이 실패를 쌓아 모두를 막는 일이 없게 함
import type { IncomingMessage } from 'node:http';

export interface LimitRule {
  windowMs: number;
  perClient: number;
  /** 짧은 코드의 전체 상한. 짧은 코드가 없는 갈래는 생략 */
  shortGlobal?: number;
}

/** 기억하는 주소 수 상한. 넘으면 오래 조용했던 것부터 잊음 */
const MAX_CLIENTS = 10_000;

/**
 * 바깥 요청은 cloudflared 가 루프백으로 넘기므로 상대 주소는 CF-Connecting-IP 에 있음.
 * 서버가 루프백에만 열려 있어 이 머리는 터널이 넣은 것
 */
export function clientKey(req: IncomingMessage): string {
  const forwarded = req.headers['cf-connecting-ip'];
  return (typeof forwarded === 'string' && forwarded.trim()) || req.socket.remoteAddress || 'unknown';
}

export class FailureLimit {
  private readonly clients = new Map<string, number[]>();
  private shared: number[] = [];
  private readonly rule: LimitRule;
  private readonly now: () => number;

  constructor(rule: LimitRule, now: () => number) {
    this.rule = rule;
    this.now = now;
  }

  private recent(times: number[]): number[] {
    const since = this.now() - this.rule.windowMs;
    return times.filter((at) => at > since);
  }

  /** `short` = 전체 상한까지 보는 시도 */
  blocked(client: string, short = false): boolean {
    if (short && this.rule.shortGlobal !== undefined) {
      this.shared = this.recent(this.shared);
      if (this.shared.length >= this.rule.shortGlobal) return true;
    }
    return this.recent(this.clients.get(client) ?? []).length >= this.rule.perClient;
  }

  /** 실패 하나를 적음. 이번 것으로 전체 상한에 닿았으면 true */
  fail(client: string, short = false): boolean {
    const times = [...this.recent(this.clients.get(client) ?? []), this.now()];
    this.clients.delete(client);
    this.clients.set(client, times);
    if (this.clients.size > MAX_CLIENTS) this.clients.delete(this.clients.keys().next().value!);
    if (!short || this.rule.shortGlobal === undefined) return false;
    this.shared = [...this.recent(this.shared), this.now()];
    return this.shared.length === this.rule.shortGlobal;
  }
}
