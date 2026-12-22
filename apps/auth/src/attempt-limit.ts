// 맞혀 보기 (복구 코드, 연결 코드, 패스키) 를 막는 실패 횟수 상한. 주소별과 전체 둘 다, 메모리에만
import type { IncomingMessage } from 'node:http';

export interface LimitRule {
  windowMs: number;
  perClient: number;
  global: number;
}

/**
 * 바깥 요청은 cloudflared 가 루프백으로 넘기므로 상대 주소는 CF-Connecting-IP 에 있음.
 * 서버가 루프백에만 열려 있어 이 머리는 터널이 넣은 것
 */
export function clientKey(req: IncomingMessage): string {
  const forwarded = req.headers['cf-connecting-ip'];
  return (typeof forwarded === 'string' && forwarded.trim()) || req.socket.remoteAddress || 'unknown';
}

export class FailureLimit {
  private failures: { at: number; client: string }[] = [];
  private readonly rule: LimitRule;
  private readonly now: () => number;

  constructor(rule: LimitRule, now: () => number) {
    this.rule = rule;
    this.now = now;
  }

  private recent(): { at: number; client: string }[] {
    const since = this.now() - this.rule.windowMs;
    // 막힌 뒤에는 더 안 쌓이므로 길이는 global 을 안 넘음
    this.failures = this.failures.filter((entry) => entry.at > since);
    return this.failures;
  }

  blocked(client: string): boolean {
    const recent = this.recent();
    if (recent.length >= this.rule.global) return true;
    return recent.filter((entry) => entry.client === client).length >= this.rule.perClient;
  }

  /** 실패 하나를 적음. 이번 것으로 전체 상한에 닿았으면 true */
  fail(client: string): boolean {
    this.failures.push({ at: this.now(), client });
    return this.recent().length === this.rule.global;
  }
}
