/* 마법 무대 (페이지 쪽). 지은 코드를 액자에 가둬 연습시키고, 걸고, 만지게 하고, 치운다.
 *
 * 액자 (magic-frame.html) 안의 코드는 남이 쓴 것으로 친다. 거기서 오는 말은 모양과 크기를 다 확인한 뒤에만 씀.
 * 화면이 어떻게 생겼는지 (창 목록, 몸 자리) 와 몸짓은 페이지가 함수로 건넨다. 그래서 바탕화면 창과 시험 페이지가 같은 파일을 씀
 */

const REHEARSE_MS = 9000; // 이 안에 연습이 안 끝나면 끝없이 도는 코드로 봄
const ASK_MS = 500; // 살아 있는지 묻는 간격
const SILENT_ASKS = 10; // 이만큼 물어도 대답이 없으면 멎은 것. 흐른 시간으로 재면 컴퓨터가 자다 깼을 때 멀쩡한 것까지 치움
const HIDE_ASKS = 3; // 이만큼이면 일단 안 보이게. 죽은 액자는 브라우저가 회색으로 칠해 화면을 다 덮음. 대답이 오면 도로 보임
const HOT_SHARE = 0.12; // 만질 자리를 다 합쳐 화면의 이만큼까지. 투명한 창이라 그 자리는 밑의 프로그램이 클릭을 못 받음
const WORLD_MS = 90; // 창과 몸의 자리를 알려 주는 간격
export const MAX_LIVE = 3; // 한꺼번에 걸 수 있는 수. 넘으면 가장 오래된 것부터 거둠

const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);
const words = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

/** 액자에서 온 그림이 정말 webp 이고 크기가 상식적인가 */
export function isPicture(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 32 || buffer.byteLength > 400_000) return false;
  const b = new Uint8Array(buffer, 0, 12);
  const text = String.fromCharCode(...b);
  return text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP';
}

/** 액자에서 온 만질 자리. 화면을 못 덮게 수와 크기와 넓이의 합을 자름 */
export function cleanHot(hot, screen = Infinity) {
  if (!Array.isArray(hot)) return [];
  const out = [];
  let room = screen * HOT_SHARE;
  for (const h of hot.slice(0, 48)) {
    if (!Array.isArray(h) || !h.slice(0, 3).every(Number.isFinite)) continue;
    const r = Math.min(120, Math.max(8, h[2]));
    room -= (r * 2) ** 2;
    if (room < 0) break;
    out.push([h[0], h[1], r]);
  }
  return out;
}

export class Stage {
  /**
   * @param o.layer 액자를 놓을 자리
   * @param o.newFrame () => iframe. 주소나 srcdoc 과 sandbox 가 이미 붙은 새 액자
   * @param o.runtime () => Promise<string>. spell-runtime.js 의 글
   * @param o.world () => 지금 화면 (크기, 바닥, 창, 몸, 커서)
   * @param o.look () => Promise. 시작하기 전에 창 목록을 지금 것으로. 한가할 때는 낡아 있음
   * @param o.on { say, act, tempo, end, change } 모두 없어도 됨
   */
  constructor({ layer, newFrame, runtime, world, look = async () => {}, on = {} }) {
    Object.assign(this, { layer, newFrame, runtime, world, look, on });
    this.live = [];
    this.held = null;
    this.clock = null;
    addEventListener('message', (e) => this.hear(e));
    this.frames = new Map(); // 액자 창 -> 그 액자의 말을 받을 함수
  }

  hear({ source, data }) {
    const listener = this.frames.get(source);
    if (listener === undefined || data === null || typeof data !== 'object') return;
    listener(data);
  }

  /** 액자를 열고 코드를 넣음. 준비되면 말을 걸 수 있는 손잡이를 돌려줌 */
  async open(code, listener) {
    const runtime = await this.runtime();
    const el = this.newFrame();
    el.className = 'spell-frame';
    el.setAttribute('aria-hidden', 'true');
    el.tabIndex = -1;
    const ready = new Promise((resolve) => {
      this.layer.append(el);
      this.frames.set(el.contentWindow, (data) => {
        if (data.kind === 'ready') resolve();
        else listener(data);
      });
    });
    const source = el.contentWindow;
    const frame = {
      el,
      post: (message) => source.postMessage(message, '*'),
      close: () => {
        this.frames.delete(source);
        el.remove();
      },
    };
    await ready;
    frame.post({ kind: 'open', runtime, code });
    return frame;
  }

  /** 안 보이는 데서 끝까지 돌려 봄. { ok, seconds, picture } 또는 { ok: false, where, message, stack } */
  async rehearse(code) {
    let settle;
    const result = new Promise((resolve) => { settle = resolve; });
    await this.look();
    const frame = await this.open(code, (data) => {
      if (data.kind === 'rehearsed') settle({ ok: true, first: finite(data.first), avg: finite(data.avg), seconds: Math.min(180, Math.max(0, finite(data.seconds))), picture: isPicture(data.picture) ? data.picture : null });
      if (data.kind === 'broke') settle({ ok: false, where: words(data.where, 20), message: words(data.message, 300), stack: words(data.stack, 700) });
    });
    frame.el.classList.add('rehearsing'); // 볼 것이 없음. 돌다 죽으면 회색으로 칠해지기만 함
    const timer = setTimeout(() => settle({ ok: false, where: 'stuck', message: '연습이 끝나지 않는다. 끝없이 도는 반복문이 있다', stack: '' }), REHEARSE_MS);
    frame.post({ kind: 'rehearse', world: this.world() });
    const got = await result;
    clearTimeout(timer);
    frame.close();
    return got;
  }

  /** 진짜로 검. page 는 { id, name, code }. 같은 장이 걸려 있으면 그것은 거둠 (고친 판과 고치기 전 판이 같이 떠 있지 않게) */
  async cast(page) {
    this.stop(page.id);
    while (this.live.length >= MAX_LIVE) this.end(this.live[0], 'crowded');
    const spell = { page, hot: [], unanswered: 0, frame: null, leaving: false, said: 0, acted: 0, tempo: null };
    this.live.push(spell);
    this.on.change?.();
    const [frame] = await Promise.all([this.open(page.code, (data) => this.fromSpell(spell, data)), this.look()]);
    // 여는 사이에 그만두라고 했으면 바로 치움
    if (!this.live.includes(spell)) {
      frame.close();
      return null;
    }
    spell.frame = frame;
    frame.post({ kind: 'cast', world: this.world(), dpr: Math.min(devicePixelRatio || 1, 1.5) });
    this.wake();
    return spell;
  }

  fromSpell(spell, data) {
    // 아무 말이나 살아 있는 증거로 치면 말만 쏟아 내며 멎은 것을 못 알아챔
    if (data.kind === 'pong' || data.kind === 'alive') {
      spell.unanswered = 0;
      if (spell.frame !== null) spell.frame.el.style.visibility = '';
    }
    if (data.kind === 'alive') spell.hot = spell.leaving ? [] : cleanHot(data.hot, innerWidth * innerHeight);
    else if (data.kind === 'say' && spell.said < 3) {
      spell.said += 1;
      this.on.say?.(words(data.text, 80), spell.page);
    } else if (data.kind === 'act' && spell.acted < 12) {
      spell.acted += 1;
      this.on.act?.(words(data.name, 12), spell.page);
    } else if (data.kind === 'tempo') {
      spell.tempo = Math.min(2.5, Math.max(0.25, finite(data.k, 1)));
      this.retime();
    }
    else if (data.kind === 'done') this.end(spell, 'done');
    else if (data.kind === 'broke') this.end(spell, 'broke', { where: words(data.where, 20), message: words(data.message, 300), stack: words(data.stack, 700) });
  }

  end(spell, why, error = null) {
    const at = this.live.indexOf(spell);
    if (at < 0) return;
    this.live.splice(at, 1);
    // 거두는 중에 멎은 것은 거둔 것. 고쳐서 다시 걸 일이 아님
    if (spell.leaving) [why, error] = ['stopped', null];
    if (this.held?.spell === spell) this.held = null;
    spell.frame?.close();
    if (spell.tempo !== null) this.retime();
    this.on.end?.(spell.page, why, error);
    this.on.change?.();
  }

  /** 몸의 빠르기. 나중에 건 것의 뜻대로, 바꾼 것이 다 끝나면 제 빠르기로 */
  retime() {
    this.on.tempo?.(this.live.findLast((s) => s.tempo !== null)?.tempo ?? 1);
  }

  /** 스르르 거둠. id 가 없으면 전부. 1.5초 뒤에도 남아 있으면 액자째 뗌 */
  stop(id) {
    const leaving = this.live.filter((s) => id === undefined || s.page.id === id);
    for (const spell of leaving) {
      if (spell.leaving) continue;
      spell.leaving = true;
      spell.hot = [];
      spell.frame?.post({ kind: 'stop' });
      setTimeout(() => this.end(spell, 'stopped'), 1500);
    }
    return leaving.length;
  }

  /** 걸린 것이 있는 동안만 도는 시계. 화면을 알려 주고, 멎은 것을 치움 */
  wake() {
    if (this.clock !== null) return;
    let askedAt = 0;
    this.clock = setInterval(() => {
      if (this.live.length === 0) {
        clearInterval(this.clock);
        this.clock = null;
        return;
      }
      const world = this.world();
      const now = performance.now();
      const ask = now - askedAt > ASK_MS;
      if (ask) askedAt = now;
      for (const spell of [...this.live]) {
        if (spell.frame === null) continue;
        spell.frame.post({ kind: 'world', world });
        if (!ask) continue;
        if (spell.unanswered >= SILENT_ASKS) this.end(spell, 'broke', { where: 'stuck', message: '도는 중에 멎었다. 끝없이 도는 반복문이 있다', stack: '' });
        else {
          spell.unanswered += 1;
          if (spell.unanswered > HIDE_ASKS) spell.frame.el.style.visibility = 'hidden';
          spell.frame.post({ kind: 'ping' });
        }
      }
    }, WORLD_MS);
  }

  /** 누를 자리 [x, y, w, h]. 창 프로그램이 여기만 클릭을 받게 함 */
  areas() {
    if (this.held !== null) return [];
    return this.live.flatMap((s) => s.hot.map(([x, y, r]) => [x - r, y - r, r * 2, r * 2]));
  }

  /** 그 자리에 만질 것이 있는 마법. 나중에 건 것이 위 */
  at(x, y) {
    for (let i = this.live.length - 1; i >= 0; i -= 1) {
      if (this.live[i].hot.some(([hx, hy, r]) => Math.hypot(hx - x, hy - y) <= r * 1.15)) return this.live[i];
    }
    return null;
  }

  /** 눌렀다. 잡았으면 true. 그 뒤로 drag 와 release 를 불러 줘야 함 */
  press(x, y) {
    const spell = this.at(x, y);
    if (spell === null) return false;
    this.held = { spell, from: [x, y], moved: false, trail: [[performance.now(), x, y]] };
    spell.frame?.post({ kind: 'grab', x, y });
    return true;
  }

  drag(x, y) {
    const h = this.held;
    if (h === null) return;
    if (!h.moved && Math.hypot(x - h.from[0], y - h.from[1]) < 5) return;
    h.moved = true;
    const now = performance.now();
    h.trail.push([now, x, y]);
    while (h.trail.length > 2 && now - h.trail[0][0] > 110) h.trail.shift();
    h.spell.frame?.post({ kind: 'drag', x, y });
  }

  release(x, y) {
    const h = this.held;
    if (h === null) return;
    this.held = null;
    const [t0, x0, y0] = h.trail[0];
    const [t1, x1, y1] = h.trail.at(-1);
    const still = performance.now() - t1 > 90;
    const span = Math.max(0.03, (t1 - t0) / 1000);
    h.spell.frame?.post({ kind: 'drop', x, y, vx: still ? 0 : (x1 - x0) / span, vy: still ? 0 : (y1 - y0) / span });
  }
}
