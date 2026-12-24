/**
 * 지금 사람이 있는 방 목록의 규칙 (Cloudflare 를 모름. 시험은 test/room.test.mjs)
 * 방은 첫 사람이 들어올 때 이름만 알리고, 사람 수는 목록을 볼 때 방에 직접 물음 (어긋난 수가 남지 않게)
 * 방 이름은 방#번호. 앞 방이 차면 다음 번호가 열림
 */
const FRESH_MS = 5000;
const MAX_ASK = 60;
const MAX_SHOWN = 30;

export class Lobby {
  constructor({ now = Date.now, count, names = [], forget = () => {} }) {
    this.now = now;
    this.count = count;
    this.forget = forget;
    this.names = new Set(names);
    this.at = -Infinity;
    this.last = null;
  }

  add(name) {
    this.names.add(name);
    this.at = -Infinity;
  }

  /** 여럿이 한꺼번에 물어도 방에는 5초에 한 번만 물음 */
  list() {
    if (this.now() - this.at < FRESH_MS) return this.last;
    this.at = this.now();
    this.last = this.ask();
    return this.last;
  }

  async ask() {
    const sum = new Map();
    await Promise.all([...this.names].slice(0, MAX_ASK).map(async (name) => {
      const n = await this.count(name).catch(() => 0);
      if (!n) {
        this.names.delete(name);
        this.forget(name);
        return;
      }
      const key = name.split('#')[0];
      sum.set(key, (sum.get(key) || 0) + n);
    }));
    return [...sum].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n).slice(0, MAX_SHOWN);
  }
}
