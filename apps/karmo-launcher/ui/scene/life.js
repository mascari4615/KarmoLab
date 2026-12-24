// 캐릭터의 버릇. 숨, 깜박임, 눈길, 졸음, 고갯짓을 자세 값으로 바꿈. 화면과 무관 (scripts/scene.test.mjs)
// 순서가 중요함: 눈이 먼저 가고 고개가 뒤따름. 눈길이 크게 옮겨 갈 때 깜박이기도 함
import { clamp, smooth } from './rig.js';

const spring = (s, to, w, z, dt) => {
  const n = Math.max(1, Math.ceil(dt / 0.02));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    s.v += (w * w * (to - s.x) - 2 * z * w * s.v) * h;
    s.x += s.v * h;
  }
  return s.x;
};
const ease = (dt, tau) => 1 - Math.exp(-dt / tau);
/** 이만큼 아무 입력이 없으면 좀 */
export const DOZE_AFTER = 150;

export class Life {
  constructor(rand = Math.random) {
    this.rand = rand;
    this.t = rand() * 100;
    this.fix = { x: 0, y: 0 };
    this.eye = { x: 0, y: 0 };
    this.head = [{ x: 0, v: 0 }, { x: 0, v: 0 }];
    this.lag = 0.1;
    this.wait = 0;
    this.wander = { x: 0, y: 0, left: 0 };
    this.blinkAt = 1.5 + rand() * 2;
    this.blink = -1;
    this.again = false;
    this.nods = { x: 0, v: 0 };
    this.rise = { x: 0, v: 0 };
    this.shakeT = -1;
    this.smiles = 0;
    this.smileX = 0;
    this.doze = 0;
    this.breath = rand();
    this.talk = 0;
    this.hush = 0;
  }
  /** 끄덕임 */
  nod(power = 1) {
    this.nods.v += 0.95 * power;
  }
  /** 도리질 */
  shake() {
    this.shakeT = 0;
  }
  /** 놀라거나 반가워 어깨가 들썩 */
  start(power = 1) {
    this.rise.v += 210 * power;
  }
  /** 눈을 감고 웃음 */
  smile(sec = 0.9) {
    this.smiles = Math.max(this.smiles, sec);
  }
  /** 말하는 동안 입을 움직임 */
  speak(sec) {
    this.talk = sec;
  }
  wink() {
    if (this.blink < 0) this.blink = 0;
  }
  /** 눈이 다 감긴 순간인가 (그림을 바꾸기 좋은 때) */
  get closed() {
    return this.shut > 0.9;
  }
  /**
   * 한 프레임. 값은 모두 선택
   * - see: 얼굴에서 본 눈길 자리 (그림 키를 1 로)
   * - moved: 마우스가 멎은 뒤 지난 초
   * - idle: 마지막 입력 뒤 지난 초
   * - late: 밤 깊은 정도 0~1
   * - drowse: 졸 때 눈 감김 정도. 그림별 값
   */
  step(dt, { see = null, moved = 99, idle = 0, late = 0, drowse = 1 } = {}) {
    const { rand } = this;
    this.t += dt;
    const { t } = this;

    const sleepy = idle > DOZE_AFTER ? 1 : 0;
    if (!sleepy && this.doze > 0.5) {
      /* 깸 */
      this.start(0.6);
      this.doze = 0.35;
    }
    this.doze += (sleepy - this.doze) * ease(dt, sleepy ? 3.5 : 0.18);

    /* 볼 곳. 마우스가 멎어 있으면 스스로 두리번거림. 가끔은 보는 사람 쪽 (0, 0) */
    let aim = see && moved < 5 ? { x: Math.tanh(see.x * 1.15), y: Math.tanh(see.y * 1.35) } : null;
    if (!aim) {
      this.wander.left -= dt;
      if (this.wander.left <= 0) {
        const r = rand();
        const to = r < 0.45 ? [0, 0.04] : r < 0.75 ? [-0.7 - rand() * 0.25, -0.1 + rand() * 0.35] : [rand() * 1.1 - 0.6, rand() * 0.6 - 0.35];
        this.wander = { x: to[0], y: to[1], left: 1.6 + rand() * 4 };
      }
      aim = this.wander;
    }
    if (this.doze > 0.3) aim = { x: 0, y: 0.45 };

    const far = Math.hypot(aim.x - this.fix.x, aim.y - this.fix.y);
    if (far > 0.1) {
      this.wait += dt;
      if (this.wait > this.lag) {
        this.fix = { x: aim.x + (rand() - 0.5) * 0.04, y: aim.y + (rand() - 0.5) * 0.04 };
        this.wait = 0;
        this.lag = 0.05 + rand() * 0.11;
        if (far > 0.75 && rand() < 0.35) this.wink();
      }
    } else {
      this.wait = 0;
      this.fix.x += (aim.x - this.fix.x) * ease(dt, 0.15);
      this.fix.y += (aim.y - this.fix.y) * ease(dt, 0.15);
    }
    this.eye.x += (this.fix.x - this.eye.x) * ease(dt, 0.03);
    this.eye.y += (this.fix.y - this.eye.y) * ease(dt, 0.03);
    const hx = spring(this.head[0], this.fix.x, 4.6, 0.92, dt);
    const hy = spring(this.head[1], this.fix.y, 4.2, 0.95, dt);

    /* 깜박임 */
    const slow = 1 + late * 0.5 + this.doze;
    let lid = 0;
    if (this.blink < 0) {
      this.blinkAt -= dt;
      if (this.blinkAt <= 0) this.blink = 0;
    }
    if (this.blink >= 0) {
      this.blink += dt / slow;
      const b = this.blink;
      lid = b < 0.07 ? smooth(0, 0.07, b) : b < 0.105 ? 1 : 1 - smooth(0.105, 0.25, b);
      if (b >= 0.25) {
        this.blink = -1;
        this.again = !this.again && rand() < 0.14;
        this.blinkAt = this.again ? 0.12 : 1.8 + rand() * rand() * 7;
      }
    }
    this.smiles -= dt;
    this.smileX += ((this.smiles > 0 ? 1 : 0) - this.smileX) * ease(dt, this.smiles > 0 ? 0.045 : 0.08);
    /* 아래를 보면 눈꺼풀도 내려오고, 졸면 거의 감김 */
    const rest = clamp(Math.max(0, this.eye.y) * 0.16 + late * 0.05 + this.doze * drowse * (0.72 + 0.2 * Math.sin(t * 0.7)), 0, 0.95);
    const shut = (this.shut = Math.max(lid, rest, this.smileX));

    /* 숨. 들이쉬는 쪽이 조금 빠름 */
    this.breath = (this.breath + dt / (3.9 + this.doze * 1.6)) % 1;
    const p = this.breath;
    const air = p < 0.42 ? smooth(0, 0.42, p) : 1 - smooth(0.42, 1, p);

    if (this.shakeT >= 0) {
      this.shakeT += dt;
      if (this.shakeT > 0.62) this.shakeT = -1;
    }
    const no = this.shakeT < 0 ? 0 : 0.07 * Math.sin(this.shakeT * 2 * Math.PI * 3.1) * (1 - this.shakeT / 0.62);

    this.talk -= dt;
    const talking = this.talk > 0;
    const mouth = talking ? clamp(0.5 + 0.5 * Math.sin(t * 23) * Math.sin(t * 9.1 + 1) + 0.18 * Math.sin(t * 41), 0, 1) : 0;
    this.hush += (mouth - this.hush) * ease(dt, 0.035);

    return {
      /* 도리질까지 겹쳐도 그림이 버티는 각 안에서 */
      yaw: 0.15 * Math.tanh((hx * 0.105 + no + 0.012 * Math.sin(t * 0.37)) / 0.15),
      pitch: hy * 0.06 + spring(this.nods, 0, 9, 0.5, dt) + this.doze * (0.05 + 0.012 * Math.sin(t * 0.9)) + (talking ? 0.008 * Math.sin(t * 8.3) : 0) - 0.006 * air,
      roll: -hx * 0.014 + 0.012 * Math.sin(t * 0.29 + 1) + this.doze * 0.02,
      breath: 6.5 * air * (1 + this.doze * 0.4) + spring(this.rise, 0, 11, 0.42, dt),
      bend: 0.0028 * Math.sin(t * 0.23) + 0.0016 * Math.sin(t * 0.57 + 2),
      px: hx * 5,
      py: hy * 3,
      gx: clamp(this.eye.x * 9 - hx * 3, -7, 7),
      gy: clamp(this.eye.y * 6.5 - hy * 2, -4.5, 5),
      shut: [shut, shut],
      smile: Math.max(this.smileX, this.doze * 0.35),
      hush: this.hush,
    };
  }
}

/** 움직임을 끈 화면의 자세. 그림 그대로 */
export const STILL = { yaw: 0, pitch: 0, roll: 0, breath: 0, bend: 0, px: 0, py: 0, gx: 0, gy: 0, shut: [0, 0], smile: 0, hush: 0 };
