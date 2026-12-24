/* 마법의 화면 쪽 순서. 서버 신호 (src/magic/conductor.ts 의 MagicSignal) 를 마법진, 몸짓, 무대로 옮긴다.
 *
 * 몸, 창 목록, 말풍선, 아이콘은 face.html 의 것이라 함수 (env) 로 건네받는다.
 *
 * 아이콘 모드에서는 몸이 숨어 있다. 새로 짓는 동안과 몸이 나오는 마법이 걸려 있는 동안만 몸이 나왔다가 도로 들어간다.
 * 고른 모드는 안 바뀐다. 책에 있는 것을 거는 데는 안 나온다
 */
import { Circle } from './magic-circle.js';
import { Stage } from './magic.js';

const WAND_MS = 340; // 책에서 바로 걸 때 마법진이 폈다가 모이기까지
const LINGER_MS = 10_000; // 다 걸고 나서 몸이 머무는 시간. 뒷말을 하고 읽을 만큼
const BODY_MS = 45_000; // 몸을 움직이는 마법이면 이만큼. 끝나지 않는 마법에 영영 붙들리지 않게
/** 이 마법이 욘의 몸을 움직이나. 그러면 아이콘으로 있어서는 안 보임. 말만 하는 것은 아이콘 옆 말풍선으로 충분함 */
const usesBody = (code) => /\b(?:act|tempo)\s*\(/.test(code);
// 쌓인 것은 커서로 쓸려서 이름에 mouse 가 없어도 커서를 봄
const usesCursor = (code) => /\bmouse\b|\bpile\s*\(/.test(code);

const base64 = (buffer) => {
  let out = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};

export class Magic {
  /**
   * @param env.layer 마법이 놓일 자리 (몸 뒤, 메뉴 아래)
   * @param env.newFrame () => iframe
   * @param env.runtime () => Promise<string>
   * @param env.world () => 지금 화면
   * @param env.look () => Promise. 창 목록을 지금 것으로. 한가할 때는 낡아 있음
   * @param env.circleAt () => { host, x, y, r, hand: { x, y } } 마법진을 펼 자리. 아이콘 모드면 아이콘 둘레
   * @param env.pose ('casting' | 'slip' | 'cast' | null) 몸짓. 'casting' 은 풀 때까지, 나머지는 한 번
   * @param env.doing (글 | '') 발밑 표시
   * @param env.isIcon () => 아이콘 모드인가
   * @param env.step (나옴) 아이콘에서 잠깐 나오고 들어감. 못 하면 false
   * @param env.free (x, y, target) => 그 자리가 메뉴나 몸이 아닌가
   * @param env.hold (잡음) 끄는 동안 창 전체가 마우스를 받게
   * @param env.cursor (봄) 창 밖 커서 자리를 받을지
   * @param env.post (길, 몸통) 서버로
   * @param env.on { say, act, tempo, failed, book, live }
   */
  constructor(env) {
    this.env = env;
    this.circle = new Circle();
    this.job = null; // 짓는 중인 일
    this.what = '';
    this.failure = ''; // 마지막에 안 된 까닭. 탭이 빨갛게 보임
    this.isOut = false; // 아이콘에서 잠깐 나와 있음
    this.home = null;
    this.watching = false;
    this.isHolding = false;
    this.stage = new Stage({
      layer: env.layer,
      newFrame: env.newFrame,
      runtime: env.runtime,
      world: env.world,
      look: env.look,
      on: {
        say: (text) => env.on.say?.(text),
        act: (name) => env.on.act?.(name),
        tempo: (k) => env.on.tempo?.(k),
        end: (page, why, error) => {
          void env.post('/magic/ended', { id: page.id, cast: page.cast, why, ...(error ?? {}) });
          if (!this.stage.live.some((s) => usesBody(s.page.code))) this.goHomeIn(2500);
        },
        change: () => this.changed(),
      },
    });
    this.listen();
  }

  get live() {
    return this.stage.live.filter((s) => !s.leaving).map((s) => s.page);
  }

  /** 짓는 중이거나 걸려 있음 */
  get busy() {
    return this.job !== null || this.stage.live.length > 0;
  }

  areas() {
    return this.stage.areas();
  }

  changed() {
    const watching = this.stage.live.some((s) => usesCursor(s.page.code));
    if (watching !== this.watching) {
      this.watching = watching;
      this.env.cursor(watching);
    }
    if (this.stage.held === null && this.isHolding) this.grip(false); // 쥐고 있던 것이 사라짐
    if (this.stage.live.length === 0) document.documentElement.classList.remove('on-spell');
    this.env.on.live?.();
  }

  grip(on) {
    this.isHolding = on;
    this.env.hold(on);
  }

  /** 서버가 보낸 신호 하나 */
  signal(data) {
    const mine = this.job !== null && data.job === this.job;
    switch (data.at) {
      case 'begin': return this.begin(data);
      case 'head': return mine ? this.circle.name(data.name) : undefined;
      case 'ink': return mine ? this.written(data.text) : undefined;
      case 'try': return void this.tryOut(data);
      case 'slip': return mine ? this.slipped() : undefined;
      case 'cast': return this.cast(data);
      case 'fail': return this.fail(data);
      case 'stop': return this.stopped(data.id ?? undefined);
      case 'book': return this.env.on.book?.();
      default: return undefined;
    }
  }

  begin({ job, wish }) {
    this.job = job;
    this.failure = '';
    this.goOut();
    this.env.pose('casting');
    this.working('짓는 중');
    this.unfold(wish);
    this.env.on.live?.();
  }

  unfold(words) {
    const at = this.env.circleAt();
    if (at === null) return;
    this.hand = at.hand;
    this.circle.open({ host: at.host, x: at.x, y: at.y, r: at.r, wish: words });
  }

  async tryOut({ job, round, code, quiet }) {
    if (!quiet) this.circle.hurry();
    let got;
    try {
      got = await this.stage.rehearse(code);
    } catch (e) {
      got = { ok: false, where: '무대', message: `연습할 자리를 못 열었다: ${e?.message ?? e}`, stack: '' };
    }
    const { picture, ...rest } = got;
    void this.env.post('/magic/tried', { job, round, ...rest, picture: picture ? base64(picture) : undefined });
  }

  /** 발밑에 띄울 글. 줄 수는 적는 대로 뒤에 붙음 */
  working(what) {
    this.what = what;
    this.env.doing(what);
  }

  written(text) {
    const before = this.circle.lines;
    this.circle.ink(text);
    if (this.circle.lines !== before) this.env.doing(`${this.what}, ${this.circle.lines}줄`);
  }

  slipped() {
    this.circle.crack();
    this.env.pose('slip');
    this.working('고치는 중');
  }

  cast({ job, page }) {
    const made = job !== null && job === this.job;
    if (made) this.job = null;
    const body = usesBody(page.code);
    if (body || made) this.goOut();
    // 짓는 중에 책의 것을 걸면 짓는 마법진과 자세는 그대로 둠
    if (this.job === null) {
      if (made) this.circle.cast(this.hand); // 이미 펴 둔 것을 모음
      else {
        this.unfold(page.name);
        const mine = this.circle.el;
        setTimeout(() => { if (this.circle.el === mine) this.circle.cast(this.hand); }, WAND_MS);
      }
      this.env.pose('cast');
      this.env.doing('');
    }
    this.stage.cast(page).catch((e) => {
      this.fail({ job: null, why: `마법을 걸 자리를 못 열었다: ${e?.message ?? e}` });
      void this.env.post('/magic/ended', { id: page.id, cast: page.cast, why: 'stopped' });
    });
    this.goHomeIn(body ? BODY_MS : LINGER_MS);
    this.env.on.live?.();
  }

  /** 다 거두라고 했으면 짓던 것도 놓음 */
  stopped(id) {
    this.stage.stop(id);
    if (id === undefined && this.job !== null) this.fail({ job: null, why: '' });
  }

  fail({ job, why }) {
    if (job !== null && job !== this.job) return;
    this.job = null;
    this.circle.close();
    this.env.pose(null);
    this.env.doing('');
    this.failure = why;
    if (why !== '') this.env.on.failed?.(why);
    this.goHomeIn(why === '' ? 1500 : 6000);
    this.env.on.live?.();
  }

  /** 끊겼던 서버에 다시 붙음. 서버가 새로 켜진 것이면 짓던 일은 사라졌음. 안 놓으면 마법진이 영영 돎 */
  async back() {
    const mine = this.job;
    const got = await this.env.post('/magic/here', { live: this.live.map(({ id, cast }) => ({ id, cast })) });
    if (mine !== null && this.job === mine && got?.ok === true && got.job !== mine) this.fail({ job: null, why: '짓는 도중에 서버가 다시 켜졌다' });
  }

  /* ── 아이콘에서 잠깐 나오기 ─────────────────────────── */
  goOut() {
    clearTimeout(this.home);
    this.home = null;
    if (this.env.isIcon() && this.env.step(true) !== false) this.isOut = true;
  }

  goHomeIn(ms) {
    if (!this.isOut) return;
    clearTimeout(this.home);
    this.home = setTimeout(() => {
      this.home = null;
      if (!this.isOut) return;
      if (this.job !== null) return; // 다 지으면 다시 불림
      if (this.env.step(false) === false) this.goHomeIn(1500); // 말하는 중이거나 잡혀 있음
      else this.isOut = false;
    }, ms);
  }

  /** 사람이 모드를 바꿈. 이제 그 뜻대로 */
  modeChosen() {
    clearTimeout(this.home);
    this.home = null;
    this.isOut = false;
  }

  /* ── 만지기 ─────────────────────────────────────────── */
  listen() {
    const { stage, env } = this;
    const on = (type, act) => document.addEventListener(type, act, true);
    on('pointerdown', (e) => {
      if (e.button !== 0 || !env.free(e.clientX, e.clientY, e.target) || !stage.press(e.clientX, e.clientY)) return;
      e.preventDefault();
      e.stopPropagation();
      this.grip(true);
    });
    on('pointermove', (e) => {
      if (stage.held !== null) stage.drag(e.clientX, e.clientY);
      // 만질 수 있는 것 위에서는 커서로 알림
      else if (stage.live.length > 0) document.documentElement.classList.toggle('on-spell', stage.at(e.clientX, e.clientY) !== null && env.free(e.clientX, e.clientY, e.target));
    });
    const letGo = (e) => {
      if (stage.held === null) return;
      stage.release(e.clientX, e.clientY);
      this.grip(false);
    };
    on('pointerup', letGo);
    on('pointercancel', letGo);
    // 만질 수 있는 것을 오른쪽으로 누르면 그 마법을 거둠. 화면을 가릴 때 바로 치우는 길
    on('contextmenu', (e) => {
      if (!env.free(e.clientX, e.clientY, e.target)) return;
      const spell = stage.at(e.clientX, e.clientY);
      if (spell === null) return;
      e.preventDefault();
      e.stopPropagation();
      void env.post('/magic/stop', { id: spell.page.id });
    });
  }

  /** 놓기를 놓쳤을 때 */
  letGo() {
    const h = this.stage.held;
    if (h === null) return;
    this.stage.release(...h.trail.at(-1).slice(1));
    this.grip(false);
  }
}
