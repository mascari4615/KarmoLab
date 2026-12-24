/**
 * 한 방의 진행. 서버 (worker) 와 혼자 하기 (app.mjs) 가 같은 것을 돌림
 * 나가는 말: { t: 'state', ... } 장면이 바뀌거나 사람이 드나들 때, { t: 'p', id, b, at } 누가 무엇을 눌렀나, { t: 'c', now } 하는 동안 1초마다 시계
 */
import { GAMES, rng, fresh, flow, push } from './games.mjs';

export const MAX = 8;
export const ROUNDS = 10;
export const HEARTS = 3;
/** 캐릭터 이름. 순서는 3d/cast.mjs 와 같음 */
export const FOODS = ['딸기', '병아리', '개구리', '주먹밥', '여우', '상어', '문어빵', '고양이'];
const LATE = 1.2; // 인터넷이 느린 사람의 누름을 이만큼까지 기다려 줌
const GRACE = 0.7;
const TIME = { title: 2.7, known: 1.6, result: 3.8, podium: 9 };
/** 요령을 읽을 시간. 이 방에서 모두 해 본 게임이면 짧게 */
const read = (g) => Math.min(3.6, 1.1 + g.how.length * 0.075);

export class Party {
  constructor({ send, rand = Math.random, fill = 4, games = Object.keys(GAMES), rounds = ROUNDS, stay = false, look = Math.floor(rand() * 1000) }) {
    // stay 면 시상대에서 다음 판을 누를 때까지 기다림 (혼자 하기)
    Object.assign(this, { send, rand, fill, games, rounds, stay, look, p: [], nextId: 1, phase: 'lobby', clock: 0, end: 0, round: 0, game: '', seed: 0, st: new Map(), log: [], res: null });
  }

  add(name, bot = false) {
    if (this.p.length >= MAX) {
      const b = bot ? null : this.p.find((q) => q.bot);
      if (!b) return null;
      this.p.splice(this.p.indexOf(b), 1);
      this.st.delete(b.id);
    }
    const food = FOODS.findIndex((_, i) => !this.p.some((q) => q.food === i));
    const q = { id: this.nextId++, name: name || (bot ? '봇 ' : '') + FOODS[food], food, bot, hearts: this.phase === 'lobby' || this.round === 1 ? HEARTS : 0, pts: 0, wins: 0, last: 0, late: this.phase === 'play', seen: new Set() };
    if (bot) q.mind = { skill: 0.1 + this.rand() * 0.6, r: this.rand, next: 0 };
    this.p.push(q);
    if (this.data) this.st.set(q.id, fresh(GAMES[this.game], this.data));
    this.tell();
    return q;
  }

  remove(id) {
    const n = this.p.length;
    this.p = this.p.filter((q) => q.id !== id);
    this.st.delete(id);
    if (this.p.length < n) this.tell();
  }

  /** first 는 미리 그림을 받아 둔 첫 게임 */
  start(first) {
    if (!(this.phase === 'lobby' || (this.stay && this.phase === 'podium')) || !this.p.length) return false;
    if (this.phase === 'podium') this.look += 1;
    while (this.p.length < this.fill) this.add('', true);
    for (const q of this.p) Object.assign(q, { hearts: HEARTS, pts: 0, wins: 0, last: 0 });
    this.round = 0;
    this.bag = [];
    this.nextRound(first);
    return true;
  }

  nextRound(first) {
    this.round += 1;
    if (!this.bag.length) {
      this.bag = [...this.games];
      for (let i = this.bag.length - 1; i > 0; i -= 1) {
        const j = Math.floor(this.rand() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
      }
      if (first) this.bag.push(...this.bag.splice(this.bag.indexOf(first), 1));
      else if (this.bag[this.bag.length - 1] === this.game) this.bag.unshift(this.bag.pop()); // 같은 게임이 잇달아 나오지 않게
    }
    this.game = this.bag.pop();
    this.seed = Math.floor(this.rand() * 2 ** 31);
    this.res = null;
    this.log = []; // 이번 판의 누름 전부. 도중에 들어온 사람이 같은 그림을 보게
    this.data = problem(this.game, this.seed, this.round);
    this.st = new Map(this.p.map((q) => [q.id, fresh(GAMES[this.game], this.data)]));
    for (const q of this.p) {
      q.last = 0;
      q.late = false;
      if (q.bot) q.mind = { skill: q.mind.skill, r: this.rand, next: 1 + this.rand() };
    }
    this.go('title', TIME.title);
  }

  go(phase, sec) {
    this.phase = phase;
    this.from = this.clock;
    this.end = this.clock + sec;
    this.tell();
  }

  press(id, b, at) {
    const s = this.st.get(id);
    const q = this.p.find((o) => o.id === id);
    if (this.phase !== 'play' || !s || !q || ![0, 1, 2].includes(b) || !Number.isFinite(at)) return;
    const now = this.clock - this.from;
    const t = Math.round(Math.max(q.last, now - LATE, Math.min(at, now + 0.15)) * 1000) / 1000;
    if (t >= GAMES[this.game].dur) return;
    q.last = t;
    // 막힌 누름도 보냄. 보는 쪽도 같은 규칙으로 막음
    push(GAMES[this.game], s, b, t, this.data);
    this.log.push([id, b, t]);
    this.send({ t: 'p', id, b, at: t });
  }

  step(dt) {
    this.clock += dt;
    if (this.phase === 'lobby') return;
    if (this.phase === 'play') {
      const g = GAMES[this.game];
      const t = this.clock - this.from;
      if (Math.floor(t) > Math.floor(t - dt)) this.send({ t: 'c', now: Math.round(t * 1000) / 1000 });
      if (t < g.dur) {
        for (const q of this.p) {
          if (!q.bot) continue;
          const s = this.st.get(q.id);
          flow(g, s, t, this.data);
          if (t < s.stun) continue;
          const b = g.bot(s, t, this.data, q.mind);
          if (b >= 0) this.press(q.id, b, t);
        }
      }
      // 모두 끝냈으면 기다리지 않음
      if (g.done && this.p.every((q) => g.done(this.st.get(q.id), t))) this.end = Math.min(this.end, this.clock + 0.5);
    }
    if (this.clock < this.end) return;
    if (this.phase === 'title') this.go('how', this.p.every((q) => q.bot || q.seen.has(this.game)) ? TIME.known : read(GAMES[this.game]));
    else if (this.phase === 'how') {
      for (const q of this.p) q.seen.add(this.game);
      this.go('play', GAMES[this.game].dur + GRACE);
    } else if (this.phase === 'play') this.judge();
    else if (this.phase === 'result') this.isOver() ? this.go('podium', this.stay ? 1e6 : TIME.podium) : this.nextRound();
    else {
      this.p = this.p.filter((q) => !q.bot);
      for (const q of this.p) Object.assign(q, { hearts: HEARTS, pts: 0, wins: 0 });
      this.data = null;
      this.log = [];
      this.st.clear();
      this.look += 1; // 한 판 끝날 때마다 다른 스킨으로
      this.go('lobby', 0);
    }
  }

  alive() {
    return this.p.filter((q) => q.hearts > 0);
  }

  isOver() {
    return this.round >= this.rounds || this.alive().length <= 1;
  }

  judge() {
    const g = GAMES[this.game];
    const row = this.p.map((q) => {
      const s = this.st.get(q.id);
      flow(g, s, g.dur, this.data);
      return { q, score: s.score, at: s.at };
    });
    // 점수가 같으면 등수도 같음. 먼저 낸 사람을 앞에 적기만 함
    row.sort((a, b) => b.score - a.score || a.at - b.at);
    const best = row[0].score;
    const live = row.filter((x) => x.q.hearts > 0 && !x.q.late); // 하던 판에 들어온 사람은 다음 판부터
    const n = live.length < 2 ? 0 : Math.max(1, Math.floor(live.length / 2.5));
    const line = n && live[live.length - n].score;
    let out = n ? live.filter((x) => x.score <= line && x.score < live[0].score) : [];
    // 꼴찌 줄이 동점으로 길어지면 그 밑만
    const under = out.filter((x) => x.score < line);
    if (out.length > n && under.length) out = under;
    for (const x of out) x.q.hearts -= 1;
    for (const x of row) {
      x.q.pts += row.length - row.findIndex((y) => y.score === x.score);
      if (best > 0 && x.score === best) x.q.wins += 1;
    }
    const back = this.isOver() ? [] : row.filter((x) => x.score > 0 && x.score === best && x.q.hearts <= 0 && !out.includes(x));
    for (const x of back) x.q.hearts = 1;
    this.res = { row: row.map((x) => [x.q.id, x.score]), out: out.map((x) => x.q.id), back: back.map((x) => x.q.id) };
    this.go('result', TIME.result);
  }

  /** 지금 장면 전부. 막 들어온 사람도 이것만 받으면 됨 */
  view() {
    const { phase, round, game, seed, res, look } = this;
    return { t: 'state', phase, round, game, seed, res, look, now: Math.round((this.clock - this.from || 0) * 1000) / 1000, left: Math.max(0, Math.round((this.end - this.clock) * 1000) / 1000), p: this.p.map((q) => [q.id, q.name, q.food, q.bot ? 1 : 0, q.hearts, q.pts, q.wins]) };
  }

  tell() {
    this.send(this.view());
  }
}

export const problem = (game, seed, round) => GAMES[game].make(rng(seed), 1 + (round - 1) * 0.055);
/** 목숨이 많은 순, 같으면 1등을 많이 한 순 */
export const ranking = (p) => [...p].sort((a, b) => b.hearts - a.hearts || b.wins - a.wins || b.pts - a.pts || a.id - b.id);
