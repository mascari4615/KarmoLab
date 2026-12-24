/* 마법진. 마법을 짓는 동안 몸 뒤에서 돈다.
 *
 * 꾸밈이 아니라 계기판이다. 바깥 고리는 위에 빈 소원 (이름이 정해지면 이름), 나머지는 적은 줄 수만큼 차는 눈금.
 * 안쪽 고리는 지금 적히고 있는 코드의 진짜 줄. 다 옮기면 너무 빨라 못 읽어서 한 줄을 다 쓰면 그때 막 끝난 줄로 건너뜀.
 * 글자가 우수수 떨어지면 적은 것이 안 돼서 고쳐 쓰는 중.
 *
 * 짓는 동안만 그린다. 끝나면 막을 떼어 내서 평소에 드는 힘이 없다.
 * 움직임을 줄이라고 해 둔 컴퓨터에서는 돌지도 떨어지지도 않고 스르르 나타났다 사라지기만 한다.
 */
const TAU = Math.PI * 2;
const GOLD = '#e8c77a';
const DIM = '#d3bc8e';
const PALE = '#f6e9c6';
const BAND = 'rgba(24, 27, 39, 0.74)';
const TICKS = 80; // 마법 한 장이 여든 줄 안쪽이라 눈금 하나가 한 줄
/** 반지름 165 를 기준으로 한 자리 */
const OUTER = 165;
const MIDDLE = 142;
const INNER = 112;
const LETTER = 9.2; // 코드 한 글자의 폭
const PEN = 46; // 1초에 쓰는 글자
const FONT = 'Pretendard, "Malgun Gothic", "Segoe UI", system-ui, sans-serif';
const CODE_FONT = 'ui-monospace, Consolas, "Cascadia Mono", monospace';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (k) => 1 - (1 - clamp(k)) ** 3;
const easeIn = (k) => clamp(k) ** 3;
/** 0 에서 1 로. 조금 넘쳤다가 돌아옴 */
const pop = (k) => {
  const v = clamp(k);
  return v === 0 || v === 1 ? v : 1 + 2 ** (-9 * v) * Math.sin((v * 7 - 0.75) * (TAU / 3));
};

export class Circle {
  constructor() {
    this.el = null;
    this.raf = 0;
    this.lines = 0;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  get on() {
    return this.el !== null;
  }

  /** 마법진을 폄. x, y 는 host 안에서의 가운데 */
  open({ host, x, y, r, wish }) {
    this.drop();
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.r = r;
    this.s = r / OUTER;
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.half = Math.ceil(r * 1.42);
    this.el = document.createElement('canvas');
    this.el.className = 'magic-circle';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.width = this.el.height = this.half * 2 * this.dpr;
    Object.assign(this.el.style, { left: `${x - this.half}px`, top: `${y - this.half}px`, width: `${this.half * 2}px`, height: `${this.half * 2}px` });
    host.prepend(this.el);
    this.g = this.el.getContext('2d');
    this.ring = this.newRing(INNER, MIDDLE);
    this.label = this.engrave(wish);
    this.oldLabel = null;
    this.labelAt = -9;
    this.tail = ''; // 아직 안 끝난 줄
    this.next = ''; // 막 끝난 줄
    this.now = ''; // 지금 고리에 쓰는 줄에서 남은 글자
    this.owed = 0;
    this.lines = 0;
    this.falling = [];
    this.turn = 0;
    this.whirl = 0;
    this.speed = 1;
    this.wantSpeed = 1;
    this.sore = 0; // 안 돼서 붉어진 정도
    this.nudge = -9;
    this.leaving = null;
    this.t = 0;
    this.last = performance.now();
    this.raf = requestAnimationFrame((now) => this.frame(now));
  }

  newRing(a, b) {
    const k = this.s * this.dpr;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.ceil(b * 2 * k) + 2;
    const count = Math.floor((TAU * (a + b)) / 2 / LETTER);
    // 왼쪽 위에서 시작. 바로 위는 모자에 가림
    return { a, b, canvas, g: canvas.getContext('2d'), count, step: TAU / count, at: Math.floor(count * 0.8), chars: new Array(count).fill('') };
  }

  /** 바깥 고리 위쪽에 새긴 글. 똑바로 한 번. 나머지 둘레는 눈금 자리라 어디부터인지 같이 돌려줌 */
  engrave(text) {
    const words = text.trim().slice(0, 40) || '무엇이든';
    const k = this.s * this.dpr;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.ceil(OUTER * 2 * k) + 2;
    const g = canvas.getContext('2d');
    g.setTransform(k, 0, 0, k, canvas.width / 2, canvas.height / 2);
    g.font = `700 14px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const at = (MIDDLE + OUTER) / 2;
    const widths = [...words].map((ch) => g.measureText(ch).width + 1.2);
    const half = widths.reduce((sum, w) => sum + w, 0) / 2;
    let along = -half;
    [...words].forEach((ch, i) => {
      g.save();
      g.rotate((along + widths[i] / 2) / at);
      g.fillStyle = PALE;
      g.fillText(ch, 0, -at);
      g.restore();
      along += widths[i];
    });
    return { canvas, from: (half + 12) / at };
  }

  /** 이름이 정해짐. 바깥 고리의 글이 이름으로 바뀜 */
  name(text) {
    if (!this.on || text === '') return;
    this.oldLabel = this.label;
    this.label = this.engrave(text);
    this.labelAt = this.t;
    this.nudge = this.t;
  }

  /** 지금 적히고 있는 코드 글자 */
  ink(text) {
    if (!this.on) return;
    const lines = (this.tail + text).split('\n');
    this.tail = lines.pop();
    this.lines += lines.length;
    // 괄호만 있는 줄은 보여 줄 것이 없음
    this.next = lines.map((line) => line.trim()).filter((line) => line.length > 5).at(-1) ?? this.next;
  }

  /** 연습하는 동안 빨리 돎 */
  hurry(yes = true) {
    this.wantSpeed = yes ? 7 : 1;
  }

  /** 안 된 글자가 우수수 떨어짐. 고쳐 쓴 글자가 다시 찬다 */
  crack() {
    if (!this.on) return;
    this.sore = 1;
    this.tail = this.next = this.now = '';
    this.lines = 0;
    this.hurry(false);
    const { ring } = this;
    const mid = (ring.a + ring.b) / 2;
    ring.chars.forEach((ch, i) => {
      if (ch.trim() === '' || this.still) return;
      const a = i * ring.step + this.whirl - Math.PI / 2;
      this.falling.push({ ch, x: Math.cos(a) * mid, y: Math.sin(a) * mid, vx: Math.cos(a) * 30 + (Math.random() - 0.5) * 70, vy: -40 - Math.random() * 90, turn: a + Math.PI / 2, spin: (Math.random() - 0.5) * 9, age: 0 });
    });
    ring.chars.fill('');
    ring.g.setTransform(1, 0, 0, 1, 0, 0);
    ring.g.clearRect(0, 0, ring.canvas.width, ring.canvas.height);
  }

  /** 손끝으로 확 모여들었다가 터짐. x, y 는 가운데에서 손끝까지 */
  cast({ x = 0, y = 0 } = {}) {
    if (this.on) this.leaving = { how: 'cast', at: this.t, x, y };
  }

  close() {
    if (this.on && this.leaving === null) this.leaving = { how: 'fade', at: this.t };
  }

  drop() {
    cancelAnimationFrame(this.raf);
    this.el?.remove();
    this.el = null;
  }

  /** 고리에 글자를 씀. 글자는 제자리에 서 있고 펜만 돎 */
  write(dt) {
    if (this.now === '') {
      if (this.next === '') return;
      this.now = `${this.next}   `;
      this.next = '';
    }
    this.owed = Math.min(8, this.owed + dt * PEN);
    const n = Math.floor(this.owed);
    if (n === 0) return;
    this.owed -= n;
    const letters = [...this.now];
    this.now = letters.slice(n).join('');
    const { ring } = this;
    const { g, a, b, step } = ring;
    const k = this.s * this.dpr;
    for (const ch of letters.slice(0, n)) {
      ring.chars[ring.at] = ch;
      g.setTransform(k, 0, 0, k, ring.canvas.width / 2, ring.canvas.height / 2);
      g.rotate(ring.at * step);
      g.save();
      g.beginPath();
      // 몇 글자 앞까지 지워서 펜 끝이 어디인지 보이게
      g.moveTo(0, 0);
      g.arc(0, 0, b + 1, -Math.PI / 2 - step / 2, -Math.PI / 2 + step * 5);
      g.closePath();
      g.clip();
      g.clearRect(-b - 2, -b - 2, b * 2 + 4, b * 2 + 4);
      g.restore();
      g.font = `600 15px ${CODE_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = /[(){}[\];,.=>]/.test(ch) ? DIM : PALE;
      g.fillText(ch, 0, -(a + b) / 2);
      ring.at = (ring.at + 1) % ring.count;
    }
  }

  frame(now) {
    if (!this.on) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    this.speed += (this.wantSpeed - this.speed) * Math.min(1, dt * 5);
    if (!this.still) {
      this.turn += dt * this.speed * 0.16;
      // 쓰는 동안은 읽히게 멈춰 있다가 연습할 때만 돎
      this.whirl += dt * (this.speed - 1) * 0.35;
    }
    this.sore = Math.max(0, this.sore - dt * 1.6);
    this.write(dt);
    if (!this.paint(dt)) {
      this.drop();
      return;
    }
    this.raf = requestAnimationFrame((next) => this.frame(next));
  }

  /** 한 장 그림. 다 끝났으면 false */
  paint(dt) {
    const { g, t, still, leaving } = this;
    const k = this.s * this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.el.width, this.el.height);
    const mid = this.half * this.dpr;

    let scale = still ? 1 : 0.35 + 0.65 * pop(t / 0.55);
    let alpha = clamp(t / 0.18);
    let shift = [0, 0];
    let burst = null;
    if (leaving?.how === 'fade' || (still && leaving !== null)) {
      const q = (t - leaving.at) / 0.28;
      if (q >= 1) return false;
      alpha *= 1 - q;
    } else if (leaving?.how === 'cast') {
      const q = (t - leaving.at) / 0.3;
      // 숨을 한 번 들이쉬었다가 (살짝 커짐) 손끝으로 빨려 듦
      scale *= q < 0.35 ? 1 + 0.07 * easeOut(q / 0.35) : lerp(1.07, 0.03, easeIn((q - 0.35) / 0.65));
      const pull = easeIn((q - 0.35) / 0.65);
      shift = [leaving.x * pull, leaving.y * pull];
      if (q >= 1) burst = (t - leaving.at - 0.3) / 0.45;
      if (burst !== null && burst >= 1) return false;
      // 색이 갈라지는 것은 터지는 순간에만
      const split = q > 0.6 && (burst === null || burst < 0.35);
      this.el.style.filter = split ? 'drop-shadow(2.5px 0 0 rgba(255, 70, 110, .75)) drop-shadow(-2.5px 0 0 rgba(70, 225, 255, .75))' : '';
    }
    if (t - this.nudge < 0.4 && !still) scale *= 1 + 0.05 * Math.sin(((t - this.nudge) / 0.4) * Math.PI);

    if (burst === null) {
      g.setTransform(k * scale, 0, 0, k * scale, mid + shift[0] * this.dpr, mid + shift[1] * this.dpr);
      g.globalAlpha = alpha;
      this.paintBands();
      this.paintStar();
      this.paintTicks();
      this.paintRing(this.ring.canvas, this.whirl);
      const into = clamp((t - this.labelAt) / 0.35);
      if (this.oldLabel !== null && into < 1) {
        g.globalAlpha = alpha * (1 - into);
        this.paintRing(this.oldLabel.canvas, 0);
      }
      g.globalAlpha = alpha * (this.oldLabel === null ? 1 : into);
      this.paintRing(this.label.canvas, 0);
      g.globalAlpha = alpha;
    } else {
      this.paintBurst(burst, mid);
    }
    this.paintFalling(dt, mid, k);
    return true;
  }

  paintBands() {
    const { g } = this;
    const line = this.sore > 0 ? `rgb(${lerp(232, 255, this.sore)}, ${lerp(199, 112, this.sore)}, ${lerp(122, 112, this.sore)})` : GOLD;
    const band = (a, b) => {
      g.beginPath();
      g.arc(0, 0, b, 0, TAU);
      g.arc(0, 0, a, 0, TAU, true);
      g.fillStyle = BAND;
      g.fill();
    };
    const ring = (r, w, color) => {
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.lineWidth = w;
      g.strokeStyle = color;
      g.stroke();
    };
    band(MIDDLE, OUTER);
    band(INNER, MIDDLE);
    // 밝은 바탕 위에서도 금빛 선이 보이게 어두운 선을 한 겹 깔고 얹음
    for (const r of [OUTER, MIDDLE, INNER]) ring(r, 3, 'rgba(18, 20, 30, .55)');
    ring(OUTER, 1.6, line);
    ring(MIDDLE, 1, line);
    ring(INNER, 1.4, line);
    this.lineColor = line;
  }

  /** 네모 둘을 겹친 여덟 모. 몸에 거의 가리고 옆으로 모서리만 나옴 */
  paintStar() {
    const { g } = this;
    for (const [side, speed] of [[1, 0.13], [-1, 0.13]]) {
      g.save();
      g.rotate(side * this.turn * speed * TAU * 2 + (side < 0 ? Math.PI / 4 : 0));
      g.beginPath();
      for (let i = 0; i < 4; i += 1) g[i ? 'lineTo' : 'moveTo'](Math.cos((i / 4) * TAU) * INNER, Math.sin((i / 4) * TAU) * INNER);
      g.closePath();
      g.strokeStyle = 'rgba(18, 20, 30, .5)';
      g.lineWidth = 3;
      g.stroke();
      g.strokeStyle = this.lineColor;
      g.lineWidth = 1.1;
      g.stroke();
      g.restore();
    }
  }

  /** 이름 끝에서 이름 앞까지 한 바퀴. 적은 줄만큼 밝아짐 */
  paintTicks() {
    const { g } = this;
    const { from } = this.label;
    const mid = (MIDDLE + OUTER) / 2;
    for (let i = 0; i < TICKS; i += 1) {
      const lit = i < this.lines;
      const a = from + ((TAU - from * 2) * i) / (TICKS - 1) - Math.PI / 2;
      const reach = lit ? 6 : 3.5;
      g.beginPath();
      g.moveTo(Math.cos(a) * (mid - reach), Math.sin(a) * (mid - reach));
      g.lineTo(Math.cos(a) * (mid + reach), Math.sin(a) * (mid + reach));
      g.lineWidth = lit ? 2.2 : 1;
      g.strokeStyle = lit ? this.lineColor : 'rgba(211, 188, 142, .4)';
      g.stroke();
    }
  }

  paintRing(canvas, turn) {
    const { g } = this;
    const half = canvas.width / 2 / (this.s * this.dpr);
    g.save();
    g.rotate(turn);
    g.drawImage(canvas, -half, -half, half * 2, half * 2);
    g.restore();
  }

  /** 얇은 고리 하나가 손끝에서 퍼지고 반짝이 여덟 */
  paintBurst(q, mid) {
    const { g, leaving } = this;
    const k = this.dpr;
    g.setTransform(k, 0, 0, k, mid + leaving.x * k, mid + leaving.y * k);
    const out = easeOut(q);
    const reach = this.r * 1.05 * out + 6;
    g.globalAlpha = 1 - q;
    g.beginPath();
    g.arc(0, 0, reach, 0, TAU);
    g.lineWidth = lerp(5, 1, out) + 2;
    g.strokeStyle = 'rgba(18, 20, 30, .35)';
    g.stroke();
    g.lineWidth = lerp(5, 0.8, out);
    g.strokeStyle = PALE;
    g.stroke();
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * TAU + 0.3;
      const d = reach * (i % 2 ? 0.55 : 0.8);
      const size = (i % 2 ? 7 : 11) * (1 - q);
      g.save();
      g.translate(Math.cos(a) * d, Math.sin(a) * d);
      g.rotate(a);
      g.beginPath();
      for (let j = 0; j < 8; j += 1) g[j ? 'lineTo' : 'moveTo'](Math.cos((j / 8) * TAU) * (j % 2 ? size * 0.22 : size), Math.sin((j / 8) * TAU) * (j % 2 ? size * 0.22 : size));
      g.closePath();
      g.fillStyle = i % 2 ? GOLD : '#fff';
      g.fill();
      g.restore();
    }
  }

  paintFalling(dt, mid, k) {
    if (this.falling.length === 0) return;
    const { g } = this;
    g.font = `600 15px ${CODE_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    this.falling = this.falling.filter((f) => f.age < 0.95);
    for (const f of this.falling) {
      f.age += dt;
      f.vy += 640 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.turn += f.spin * dt;
      g.setTransform(k, 0, 0, k, mid, mid);
      g.translate(f.x, f.y);
      g.rotate(f.turn);
      g.globalAlpha = clamp(1 - f.age / 0.95);
      g.lineWidth = 2.4;
      g.strokeStyle = 'rgba(18, 20, 30, .7)';
      g.strokeText(f.ch, 0, 0);
      g.fillStyle = '#ffb0a8';
      g.fillText(f.ch, 0, 0);
    }
  }
}
