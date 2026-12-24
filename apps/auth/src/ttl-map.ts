// 메모리에만 두는 몇 분짜리 값 (연결 코드, 로그인 표, 이미 쓴 도전값).
// 다시 켜면 사라지는 것이 맞음. 전체 상한과, 한 사람이 남의 것을 밀어내지 못하게 하는 임자별 상한
export interface OwnerCap<V> {
  of: (value: V) => string;
  max: number;
}

export class TtlMap<V> {
  private readonly entries = new Map<string, { value: V; expiresAt: number }>();
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly max: number;
  private readonly owner: OwnerCap<V> | undefined;

  constructor(ttlMs: number, now: () => number = Date.now, owner?: OwnerCap<V>, max = 10_000) {
    this.ttlMs = ttlMs;
    this.now = now;
    this.max = max;
    this.owner = owner;
  }

  /** 만료 시각 (ms) 을 돌려줌 */
  set(key: string, value: V): number {
    this.entries.delete(key);
    if (this.owner) this.trimOwner(this.owner, this.owner.of(value));
    // 수명이 같아 넣은 순서 = 만료 순서. 앞에서부터 지난 것과 넘친 것을 버림
    for (const [old, entry] of this.entries) {
      if (entry.expiresAt > this.now() && this.entries.size < this.max) break;
      this.entries.delete(old);
    }
    const expiresAt = this.now() + this.ttlMs;
    this.entries.set(key, { value, expiresAt });
    return expiresAt;
  }

  /** 새 것이 들어갈 한 자리를 남기고 그 임자의 오래된 것부터 버림 */
  private trimOwner(cap: OwnerCap<V>, owner: string): void {
    const mine = [...this.entries].filter(([, entry]) => cap.of(entry.value) === owner);
    for (const [key] of mine.slice(0, Math.max(0, mine.length - cap.max + 1))) this.entries.delete(key);
  }

  has(key: string): boolean {
    return (this.entries.get(key)?.expiresAt ?? 0) > this.now();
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
