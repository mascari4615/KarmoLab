/**
 * 지금 사람이 있는 방 목록의 규칙 (Cloudflare 를 모름. 시험은 test/room.test.mjs)
 * 방은 첫 사람이 들어올 때 이름만 알리고, 사람 수는 목록을 볼 때 방에 직접 물음 (어긋난 수가 남지 않게)
 * 방 이름은 방#번호. 앞 방이 차면 다음 번호가 열림
 */
const FRESH_MS = 5000;
const MAX_ASK = 60;
const MAX_SHOWN = 30;

export class Lobby {
  /** `first` 는 언제나 맨 먼저 묻는 방(모두의 방). 방이 많아도 목록에서 안 빠지게 */
  constructor({ now = Date.now, count, names = [], forget = () => {}, first = [] }) {
    this.first = first;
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
    /* 물은 방은 줄 끝으로. 한 번에 다 못 물으면 다음번에 나머지를 물음 */
    const all = [...this.names];
    const lead = all.filter((name) => this.first.includes(name.split('#')[0]));
    const ask = [...new Set([...lead, ...all])].slice(0, MAX_ASK);
    for (const name of ask) {
      this.names.delete(name);
      this.names.add(name);
    }
    await Promise.all(ask.map(async (name) => {
      /* 못 센 것과 0 명은 다름. 한 번 못 셌다고 잊으면 사람 있는 방이 목록에서 사라짐 */
      const n = await this.count(name).catch(() => null);
      if (n === null) return;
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
