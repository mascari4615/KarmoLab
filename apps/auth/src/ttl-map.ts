// 메모리에만 두는 몇 분짜리 값 (연결 코드, 로그인 왕복 표, 패스키 도전값, 로그인 표).
// 다시 켜면 사라지는 것이 맞음. 로그인 없이도 만들 수 있어 개수 상한을 둠
export class TtlMap<V> {
  private readonly entries = new Map<string, { value: V; expiresAt: number }>();
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly max: number;

  constructor(ttlMs: number, now: () => number = Date.now, max = 10_000) {
    this.ttlMs = ttlMs;
    this.now = now;
    this.max = max;
  }

  /** 만료 시각 (ms) 을 돌려줌 */
  set(key: string, value: V): number {
    this.entries.delete(key);
    // 수명이 같아 넣은 순서 = 만료 순서. 앞에서부터 지난 것과 넘친 것을 버림
    for (const [old, entry] of this.entries) {
      if (entry.expiresAt > this.now() && this.entries.size < this.max) break;
      this.entries.delete(old);
    }
    const expiresAt = this.now() + this.ttlMs;
    this.entries.set(key, { value, expiresAt });
    return expiresAt;
  }

  clear(): void {
    this.entries.clear();
  }

  /** 한 번 쓰고 버림. 없거나 지났으면 null */
  take(key: string): V | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    this.entries.delete(key);
    return entry.expiresAt > this.now() ? entry.value : null;
  }
}
