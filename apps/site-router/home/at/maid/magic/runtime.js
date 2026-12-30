/* 마법이 도는 자리 (워커 안).
 *
 * 두뇌가 그 자리에서 지은 코드가 여기서 돈다. 화면도 서버도 파일도 못 만진다. 할 수 있는 일은 둘뿐.
 * 넘겨받은 투명한 막에 그리는 것, 그리고 정해진 몇 가지 (한마디, 몸짓) 를 바깥에 부탁하는 것.
 *
 * 받는 것: cast (막, 세상) / rehearse (세상) / world / poke / grab / drag / drop / stop / ping
 * 보내는 것: rehearsed / broke / alive / say / act / tempo / done / pong
 *
 * 마법 코드는 이 파일 뒤에 이어 붙는다: `__spell(function () { 코드 })`. 쓸 수 있는 이름은 전역으로 깔아 둔다.
 * eval 을 안 쓰므로 액자의 규칙 (CSP) 에서 unsafe-eval 을 열 일이 없다.
 * 마법이 쓸 수 있는 이름과 뜻은 spell-guide.md 가 정본. 여기에 이름을 더하면 거기도 같이 고친다.
 */
(() => {
  'use strict';
  const post = self.postMessage.bind(self);
  const OffscreenCanvas = self.OffscreenCanvas; // 엔진은 진짜를. 마법에는 끝에서 한도를 건 것을 깔아 줌
  const nextFrame = self.requestAnimationFrame?.bind(self) ?? ((f) => setTimeout(() => f(performance.now()), 16));
  const INK = '#1d1a24';
  const TAU = Math.PI * 2;

  let g = null; // 지금 그리는 막
  let canvas = null;
  let dpr = 1;
  let quality = 1;
  let quiet = false; // 연습 중. 말과 몸짓을 바깥에 안 알림
  let clock = 0; // 시작부터 초
  let def = null;
  let said = 0;
  let acted = 0;
  const W = {
    w: 1280, h: 720, floor: 719, ledges: [], windows: [],
    yon: { x: 0, y: 0, w: 160, h: 300, handX: 0, handY: 0 }, mouse: { x: -999, y: -999 },
    hour: 12, minute: 0, second: 0, month: 1, day: 1, weekday: 0, left: 0,
  };

  /* ── 수 ─────────────────────────────────────────────── */
  const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const wave = (t, hz = 1, phase = 0) => Math.sin((t * hz + phase) * TAU);
  const soft = (k) => {
    k = clamp(k);
    return k * k * (3 - 2 * k);
  };
  /** 0 에서 1 로. 살짝 넘쳤다가 돌아옴 */
  const pop = (k) => {
    k = clamp(k);
    return k === 0 || k === 1 ? k : 1 + 2 ** (-9 * k) * Math.sin((k * 7 - 0.75) * (TAU / 3));
  };
  const bounce = (k) => {
    k = clamp(k);
    const n = 7.5625;
    const d = 2.75;
    if (k < 1 / d) return n * k * k;
    if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75;
    if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375;
    return n * (k -= 2.625 / d) * k + 0.984375;
  };
  const seed = Math.random() * 1000;
  const hash = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + seed) * 43758.5453;
    return s - Math.floor(s);
  };
  const noise = (x, y = 0) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const u = soft(x - x0);
    const v = soft(y - y0);
    return lerp(lerp(hash(x0, y0), hash(x0 + 1, y0), u), lerp(hash(x0, y0 + 1), hash(x0 + 1, y0 + 1), u), v) * 2 - 1;
  };

  /* ── 색 ─────────────────────────────────────────────── */
  const probe = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const rgbCache = new Map();
  function rgb(color) {
    const known = rgbCache.get(color);
    if (known !== undefined) return known;
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = '#000';
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    const d = probe.getImageData(0, 0, 1, 1).data;
    const value = [d[0], d[1], d[2]];
    if (rgbCache.size > 400) rgbCache.clear();
    rgbCache.set(color, value);
    return value;
  }
  /** 그림자 색. 어둡게만 하면 탁해져서 푸른 쪽으로 돌림 */
  const shade = (color, k = 0.24) => {
    const [r, gg, b] = rgb(color);
    return `rgb(${Math.round(r * (1 - k) + 20 * k)},${Math.round(gg * (1 - k * 1.05) + 12 * k)},${Math.round(b * (1 - k * 0.72) + 36 * k)})`;
  };
  const fade = (color, a) => {
    const [r, gg, b] = rgb(color);
    return `rgba(${r},${gg},${b},${clamp(a)})`;
  };
  const mix = (c1, c2, k) => {
    const a = rgb(c1);
    const b = rgb(c2);
    return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], clamp(k)))).join(',')})`;
  };

  /* ── 붓 ─────────────────────────────────────────────────
     조각을 모아 흰 바깥선, 먹선, 칠 순서로 한 번에. 몸 (욘) 의 테두리와 같은 결이라 한 세상 것으로 보임 */
  function smoothPath(pts, closed) {
    const p = new Path2D();
    const n = pts.length;
    if (n === 0) return p;
    p.moveTo(pts[0][0], pts[0][1]);
    if (n < 3) {
      for (const q of pts.slice(1)) p.lineTo(q[0], q[1]);
      if (closed) p.closePath();
      return p;
    }
    const at = (i) => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
    for (let i = 0; i < (closed ? n : n - 1); i += 1) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      p.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]);
    }
    if (closed) p.closePath();
    return p;
  }
  /** 가운데 수 하나를 빼고 부르는 일이 잦아 (oval 의 기울기, box 의 둥글기) 빠졌으면 자리를 당겨 줌 */
  const colorFrom = (args) => (typeof args[0] === 'string' ? [undefined, args[0], args[1]] : args);
  function pen(c, line, key, deep = 1) {
    const parts = [];
    const solid = (path, color, o) => parts.push({ path, color, o: o ?? {} });
    const flat = { flat: true };
    const d = {
      circle(x, y, r, color, o) {
        const p = new Path2D();
        p.arc(x, y, Math.max(0.1, r), 0, 7);
        solid(p, color, o);
      },
      oval(x, y, rx, ry, ...rest) {
        const [turn = 0, color, o] = colorFrom(rest);
        const p = new Path2D();
        p.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), turn, 0, 7);
        solid(p, color, o);
      },
      box(x, y, w, h, ...rest) {
        const [round = 4, color, o] = colorFrom(rest);
        const p = new Path2D();
        p.roundRect(x, y, w, h, Math.max(0, round));
        solid(p, color, o);
      },
      poly(pts, color, o) {
        const p = new Path2D();
        pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])));
        p.closePath();
        solid(p, color, o);
      },
      blob(pts, color, o) {
        solid(smoothPath(pts, true), color, o);
      },
      limb(pts, width, color, o) {
        parts.push({ path: smoothPath(pts, false), color, width, o: o ?? {} });
      },
      petal(x, y, len, turn, color, fat = 0.5, o) {
        const q = new Path2D();
        q.moveTo(0, 0);
        q.bezierCurveTo(len * 0.25, -len * fat, len * 0.95, -len * fat * 0.9, len, 0);
        q.bezierCurveTo(len * 0.95, len * fat * 0.9, len * 0.25, len * fat, 0, 0);
        q.closePath();
        const p = new Path2D();
        p.addPath(q, new DOMMatrix().translate(x, y).rotate((turn * 180) / Math.PI));
        solid(p, color, o);
      },
      /** 꼭지와 잎맥이 있는 뾰족한 잎. x, y 가 꼭지 쪽 */
      leaf(x, y, len, turn, color, o) {
        const at = (u) => [x + Math.cos(turn) * u, y + Math.sin(turn) * u];
        const q = new Path2D();
        q.moveTo(0, 0);
        q.bezierCurveTo(len * 0.14, -len * 0.44, len * 0.6, -len * 0.36, len, 0);
        q.bezierCurveTo(len * 0.6, len * 0.36, len * 0.14, len * 0.44, 0, 0);
        q.closePath();
        const p = new Path2D();
        p.addPath(q, new DOMMatrix().translate(x, y).rotate((turn * 180) / Math.PI));
        const vein = shade(color, 0.34);
        d.limb([at(-len * 0.2), at(len * 0.1)], Math.max(1.3, len * 0.07), vein);
        solid(p, color, o);
        d.line([at(len * 0.06), at(len * 0.78)], Math.max(1, len * 0.05), vein);
      },
      star(x, y, r, n, color, o) {
        if (typeof n === 'string') [n, color, o] = [5, n, color];
        const p = new Path2D();
        for (let i = 0; i < n * 2; i += 1) {
          const a = (i / (n * 2)) * TAU - Math.PI / 2;
          const q = i % 2 ? r * 0.46 : r;
          p[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q);
        }
        p.closePath();
        solid(p, color, o);
      },
      heart(x, y, r, color, o) {
        const p = new Path2D();
        p.moveTo(x, y + r * 0.9);
        p.bezierCurveTo(x - r * 1.5, y - r * 0.1, x - r * 0.75, y - r * 1.2, x, y - r * 0.35);
        p.bezierCurveTo(x + r * 0.75, y - r * 1.2, x + r * 1.5, y - r * 0.1, x, y + r * 0.9);
        p.closePath();
        solid(p, color, o);
      },
      /* 여기부터는 테두리 없이 위에 얹는 것 */
      dot(x, y, r, color = INK) {
        const p = new Path2D();
        p.arc(x, y, Math.max(0.1, r), 0, 7);
        solid(p, color, flat);
      },
      patch(pts, color) {
        solid(smoothPath(pts, true), color, flat);
      },
      line(pts, width = 2, color = INK) {
        parts.push({ path: smoothPath(pts, false), color, width, o: flat });
      },
      shine(x, y, r) {
        const p = new Path2D();
        p.ellipse(x, y, Math.max(0.1, r), Math.max(0.1, r * 0.62), -0.7, 0, 7);
        solid(p, 'rgba(255,255,255,.85)', flat);
      },
      text(str, x, y, size, color = INK) {
        parts.push({ text: String(str), x, y, size, color, o: flat });
      },
      face(x, y, s = 1, mood = 'plain') {
        const lid = (side, up) => d.line([[x + side * 8 * s, y + (up ? s : 0)], [x + side * 5 * s, y + (up ? -1.8 : 1.8) * s], [x + side * 2 * s, y + (up ? s : 0)]], 1.8 * s);
        if (mood === 'sleepy' || mood === 'happy') {
          lid(-1, mood === 'happy');
          lid(1, mood === 'happy');
        } else {
          d.dot(x - 5 * s, y, 1.9 * s);
          d.dot(x + 5 * s, y, 1.9 * s);
        }
        if (mood === 'shock') d.dot(x, y + 6 * s, 2.4 * s);
        else d.line([[x - 2.4 * s, y + 4.6 * s], [x, y + 6 * s], [x + 2.4 * s, y + 4.6 * s]], 1.5 * s);
      },
      flush() {
        c.lineJoin = 'round';
        c.lineCap = 'round';
        const outline = (color, extra) => {
          c.strokeStyle = color;
          for (const p of parts) {
            if (p.o.flat || p.o.bare) continue;
            c.lineWidth = (p.width ?? 0) + extra * 2;
            c.stroke(p.path);
          }
        };
        if (key > 0) outline('#fff', line + key);
        if (line > 0) outline(INK, line);
        for (const p of parts) {
          if (p.text !== undefined) {
            c.font = `800 ${p.size}px Pretendard,"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            // 받쳐 주는 그림 없이 떠 있는 글자는 뒤 창이 밝든 어둡든 읽히게 테를 두름
            const m = c.getTransform();
            const at = m.transformPoint(new DOMPoint(p.x, p.y));
            if (!parts.some((q) => q.path !== undefined && q.width === undefined && c.isPointInPath(q.path, at.x, at.y))) {
              const [r, gg, b] = rgb(p.color);
              c.strokeStyle = r * 0.3 + gg * 0.59 + b * 0.11 > 140 ? INK : '#fff';
              c.lineWidth = Math.max(3, p.size * 0.28);
              c.strokeText(p.text, p.x, p.y);
            }
            c.fillStyle = p.color;
            c.fillText(p.text, p.x, p.y);
            continue;
          }
          if (p.width !== undefined) {
            c.strokeStyle = p.color;
            c.lineWidth = p.width;
            c.stroke(p.path);
            continue;
          }
          c.fillStyle = p.color;
          c.fill(p.path);
          if (p.o.flat || p.o.shade === 0) continue;
          // 왼쪽 위에서 빛이 온다고 치고 오른쪽 아래를 한 겹 어둡게. 음영은 딱 한 단
          c.save();
          c.clip(p.path);
          const s = (p.o.shade ?? 1) * deep;
          const inv = new Path2D();
          inv.rect(-4000, -4000, 8000, 8000);
          inv.addPath(p.path, new DOMMatrix().translate(-3.2 * s, -4.6 * s));
          c.fillStyle = shade(p.color);
          c.fill(inv, 'evenodd');
          c.restore();
        }
      },
    };
    return d;
  }

  /**
   * 그림을 한 번 떠 두고 스티커처럼 여러 번 붙임.
   *
   * 인형(x, y, 꾸밈) 은 가운데를, 인형.stand(x, y, 꾸밈) 은 실제로 칠해진 맨 아래를 그 자리에 맞춤.
   * 눈대중으로 발밑을 맞추면 떠 있거나 파묻혀서, 떠 둔 그림의 투명도를 읽어 바닥을 잼
   */
  function toy(radius, drawFn, count = 1, o = {}) {
    const R = clamp(Number(radius) || 24, 4, 600);
    const n = Math.max(1, Math.min(16, Math.floor(count) || 1));
    const line = o.line ?? clamp(R / 26, 1.2, 2.6);
    const key = o.key ?? clamp(R / 22, 1.2, 3);
    const half = R * 1.35 + line + key + 2; // 반지름을 조금 넘겨 그려도 안 잘리게
    const cache = new Map();
    let foot = null;
    const sheet = (i, bucket) => {
      const id = i * 10 + bucket;
      const known = cache.get(id);
      if (known !== undefined) return known;
      const k = dpr * bucket;
      const side = Math.min(4096, Math.ceil(half * 2 * k));
      const s = new OffscreenCanvas(side, side);
      const c = s.getContext('2d', { willReadFrequently: foot === null });
      c.setTransform(k, 0, 0, k, side / 2, side / 2);
      const d = pen(c, line, key, clamp(R / 26, 0.3, 1.4));
      drawFn(d, n === 1 ? 0 : i / n);
      d.flush();
      cache.set(id, s);
      return s;
    };
    /** 칠해진 맨 아래 (가운데에서 아래로 몇 px). 바깥 흰 선은 뺌 */
    const footOf = () => {
      if (foot !== null) return foot;
      let low = 0;
      for (let i = 0; i < n; i += 1) {
        const s = sheet(i, 1);
        const { width: w, height: h } = s;
        const px = s.getContext('2d').getImageData(0, 0, w, h).data;
        rows: for (let y = h - 1; y >= 0; y -= 1) {
          for (let x = 0; x < w; x += 2) {
            if (px[(y * w + x) * 4 + 3] <= 120) continue;
            low = Math.max(low, (y + 1 - h / 2) / dpr);
            break rows;
          }
        }
      }
      foot = Math.max(1, low - key);
      return foot;
    };
    const put = (x, y, p, ground) => {
      const size = p.size ?? 1;
      const alpha = clamp(p.alpha ?? 1);
      if (!(size > 0.004) || alpha <= 0 || !Number.isFinite(x + y + size)) return;
      const i = n === 1 ? 0 : ((Math.floor((p.frame ?? 0) * n) % n) + n) % n;
      const s = sheet(Number.isFinite(i) ? i : 0, size > 1.6 ? 2 : 1);
      const squash = clamp(p.squash ?? 0, -0.9, 0.9);
      g.save();
      g.globalAlpha *= alpha;
      g.translate(x, y);
      // 기울기 (lean) 와 눌림은 발밑이 축, 돌기 (turn) 는 가운데가 축. 구르는 공과 휘청이는 꽃이 다름
      if (p.lean) g.rotate(clamp(p.lean, -1.5, 1.5) * 0.6);
      g.scale(1 + squash * 0.6, 1 - squash * 0.6);
      if (ground) g.translate(0, -footOf() * size);
      if (p.turn) g.rotate(p.turn);
      g.scale(p.flip ? -size : size, size);
      g.drawImage(s, -half, -half, half * 2, half * 2);
      g.restore();
    };
    const stick = (x, y, p = {}) => put(x, y, p, false);
    stick.stand = (x, y, p = {}) => put(x, y, p, true);
    stick.r = R;
    return stick;
  }
  /** 매 프레임 모양이 바뀌는 것 하나둘을 바로 그림 */
  function sketch(x, y, drawFn, p = {}) {
    if (!Number.isFinite(x + y)) return;
    const s = p.size ?? 1;
    g.save();
    g.globalAlpha *= clamp(p.alpha ?? 1);
    g.translate(x, y);
    if (p.turn) g.rotate(p.turn);
    g.scale(p.flip ? -s : s, s);
    const d = pen(g, p.line ?? 1.8, p.key ?? 2);
    drawFn(d);
    d.flush();
    g.restore();
  }

  /* ── 빛과 가루 ─────────────────────────────────────────── */
  const glowCache = new Map();
  function glow(x, y, r, color = '#ffe9a8', alpha = 1) {
    if (!(r > 0) || !(alpha > 0) || !Number.isFinite(x + y + r)) return;
    let s = glowCache.get(color);
    if (s === undefined) {
      s = new OffscreenCanvas(128, 128);
      const c = s.getContext('2d');
      const q = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      q.addColorStop(0, fade(color, 0.95));
      q.addColorStop(0.25, fade(color, 0.5));
      q.addColorStop(0.6, fade(color, 0.13));
      q.addColorStop(1, fade(color, 0));
      c.fillStyle = q;
      c.fillRect(0, 0, 128, 128);
      if (glowCache.size > 60) glowCache.clear();
      glowCache.set(color, s);
    }
    g.save();
    g.globalAlpha *= clamp(alpha);
    g.globalCompositeOperation = 'lighter';
    g.drawImage(s, x - r, y - r, r * 2, r * 2);
    g.restore();
  }
  function spark(x, y, r, color = '#fff3c4', turn = 0, alpha = 1) {
    if (!(r > 0) || !(alpha > 0) || !Number.isFinite(x + y + r)) return;
    g.save();
    g.globalAlpha *= clamp(alpha);
    g.translate(x, y);
    g.rotate(turn);
    g.fillStyle = color;
    g.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * TAU;
      const q = i % 2 ? r * 0.2 : r;
      g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q);
    }
    g.closePath();
    g.fill();
    g.restore();
  }
  /** 톡 터지는 가루. 그리기와 치우기는 엔진이 함 */
  const bits = [];
  const BIT_WAYS = {
    dust: { g: -30, drag: 3.4, life: 0.7, speed: 90 },
    spark: { g: 0, drag: 3, life: 0.6, speed: 230 },
    star: { g: 500, drag: 0.6, life: 0.9, speed: 260 },
    heart: { g: -120, drag: 2.2, life: 1.1, speed: 110 },
    drop: { g: 1100, drag: 0.2, life: 0.7, speed: 240 },
    leaf: { g: 90, drag: 2, life: 1.5, speed: 140 },
  };
  const bitToys = new Map();
  function bitToy(kind, color) {
    const id = `${kind}${color}`;
    let made = bitToys.get(id);
    if (made === undefined) {
      made = toy(9, (d) => {
        if (kind === 'star') d.star(0, 0, 8, color);
        else if (kind === 'heart') d.heart(0, 0, 6, color);
        else if (kind === 'leaf') d.leaf(-8, 0, 16, 0, color);
        else d.blob([[0, -8], [4, 1], [0, 6], [-4, 1]], color);
      }, 1, { line: 1.1, key: 1 });
      if (bitToys.size > 40) bitToys.clear();
      bitToys.set(id, made);
    }
    return made;
  }
  function puff(x, y, color = '#fff', n = 8, kind = 'dust') {
    const way = BIT_WAYS[kind] ?? BIT_WAYS.dust;
    for (let i = 0; i < Math.min(40, n) && bits.length < 320; i += 1) {
      const a = rnd(TAU);
      const v = way.speed * rnd(0.35, 1);
      bits.push({ kind: BIT_WAYS[kind] ? kind : 'dust', color, way, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (kind === 'star' || kind === 'drop' ? 160 : 30), age: 0, life: way.life * rnd(0.7, 1.2), size: rnd(0.6, 1.1), turn: rnd(TAU), spin: rnd(-5, 5) });
    }
  }
  function drawBits(dt) {
    for (let i = bits.length - 1; i >= 0; i -= 1) {
      const b = bits[i];
      b.age += dt;
      if (b.age >= b.life) {
        bits.splice(i, 1);
        continue;
      }
      const slow = Math.exp(-b.way.drag * dt);
      b.vx *= slow;
      b.vy = b.vy * slow + b.way.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.turn += b.spin * dt;
      const k = 1 - b.age / b.life;
      if (b.kind === 'spark') spark(b.x, b.y, 8 * b.size * k, b.color, b.turn, k);
      else if (b.kind === 'dust') {
        g.save();
        g.globalAlpha *= k * 0.8;
        g.fillStyle = b.color;
        g.beginPath();
        g.arc(b.x, b.y, b.size * lerp(13, 5, k), 0, 7);
        g.fill();
        g.restore();
      } else bitToy(b.kind, b.color)(b.x, b.y, { size: b.size * Math.min(1, k * 2.5), turn: b.kind === 'heart' ? Math.sin(b.turn) * 0.3 : b.turn });
    }
  }

  /* ── 진짜 창과 받침 ──────────────────────────────────────
     창 자리는 1초에 몇 번만 온다. 용수철로 따라가게 해서 뚝뚝 끊기지 않고, 창을 끌면 위의 것들이 한 박자 늦게 끌려옴.
     받침 (ledge) 은 창 윗변에서 앞 창에 안 가린 토막. 같은 창의 토막은 창의 왼쪽 끝 (base) 을 같이 씀.
     위에 선 것의 자리를 토막이 아니라 창 기준으로 재야, 다른 창이 덮어 토막이 줄 때 밀려나지 않음 */
  function spring(s, key, to, dt) {
    const v = `v${key}`;
    s[v] += ((to - s[key]) * 150 - s[v] * 17) * dt;
    s[key] += s[v] * dt;
    if (Math.abs(to - s[key]) < 0.05 && Math.abs(s[v]) < 1) {
      s[key] = to;
      s[v] = 0;
    }
  }
  /** 새로 온 목록을 지금 것에 이어 붙임. 이름이 같고 가장 가까운 것끼리 */
  function follow(list, raws, make, far) {
    const left = new Set(list);
    for (const raw of raws) {
      let best = null;
      let bestFar = Infinity;
      for (const old of left) {
        if (old.id !== raw.id) continue;
        const d = far(old, raw);
        if (d < bestFar) [best, bestFar] = [old, d];
      }
      if (best === null) list.push(make(raw));
      else {
        left.delete(best);
        best.to = raw;
      }
    }
    for (const old of left) old.gone = true;
    return list.filter((s) => s.gone !== true);
  }
  function takeWorld(next) {
    const { ledges = [], windows = [], ...rest } = next;
    Object.assign(W, rest);
    W.ledges = follow(
      W.ledges,
      ledges.map((l, i) => ({ id: l.id ?? `n${i}`, l: l.l, r: l.r, y: l.y, base: l.base ?? l.l, window: l.window === true })),
      (raw) => ({ ...raw, vbase: 0, vy: 0, to: raw }),
      (old, raw) => Math.abs(old.to.l - old.to.base - (raw.l - raw.base)) + Math.abs(old.to.r - old.to.l - (raw.r - raw.l)),
    );
    W.windows = follow(
      W.windows,
      windows.map((w, i) => ({ id: w.id ?? `n${i}`, l: w.l, r: w.r, t: w.t, b: w.b })),
      (raw) => ({ ...raw, vl: 0, vt: 0, to: raw }),
      () => 0,
    );
    // 앞에 있는 창이 앞 자리. 순서가 바뀐 것도 따라감
    const order = new Map(windows.map((w, i) => [w.id ?? `n${i}`, i]));
    W.windows.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  }
  function easeWorld(dt) {
    for (const s of W.ledges) {
      spring(s, 'base', s.to.base, dt);
      spring(s, 'y', s.to.y, dt);
      s.l = s.base + (s.to.l - s.to.base);
      s.r = s.base + (s.to.r - s.to.base);
    }
    for (const s of W.windows) {
      spring(s, 'l', s.to.l, dt);
      spring(s, 't', s.to.t, dt);
      s.r = s.l + (s.to.r - s.to.l);
      s.b = s.t + (s.to.b - s.to.t);
    }
  }
  /** 창 안쪽에만 그림. 앞 창이 가린 자리는 빼 줌 */
  function inside(win, drawFn) {
    if (win === undefined || win === null) return;
    g.save();
    g.beginPath();
    g.rect(win.l, win.t, win.r - win.l, win.b - win.t);
    g.clip();
    for (const front of W.windows) {
      if (front === win) break;
      const hole = new Path2D();
      hole.rect(-10, -10, W.w + 20, W.h + 20);
      hole.rect(front.l, front.t, front.r - front.l, front.b - front.t);
      g.clip(hole, 'evenodd');
    }
    try {
      drawFn(win);
    } finally {
      g.restore();
    }
  }

  function ledgesOf(kind) {
    const wanted = kind === 'windows' ? W.ledges.filter((l) => l.window) : kind === 'floor' ? W.ledges.filter((l) => !l.window) : W.ledges;
    return wanted.length > 0 ? wanted : W.ledges;
  }
  function under(x, y) {
    let best = null;
    for (const l of W.ledges) if (x >= l.l - 1 && x <= l.r + 1 && l.y >= y - 0.5 && (best === null || l.y < best.y)) best = l;
    return best;
  }
  const below = (x, y = 0) => under(x, y)?.y ?? W.floor;

  /* 매 프레임 엔진이 한 걸음씩 밀어 주는 것들. 만든 순서대로 */
  const actors = [];
  const taken = []; // 이미 나눠 준 자리. 꽃이 한자리에 겹쳐 피지 않게

  /** 떨어지는 것의 공통 규칙. 받침에 닿으면 그 받침, 아니면 null */
  function drop(a, dt, gravity) {
    const from = a.y;
    a.vy += gravity * dt;
    a.y += a.vy * dt;
    if (a.vy <= 0) return null;
    let best = null;
    for (const l of W.ledges) {
      if (a.x >= l.l - 4 && a.x <= l.r + 4 && l.y >= from - 1.5 && l.y <= a.y + 0.5 && (best === null || l.y < best.y)) best = l;
    }
    if (best === null && a.y > W.h + 300) best = ledgesOf('floor')[0] ?? null;
    if (best === null) return null;
    a.hit = clamp(a.vy / 900, 0.15, 1);
    a.y = best.y;
    a.landed = clock;
    return best;
  }
  /** 창에 붙은 것의 공통 규칙. 발밑이 없어졌으면 false. 다른 창이 토막을 갈랐으면 같은 창의 이웃 토막으로 옮겨 섬 */
  function hold(a) {
    if (a.ledge === null) return false;
    a.x = a.ledge.base + a.off;
    if (a.ledge.gone !== true && a.x >= a.ledge.l - 6 && a.x <= a.ledge.r + 6) {
      a.y = a.ledge.y;
      return true;
    }
    const next = W.ledges.find((l) => l.id === a.ledge.id && a.x >= l.l - 6 && a.x <= l.r + 6);
    if (next === undefined) return false;
    a.ledge = next;
    a.y = next.y;
    return true;
  }
  const settle = (a, ledge) => {
    a.ledge = ledge;
    a.off = a.x - ledge.base;
    a.vx = 0;
    a.vy = 0;
  };
  /** 손에 잡힌 동안. 커서를 한 박자 늦게 따라가고 빠를수록 늘어남 */
  function carried(a, dt) {
    const k = 1 - Math.exp(-dt * 22);
    const [px, py] = [a.x, a.y];
    a.x += (a.held.x - a.x) * k;
    a.y += (a.held.y - a.y) * k;
    const vx = (a.x - px) / Math.max(dt, 0.001);
    a.squash = clamp(-Math.hypot(vx, (a.y - py) / Math.max(dt, 0.001)) / 3200, -0.35, 0);
    a.lean = clamp(-vx / 900, -0.9, 0.9);
    a.ledge = null;
    a.air = true;
    a.rest = false;
    a.vx = 0;
    a.vy = 0;
  }

  /** 창 위의 자리 하나. 창을 끌면 기울고 (lean), 창이 사라지면 떨어짐 */
  class Spot {
    constructor(ledge, x) {
      Object.assign(this, { x, y: ledge.y, vx: 0, vy: 0, lean: 0, hit: 0, air: false, landed: -9, held: null });
      settle(this, ledge);
    }
    step(dt) {
      this.hit = Math.max(0, this.hit - dt * 3);
      if (this.held !== null) return carried(this, dt);
      if (!this.air && !hold(this)) this.air = true;
      if (this.air) {
        this.x = clamp(this.x + this.vx * dt, 4, W.w - 4);
        const got = drop(this, dt, 2200);
        this.lean *= Math.exp(-dt * 5);
        if (got !== null) {
          settle(this, got);
          this.air = false;
        }
        return undefined;
      }
      this.lean += (clamp(-this.ledge.vbase / 700, -1, 1) - this.lean) * Math.min(1, dt * 9);
      return undefined;
    }
    toss(vx, vy) {
      Object.assign(this, { air: true, ledge: null, vx, vy });
    }
  }
  function onLedge(kind) {
    const wide = ledgesOf(kind).filter((l) => l.r - l.l > 24);
    const from = wide.length > 0 ? wide : ledgesOf(kind);
    const total = from.reduce((n, l) => n + Math.max(1, l.r - l.l), 0);
    let best = null;
    // 몇 번 뽑아 이미 준 자리에서 가장 먼 곳
    for (let tries = 0; tries < 8; tries += 1) {
      let at = rnd(total);
      let ledge = from[0];
      for (const l of from) {
        ledge = l;
        const len = Math.max(1, l.r - l.l);
        if (at <= len) break;
        at -= len;
      }
      const inset = Math.min(18, (ledge.r - ledge.l) / 4);
      const x = clamp(ledge.l + at, ledge.l + inset, ledge.r - inset);
      const gap = taken.reduce((m, s) => (s.ledge === ledge ? Math.min(m, Math.abs(s.x - x)) : m), 400);
      if (best === null || gap > best.gap) best = { ledge, x, gap };
    }
    const spot = new Spot(best.ledge, best.x);
    taken.push(spot);
    if (taken.length > 400) taken.shift();
    actors.push(spot);
    return spot;
  }

  /**
   * 걷는 몸. 창 위를 돌아다니고, 다른 창으로 뛰고, 창이 사라지면 떨어짐.
   * 읽을 것: x, y (발밑), flip, step (걸음 0 에서 1), squash, moving, air. 시킬 것: go(x), jump(vx, vy), stay(초)
   */
  class Walker {
    constructor(o) {
      const at = o.x === undefined ? onLedge(o.on) : { x: o.x, y: o.y ?? below(o.x), ledge: o.y === undefined ? under(o.x, 0) : null };
      Object.assign(this, {
        x: at.x, y: at.y, vx: 0, vy: 0, speed: o.speed ?? 42, hops: o.hop === true, leaps: o.jump !== false, kind: o.on,
        air: at.ledge === null, flip: Math.random() < 0.5, step: 0, squash: 0, lean: 0, hit: 0, landed: -9,
        target: null, rest: rnd(0.2, 1.4), moving: false, held: null, ledge: null, off: 0,
      });
      if (at.ledge !== null) settle(this, at.ledge);
    }
    go(x) {
      this.target = x;
      this.rest = 0;
    }
    stay(sec = 1) {
      this.target = null;
      this.rest = sec;
      this.moving = false;
    }
    jump(vx = 0, vy = -520) {
      Object.assign(this, { air: true, ledge: null, vx, vy, target: null });
      if (vx !== 0) this.flip = vx < 0;
    }
    toss(vx, vy) {
      this.jump(vx, vy);
    }
    /** 가까운 다른 받침으로 뜀. 갈 데가 없으면 false */
    leap() {
      const G = 1900;
      const list = ledgesOf(this.kind).filter((l) => l !== this.ledge && l.r - l.l > 60 && this.y - l.y < 420);
      for (let i = 0; i < 6 && list.length > 0; i += 1) {
        const l = pick(list);
        const run = clamp(this.x + rnd(-320, 320), l.l + 24, l.r - 24) - this.x;
        if (Math.abs(run) > 460) continue;
        const rise = this.y - l.y;
        const apex = Math.max(40, rise + 60);
        const up = Math.sqrt(2 * G * apex);
        this.jump(run / (up / G + Math.sqrt((2 * Math.max(1, apex - rise)) / G)), -up);
        return true;
      }
      return false;
    }
    move(dt) {
      this.hit = Math.max(0, this.hit - dt * 3.5);
      this.lean *= Math.exp(-dt * 8);
      if (this.held !== null) return carried(this, dt);
      if (!this.air && !hold(this)) this.air = true;
      if (this.air) return this.fly(dt);
      this.lean += clamp(-this.ledge.vbase / 2600, -0.3, 0.3);
      if (this.rest > 0) return this.idle(dt);
      return this.walk(dt);
    }
    fly(dt) {
      this.x = clamp(this.x + this.vx * dt, 8, W.w - 8);
      this.moving = false;
      this.squash = clamp(-Math.abs(this.vy) / 2600, -0.3, 0);
      const got = drop(this, dt, 1900);
      if (got === null) return;
      settle(this, got);
      this.air = false;
      this.rest = this.hops ? rnd(0.05, 0.7) : rnd(0.3, 1.2);
    }
    idle(dt) {
      this.rest -= dt;
      this.moving = false;
      this.squash = this.hit * 0.45 + wave(clock, 0.5, this.speed) * 0.02;
      if (this.rest > 0 || this.target !== null) return;
      if (this.leaps && Math.random() < 0.28 && this.leap()) return;
      const { l, r } = this.ledge;
      const inset = Math.min(16, (r - l) / 3);
      this.target = clamp(this.x + rnd(60, 260) * (Math.random() < 0.5 ? -1 : 1), l + inset, r - inset);
    }
    walk(dt) {
      if (this.target === null) {
        this.rest = rnd(0.3, 1.5);
        return;
      }
      const way = clamp(this.target, this.ledge.l + 6, this.ledge.r - 6) - this.x;
      const stride = this.speed * dt;
      if (Math.abs(way) <= Math.max(stride, this.hops ? 14 : 0.5)) {
        this.target = null;
        this.rest = rnd(0.4, 2.2);
        this.moving = false;
        return;
      }
      if (this.hops) {
        // 깡충. 한 번에 갈 수 있는 만큼만
        const { target } = this;
        this.jump(Math.sign(way) * Math.min(Math.abs(way) / 0.36, 60 + this.speed * 2.2), -340);
        this.target = target;
        return;
      }
      this.flip = way < 0;
      this.off += Math.sign(way) * stride;
      this.x += Math.sign(way) * stride;
      this.moving = true;
      this.step = (this.step + stride / 34) % 1;
      this.squash = Math.sin(this.step * TAU * 2) * 0.05 + this.hit * 0.4;
    }
  }
  function walker(o = {}) {
    const w = new Walker(o);
    actors.push({ step: (dt) => w.move(dt) });
    return w;
  }

  /**
   * 떨어지는 물건. 창 위에 떨어져 튕기고 앉음.
   * 읽을 것: x, y (바닥), turn, squash, rest (앉았나). 시킬 것: toss(vx, vy)
   */
  class Thing {
    constructor(o) {
      Object.assign(this, {
        x: o.x ?? rnd(40, W.w - 40), y: o.y ?? -40, vx: o.vx ?? 0, vy: o.vy ?? 0, g: o.g ?? 1500, bounce: clamp(o.bounce ?? 0.35, 0, 0.92),
        roll: o.roll === true, spin: o.spin ?? 0, turn: 0, squash: 0, lean: 0, hit: 0, landed: -9, rest: false, ledge: null, off: 0, held: null, hits: 0,
      });
    }
    toss(vx = 0, vy = -500) {
      Object.assign(this, { vx, vy, rest: false, ledge: null });
      if (!this.roll && this.spin === 0) this.spin = clamp(vx / 160, -7, 7);
    }
    move(dt) {
      this.hit = Math.max(0, this.hit - dt * 4);
      this.lean *= Math.exp(-dt * 6);
      if (this.held !== null) return carried(this, dt);
      this.squash = this.hit * 0.5;
      if (this.rest) {
        // 엎어진 채 앉지 않게. 가까운 쪽으로 돌아 바로 섬
        if (!this.roll) this.turn += (Math.round(this.turn / TAU) * TAU - this.turn) * Math.min(1, dt * 12);
        if (hold(this)) this.lean += clamp(-this.ledge.vbase / 2600, -0.3, 0.3);
        else Object.assign(this, { rest: false, ledge: null, vy: 0 });
        return undefined;
      }
      this.x += this.vx * dt;
      if (this.x < 6 || this.x > W.w - 6) {
        this.x = clamp(this.x, 6, W.w - 6);
        this.vx *= -0.5;
      }
      this.turn += (this.roll ? this.vx / 26 : this.spin) * dt;
      const got = drop(this, dt, this.g);
      if (got === null) return undefined;
      this.hits += 1;
      const back = this.vy * this.bounce;
      this.vx *= this.roll ? 0.9 : 0.6;
      this.spin *= 0.4;
      if (back > 90) {
        this.vy = -back;
        this.y -= 0.6;
      } else if (this.roll && Math.abs(this.vx) > 12) {
        this.vy = 0;
        this.y -= 0.1;
        this.vx *= 0.96;
      } else {
        this.rest = true;
        settle(this, got);
      }
      return undefined;
    }
  }
  function falling(o = {}) {
    const f = new Thing(o);
    actors.push({ step: (dt) => f.move(dt) });
    return f;
  }

  /**
   * 나는 것. 화면을 떠돌다 가끔 받침에 앉음.
   * 읽을 것: x, y (바닥), flip, turn, flap (날갯짓 0 에서 1), sitting. 시킬 것: to(x, y), sit(초)
   */
  class Flyer {
    constructor(o) {
      const fromHand = o.x === undefined;
      Object.assign(this, {
        x: o.x ?? W.yon.handX, y: o.y ?? (fromHand ? W.yon.handY : W.h * 0.4), vx: 0, vy: -60, speed: o.speed ?? 110, perch: clamp(o.perch ?? 0.3), kind: o.on,
        flapHz: o.flap ?? 5, flip: false, turn: 0, flap: Math.random(), squash: 0, lean: 0, hit: 0, landed: -9, sitting: false, held: null, ledge: null, off: 0, air: true, rest: 0, aim: null, fixed: null, wob: rnd(100),
      });
    }
    to(x, y) {
      this.fixed = { x, y };
      this.sitting = false;
    }
    free() {
      this.fixed = null;
      this.aim = null;
    }
    sit(sec = 3) {
      const spot = onLedge(this.kind);
      this.aim = { x: spot.x, y: spot.y, ledge: spot.ledge, sec };
      this.fixed = null;
      this.sitting = false;
    }
    toss(vx, vy) {
      Object.assign(this, { vx: vx * 0.6, vy: vy * 0.6, sitting: false, aim: null });
    }
    choose() {
      if (Math.random() < this.perch) this.sit(rnd(1.6, 5));
      else this.aim = { x: rnd(60, W.w - 60), y: rnd(W.h * 0.12, W.h * 0.72), ledge: null };
    }
    move(dt) {
      this.hit = Math.max(0, this.hit - dt * 4);
      this.lean *= Math.exp(-dt * 6);
      if (this.held !== null) {
        this.sitting = false;
        this.flap = (this.flap + dt * this.flapHz * 1.6) % 1;
        return carried(this, dt);
      }
      this.squash = this.hit * 0.4;
      if (this.sitting) {
        this.rest -= dt;
        this.turn = 0;
        if (this.rest > 0 && hold(this) && Math.abs(this.ledge.vbase) < 500) return undefined;
        Object.assign(this, { sitting: false, vy: -150, aim: null });
      }
      if (this.fixed === null && (this.aim === null || Math.hypot(this.aim.x - this.x, this.aim.y - this.y) < 26)) {
        if (this.aim?.ledge && this.aim.ledge.gone !== true) {
          settle(this, this.aim.ledge);
          Object.assign(this, { sitting: true, rest: this.aim.sec, hit: 0.5, landed: clock, aim: null });
          return undefined;
        }
        this.choose();
      }
      const goal = this.fixed ?? this.aim;
      const far = Math.hypot(goal.x - this.x, goal.y - this.y) || 1;
      const want = Math.min(this.speed, far * 2.4);
      const drift = this.speed * 0.45 * Math.min(1, far / 90);
      const ax = ((goal.x - this.x) / far) * want + noise(clock * 0.9, this.wob) * drift;
      const ay = ((goal.y - this.y) / far) * want + noise(clock * 1.1, this.wob + 40) * drift;
      const k = 1 - Math.exp(-dt * 3.2);
      this.vx += (ax - this.vx) * k;
      this.vy += (ay - this.vy) * k;
      this.x = clamp(this.x + this.vx * dt, 10, W.w - 10);
      this.y = clamp(this.y + this.vy * dt, 20, W.floor);
      if (Math.abs(this.vx) > 8) this.flip = this.vx < 0;
      this.turn = clamp(this.vy / (this.speed * 2.2), -0.5, 0.5) * (this.flip ? -1 : 1);
      this.flap = (this.flap + dt * this.flapHz * (this.vy < 0 ? 1.25 : 0.8)) % 1;
      return undefined;
    }
  }
  function flyer(o = {}) {
    const f = new Flyer(o);
    actors.push({ step: (dt) => f.move(dt) });
    return f;
  }

  /** 여럿을 시차를 두고. 돌려준 목록에는 나온 것만 들어 있고, 하나마다 age (나온 뒤 초) 와 seed (0 에서 1) 가 붙음 */
  function many(count, gap, make) {
    const n = clamp(Math.floor(count), 0, 240);
    const out = [];
    let next = 0;
    const step = () => {
      while (next < n && clock >= next * gap) {
        const it = make(next) ?? {};
        it.born = clock;
        it.age = 0;
        it.seed ??= hash(next, 7);
        out.push(it);
        next += 1;
      }
      for (const it of out) it.age = clock - it.born;
    };
    actors.push({ step });
    return out;
  }

  /* ── 쌓이는 것 ───────────────────────────────────────────
     눈, 꽃잎, 낙엽처럼 내려와 창 위에 소복이 쌓이는 더미. 높이를 창마다 6px 칸으로 들고 있어 창을 끌면 따라오고,
     커서로 쓸면 밀리고, 세게 흔들거나 창을 닫으면 쏟아져 아래 받침에 다시 쌓임 */
  const COL = 6;
  const FLECK_MAX = 420;
  class Pile {
    constructor(color, o) {
      this.color = color;
      this.dark = shade(color, 0.16);
      this.line = shade(color, 0.5);
      this.fall = clamp(Number(o.fall ?? 40) || 0, 0, 120);
      this.size = clamp(Number(o.size ?? 3.2) || 3.2, 1, 16);
      this.max = clamp(Number(o.max ?? 30) || 30, 4, 90);
      this.as = typeof o.as === 'function' ? o.as : null;
      this.flecks = [];
      this.stamps = [];
      this.heaps = new Map();
      this.owed = 0;
      this.mouse = null;
      this.dot = null;
      // 이미 내리던 것처럼 시작. 첫 송이가 닿기까지 기다리지 않게. 창 안쪽 글 위에서는 시작 안 함
      for (let i = 0; i < this.fall * 2.5; i += 1) {
        const x = rnd(W.w);
        this.drop(x, rnd(-60, Math.min(W.h * 0.55, below(x) - 10)));
      }
    }
    drop(x, y) {
      const r = this.size * rnd(0.7, 1.3);
      this.throw({ x, y, r, vx: rnd(-8, 8), vy: 46 + r * rnd(8, 15), g: 0, sway: rnd(8, 26), hz: rnd(0.8, 2), amount: r * r * 5 });
    }
    throw(f) {
      if (this.flecks.length >= FLECK_MAX) return;
      this.flecks.push({ sway: 0, hz: 1, p: rnd(TAU), turn: rnd(TAU), spin: rnd(-2.4, 2.4), g: 900, ...f });
    }
    /** 덩어리로 쏟음. amount 는 넓이 (px²) */
    spill(x, y, amount, vx = 0) {
      const n = clamp(Math.ceil(amount / 160), 1, 5);
      for (let i = 0; i < n; i += 1) {
        this.throw({ x: x + rnd(-6, 6), y: y - rnd(2, 10), r: clamp(Math.sqrt(amount / n / 4), 2, 9), vx: vx * rnd(0.5, 1.1) + rnd(-30, 30), vy: rnd(-120, 10), amount: amount / n });
      }
    }
    heap(l) {
      const win = l.window ? W.windows.find((w) => w.id === l.id) : undefined;
      const width = win === undefined ? Math.max(l.r - l.base, l.window ? 0 : W.w) : win.r - win.l;
      const n = Math.max(3, Math.ceil(width / COL) + 1);
      const old = this.heaps.get(l.id);
      if (old !== undefined && Math.abs(old.cols.length - n) < 2) return old;
      const cols = new Float32Array(n);
      if (old !== undefined) cols.set(old.cols.subarray(0, Math.min(n, old.cols.length)));
      const made = { cols, base: l.base, y: l.y, window: l.window };
      this.heaps.set(l.id, made);
      return made;
    }
    /** 그 칸에 쌓일 수 있는 높이. 끝은 둥글게, 위는 울퉁불퉁하게 */
    cap(h, i) {
      const edge = h.window ? Math.min(i, h.cols.length - 1 - i) * COL : 99;
      return Math.min(this.max * (0.82 + 0.3 * noise(i * 0.09, h.cols.length)), 2 + edge * 0.9);
    }
    put(l, x, amount) {
      const h = this.heap(l);
      const i = Math.round((x - l.base) / COL);
      for (const [at, share] of [[i - 1, 0.25], [i, 0.5], [i + 1, 0.25]]) {
        const to = clamp(at, 0, h.cols.length - 1);
        h.cols[to] = Math.min(Math.max(this.cap(h, to), h.cols[to]), h.cols[to] + (amount * share) / COL);
      }
    }
    /** 여기서 가장 가까운 아래 받침과 그 위에 쌓인 높이 */
    under(x, y) {
      const l = under(x, y);
      const h = l === null ? undefined : this.heaps.get(l.id);
      return { l, high: h === undefined ? 0 : (h.cols[clamp(Math.round((x - l.base) / COL), 0, h.cols.length - 1)] ?? 0) };
    }
    top(x, y = 0) {
      const { l, high } = this.under(x, y);
      return l === null ? W.floor : l.y - high;
    }
    add(x, y, amount = 60) {
      const l = under(x, y - 2);
      if (l !== null) this.put(l, x, clamp(amount, 0, 4000));
    }
    dig(x, y, wide = 16) {
      const l = under(x, y - 12);
      const h = l === null ? undefined : this.heaps.get(l.id);
      if (h === undefined) return;
      const mid = (x - l.base) / COL;
      const half = Math.max(1, wide / 2 / COL);
      for (let i = Math.max(0, Math.floor(mid - half)); i <= Math.min(h.cols.length - 1, Math.ceil(mid + half)); i += 1) h.cols[i] *= 0.35;
    }
    step(dt) {
      this.owed += this.fall * dt;
      while (this.owed >= 1) {
        this.owed -= 1;
        // 끝나기 직전에는 더 안 내림
        if (!(W.left < 2)) this.drop(rnd(-20, W.w + 20), -10);
      }
      for (let i = this.flecks.length - 1; i >= 0; i -= 1) {
        const f = this.flecks[i];
        const from = f.y;
        f.vy += f.g * dt;
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(clock * f.hz + f.p) * f.sway) * dt;
        f.turn += f.spin * dt;
        const { l, high } = this.under(f.x, from);
        if (l !== null && f.vy > 0 && f.y >= l.y - high) {
          this.put(l, f.x, f.amount);
          if (this.as !== null) {
            this.stamps.push({ id: l.id, off: f.x - l.base, k: rnd(0.55, 1), turn: f.turn, size: rnd(0.8, 1.1) });
            if (this.stamps.length > 170) this.stamps.shift();
          }
        } else if (l !== null || f.y < W.h + 40) continue;
        this.flecks.splice(i, 1);
      }
      this.sweep(dt);
      const here = new Set();
      for (const l of W.ledges) {
        const h = this.heaps.get(l.id);
        if (h === undefined || here.has(l.id)) continue;
        here.add(l.id);
        [h.base, h.y] = [l.base, l.y];
        this.slide(h, dt);
        // 창을 세게 끌면 털려 나감
        const push = Math.abs(l.vbase) + Math.abs(l.vy);
        if (l.window && push > 420) this.shake(h, Math.min(1, push / 1400), -l.vbase * 0.35, dt);
      }
      for (const [id, h] of this.heaps) {
        if (here.has(id) || W.windows.some((w) => w.id === id)) continue;
        // 창이 닫힘. 있던 자리에서 통째로 쏟아짐
        for (let i = 1; i < h.cols.length; i += 4) {
          const amount = (h.cols[i - 1] + h.cols[i] + (h.cols[i + 1] ?? 0) + (h.cols[i + 2] ?? 0)) * COL;
          if (amount > 24) this.spill(h.base + i * COL, h.y, amount);
        }
        this.heaps.delete(id);
        this.stamps = this.stamps.filter((s) => s.id !== id);
      }
      if (W.left < 2.2) for (const h of this.heaps.values()) for (let i = 0; i < h.cols.length; i += 1) h.cols[i] *= Math.exp(-dt * 1.6);
    }
    /** 가파르면 옆으로 흘러내림 */
    slide(h, dt) {
      const k = Math.min(0.45, dt * 9);
      const { cols } = h;
      for (let i = 1; i < cols.length; i += 1) {
        const d = cols[i - 1] - cols[i];
        if (Math.abs(d) < 2.6) continue;
        const move = (d - Math.sign(d) * 2.6) * k * 0.5;
        cols[i - 1] -= move;
        cols[i] += move;
      }
    }
    shake(h, hard, vx, dt) {
      for (let n = 0; n < 4; n += 1) {
        const i = Math.floor(rnd(h.cols.length));
        const amount = h.cols[i] * COL * 3;
        if (amount < 30) continue;
        for (let j = Math.max(0, i - 2); j <= Math.min(h.cols.length - 1, i + 2); j += 1) h.cols[j] *= 1 - 0.5 * hard;
        this.spill(h.base + i * COL, h.y - h.cols[i], amount * hard, vx);
      }
      for (let i = 0; i < h.cols.length; i += 1) h.cols[i] *= Math.exp(-dt * 0.8 * hard);
    }
    /** 커서가 지나가면 그쪽으로 밀림. 끝에 닿으면 떨어짐 */
    sweep(dt) {
      const m = W.mouse;
      const was = this.mouse;
      this.mouse = { x: m.x, y: m.y };
      if (was === null || dt <= 0) return;
      const vx = clamp((m.x - was.x) / dt, -2600, 2600);
      if (Math.abs(vx) < 30) return;
      const [a, b] = [Math.min(was.x, m.x) - 9, Math.max(was.x, m.x) + 9];
      for (const l of W.ledges) {
        const h = this.heaps.get(l.id);
        if (h === undefined || b < l.l || a > l.r || m.y > l.y + 16 || m.y < l.y - this.max - 26) continue;
        const [i0, i1] = [Math.max(0, Math.floor((a - l.base) / COL)), Math.min(h.cols.length - 1, Math.ceil((b - l.base) / COL))];
        let moved = 0;
        for (let i = i0; i <= i1; i += 1) {
          // 커서가 지나간 높이 위쪽만 깎임
          const keep = Math.min(h.cols[i], Math.max(0, l.y - m.y - 4));
          moved += h.cols[i] - keep;
          h.cols[i] = keep;
        }
        if (moved < 1) continue;
        const front = vx > 0 ? i1 + 2 : i0 - 2;
        if (rnd() < 0.5) puff(m.x, l.y - 6, this.color, 1, 'dust');
        if (front < 0 || front >= h.cols.length || rnd() < 0.3) this.spill(l.base + front * COL, l.y - 6, moved * COL, vx * 0.35);
        else this.put(l, l.base + front * COL, moved * COL);
      }
    }
    draw() {
      for (const l of W.ledges) this.drawHeap(l);
      const dot = this.as === null ? (this.dot ??= this.sprite()) : null;
      for (const f of this.flecks) {
        if (dot === null) this.as(f.x, f.y, { size: clamp(f.r / 6, 0.45, 1.2), turn: f.turn });
        else g.drawImage(dot, f.x - f.r - 1, f.y - f.r - 1, f.r * 2 + 2, f.r * 2 + 2);
      }
    }
    sprite() {
      const s = new OffscreenCanvas(40, 40);
      const c = s.getContext('2d');
      c.fillStyle = fade(this.line, 0.35);
      c.beginPath();
      c.arc(20, 20, 19, 0, 7);
      c.fill();
      c.fillStyle = this.color;
      c.beginPath();
      c.arc(20, 19, 16.5, 0, 7);
      c.fill();
      return s;
    }
    drawHeap(l) {
      const h = this.heaps.get(l.id);
      if (h === undefined) return;
      const i0 = Math.max(0, Math.round((l.l - l.base) / COL));
      const i1 = Math.min(h.cols.length - 1, Math.round((l.r - l.base) / COL));
      if (i1 - i0 < 2) return;
      // 소복해 보이게 이웃과 섞어 매끈하게 하고, 창의 진짜 끝은 둥글게 말아 줌 (다른 창에 가려 끊긴 쪽은 그대로)
      const tops = [];
      let high = 0;
      const last = h.cols.length - 1;
      for (let i = i0; i <= i1; i += 1) {
        const c = (k) => h.cols[clamp(i + k, 0, last)];
        const end = h.window ? Math.min(1, (Math.min(i, last - i) * COL) / 20) : 1;
        const y = (c(0) * 4 + (c(-1) + c(1)) * 3 + (c(-2) + c(2)) * 2 + c(-3) + c(3)) / 16;
        tops.push(y * Math.sqrt(1 - (1 - end) ** 2));
        high = Math.max(high, y);
      }
      if (high < 0.8) return;
      // 쓸어 낸 자리에서 끊어 덩어리마다 따로. 한 번에 그리면 빈 자리에 실선이 남음
      for (let k = 0; k < tops.length; k += 1) {
        if (tops[k] < 0.9) continue;
        const from = Math.max(0, k - 1);
        while (k < tops.length && tops[k] >= 0.9) k += 1;
        const to = Math.min(tops.length - 1, k);
        if (to - from >= 2) this.drawMound(l, tops, i0, from, to);
      }
      for (const s of this.stamps) {
        const x = l.base + s.off;
        if (s.id !== l.id || x < l.l || x > l.r) continue;
        const k = h.cols[clamp(Math.round(s.off / COL), 0, h.cols.length - 1)];
        if (k > 2) this.as(x, l.y - k * s.k, { size: s.size, turn: s.turn });
      }
    }
    /** 덩어리 하나. 흰 바깥선, 먹선, 그늘, 몸 순서 */
    drawMound(l, tops, i0, from, to) {
      const X = (k) => clamp(l.base + (i0 + k) * COL, l.l, l.r);
      const crest = () => {
        g.beginPath();
        g.moveTo(X(from), l.y + 1);
        g.lineTo(X(from), l.y - tops[from]);
        for (let k = from + 1; k < to; k += 1) g.quadraticCurveTo(X(k), l.y - tops[k], (X(k) + X(k + 1)) / 2, l.y - (tops[k] + tops[k + 1]) / 2);
        g.lineTo(X(to), l.y - tops[to]);
        g.lineTo(X(to), l.y + 1);
      };
      const back = (low) => {
        for (let k = to; k > from; k -= 1) {
          const [a, b] = [low(k), low(k - 1)];
          g.quadraticCurveTo(X(k), a, (X(k) + X(k - 1)) / 2, (a + b) / 2);
        }
        g.closePath();
      };
      let high = 0;
      for (let k = from; k <= to; k += 1) high = Math.max(high, tops[k]);
      const deep = Math.min(1, high / 8);
      g.save();
      g.lineJoin = 'round';
      crest();
      // 창 앞으로 살짝 늘어진 아랫단
      back((k) => l.y + 1 + Math.min(10, tops[k] * 0.42) * clamp(0.3 + 0.9 * noise((i0 + k) * 0.16, 9)));
      g.strokeStyle = '#fff';
      g.lineWidth = 5.4 * deep;
      g.stroke();
      g.strokeStyle = this.line;
      g.lineWidth = 2.4 * deep;
      g.stroke();
      g.fillStyle = this.dark;
      g.fill();
      crest();
      back((k) => l.y - tops[k] * (0.3 + 0.16 * noise((i0 + k) * 0.13, 4)));
      g.fillStyle = this.color;
      g.fill();
      g.restore();
    }
  }
  function pile(color = '#ffffff', o = {}) {
    if (typeof color === 'object') [color, o] = [color.color ?? '#ffffff', color];
    const p = new Pile(color, o ?? {});
    actors.push(p);
    return p;
  }

  /* ── 손으로 만지기 ───────────────────────────────────────
     poke 로 알려 준 것들은 눌리면 반응하고, 몸이 있는 것 (walker, falling, flyer, 자리) 은 집어서 던질 수 있음.
     목록의 하나는 몸 그 자체이거나, 속성 가운데 하나에 몸을 담은 것 */
  const pokes = [];
  function poke(list, r, fn) {
    if (typeof r === 'function') [r, fn] = [26, r];
    pokes.push({ list: Array.isArray(list) ? list : [list], r: clamp(Number(r) || 26, 8, 120), fn: typeof fn === 'function' ? fn : () => {} });
  }
  const isBody = (v) => v instanceof Walker || v instanceof Thing || v instanceof Flyer || v instanceof Spot;
  function bodyOf(it) {
    if (it === null || typeof it !== 'object') return null;
    if (isBody(it)) return it;
    for (const v of Object.values(it)) if (isBody(v)) return v;
    return Number.isFinite(it.x) && Number.isFinite(it.y) ? it : null;
  }
  const HOT_MAX = 48;
  function hotSpots() {
    const out = [];
    for (const { list, r } of pokes) {
      for (const it of list) {
        const p = bodyOf(it);
        if (p !== null && it.gone !== true && out.length < HOT_MAX) out.push([p.x, p.y - r * 0.8, r]);
      }
    }
    for (const h of def?.hot?.() ?? []) {
      if (Array.isArray(h) && Number.isFinite(h[0]) && Number.isFinite(h[1]) && out.length < HOT_MAX) out.push([h[0], h[1], clamp(h[2] ?? 30, 8, 120)]);
    }
    return out;
  }
  function nearest(x, y) {
    let best = null;
    let bestFar = Infinity;
    for (const { list, r, fn } of pokes) {
      for (const it of list) {
        const p = bodyOf(it);
        if (p === null || it.gone === true) continue;
        const far = Math.hypot(p.x - x, p.y - r * 0.8 - y);
        if (far < r * 1.3 && far < bestFar) [best, bestFar] = [{ it, p, r, fn }, far];
      }
    }
    return best;
  }
  let hand = null; // 지금 집고 있는 것
  function press(x, y) {
    const got = nearest(x, y);
    hand = got === null ? null : { ...got, dx: got.p.x - x, dy: got.p.y - y, moved: false };
  }
  function drag(x, y) {
    if (hand === null || !isBody(hand.p)) return;
    hand.moved = true;
    hand.p.held = { x: x + hand.dx, y: y + hand.dy };
  }
  function release(x, y, vx, vy) {
    const got = hand;
    hand = null;
    if (got?.moved) {
      got.p.held = null;
      got.p.toss?.(clamp(vx, -2200, 2200), clamp(vy, -2200, 1200));
      return;
    }
    if (got !== null) {
      if (isBody(got.p)) got.p.hit = 1; // 아무 반응을 안 적었어도 눌리는 맛은 나게
      got.fn(got.it);
    }
    def?.touch?.(x, y);
  }

  /* ── 바깥에 부탁하는 것 ─────────────────────────────── */
  function say(text) {
    if (quiet || said >= 3) return;
    said += 1;
    post({ kind: 'say', text: String(text).slice(0, 80) });
  }
  const ACTS = new Set(['dance', 'sit', 'startle', 'cast', 'rest']);
  function act(name) {
    if (quiet || acted >= 12 || !ACTS.has(name)) return;
    acted += 1;
    post({ kind: 'act', name });
  }
  let wantTempo = 1;
  let toldTempo = 1;
  /** 부탁만 적어 둠. 매 장마다 불러도 바깥에는 여섯 장에 한 번만 감 */
  function tempo(k) {
    wantTempo = clamp(Number(k) || 1, 0.25, 2.5);
  }

  /* ── 돌리기 ─────────────────────────────────────────── */
  const names = {
    rnd, pick, clamp, lerp, wave, soft, pop, bounce, noise, mix, fade, shade,
    toy, sketch, glow, spark, puff, inside, onLedge, below, walker, falling, flyer, many, pile, poke, say, act, tempo,
  };
  let source = null;
  function begin() {
    def = null;
    clock = 0;
    for (const list of [actors, pokes, taken, bits]) list.length = 0;
    source();
    if (def === null || typeof def.draw !== 'function') throw new Error('spell({ draw }) 를 부르지 않았다');
    def.begin?.();
  }
  function tick(dt) {
    clock += dt;
    easeWorld(dt);
    for (const a of actors) a.step(dt);
  }
  function paint(dt) {
    def.draw(clock, dt);
    g.globalAlpha = 1;
    drawBits(dt);
  }
  const total = () => {
    const s = Number(def.seconds);
    return s > 0 ? clamp(s, 4, 180) : Infinity;
  };
  function clear(k) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(k, 0, 0, k, 0, 0);
  }
  function broke(where, e) {
    post({ kind: 'broke', where, at: Math.round(clock * 10) / 10, message: String(e?.message ?? e).slice(0, 300), stack: String(e?.stack ?? '').slice(0, 900) });
  }

  /**
   * 연습. 사람 눈에 띄기 전에 안 보이는 막에서 끝까지 빨리 돌려 봄.
   *
   * 창이 움직이고 사라지는 일, 만지고 던지는 일까지 겪게 해서 도중에 멈출 마법을 미리 가려냄.
   * 제일 볼만한 때를 그림으로 남김
   */
  async function rehearse() {
    quiet = true;
    dpr = 1;
    canvas = new OffscreenCanvas(Math.round(W.w), Math.round(W.h));
    g = canvas.getContext('2d', { willReadFrequently: true });
    const small = new OffscreenCanvas(96, 54).getContext('2d', { willReadFrequently: true });
    let first = null;
    let best = 0;
    let picture = null;
    let cost = 0;
    let frames = 0;
    try {
      begin();
      const len = Math.min(total(), 24);
      const dt = 1 / 15;
      const spare = W.ledges.find((l) => l.window);
      for (let t = 0; t < len; t += dt) {
        W.left = Math.max(0, len - t);
        tick(dt);
        clear(1);
        const from = performance.now();
        paint(dt);
        cost += performance.now() - from;
        frames += 1;
        if (frames % 8 === 0) {
          small.clearRect(0, 0, 96, 54);
          small.drawImage(canvas, 0, 0, 96, 54);
          const px = small.getImageData(0, 0, 96, 54).data;
          let n = 0;
          for (let i = 3; i < px.length; i += 4) if (px[i] > 12) n += 1;
          if (n > 0 && first === null) first = clock;
          if (n > best * 1.12 && t < len * 0.8) {
            best = n;
            picture = closeUp(px);
          }
        }
        if (frames % 40 === 0) {
          for (const h of hotSpots().slice(0, 3)) {
            press(h[0], h[1]);
            release(h[0], h[1], 0, 0);
          }
        }
        if (frames % 70 === 0) {
          for (const h of hotSpots().slice(0, 1)) {
            press(h[0], h[1]);
            drag(h[0] + 60, h[1] - 90);
            release(h[0] + 60, h[1] - 90, 500, -600);
          }
        }
        if (spare !== undefined && Math.abs(t - len * 0.5) < dt / 2) spare.to = { ...spare.to, l: spare.to.l + 160, r: spare.to.r + 160, base: spare.to.base + 160, y: spare.to.y + 40 };
        if (spare !== undefined && Math.abs(t - len * 0.82) < dt / 2) {
          spare.gone = true;
          W.ledges = W.ledges.filter((l) => l !== spare);
        }
        if (cost > 5000) throw new Error(`너무 무겁다. 한 장 그리는 데 ${(cost / frames).toFixed(0)}ms`);
      }
    } catch (e) {
      broke(clock === 0 ? 'begin' : 'draw', e);
      return;
    }
    if (first === null) {
      broke('blank', new Error('끝까지 돌려도 아무것도 안 그려졌다'));
      return;
    }
    const blob = await picture.convertToBlob({ type: 'image/webp', quality: 0.86 });
    const buffer = await blob.arrayBuffer();
    post({ kind: 'rehearsed', first: Math.round(first * 10) / 10, avg: cost / frames, seconds: Number.isFinite(total()) ? total() : 0, picture: buffer }, [buffer]);
  }
  /** 가장 빽빽한 칸 (화면 가로의 3분의 1) 을 찾아 그 자리만 떠 둠 */
  function closeUp(px) {
    let at = { x: 0, y: 0 };
    let score = 0;
    for (let y = 0; y <= 36; y += 3) {
      for (let x = 0; x <= 64; x += 4) {
        let n = 0;
        for (let j = y; j < y + 18; j += 1) for (let i = x; i < x + 32; i += 1) if (px[(j * 96 + i) * 4 + 3] > 12) n += 1;
        if (n > score) [at, score] = [{ x, y }, n];
      }
    }
    // 그린 것이 가운데 오게. 창에 앉은 것이 많아 아래를 조금 더 남김
    let [sx, sy] = [0, 0];
    for (let j = at.y; j < at.y + 18; j += 1) for (let i = at.x; i < at.x + 32; i += 1) if (px[(j * 96 + i) * 4 + 3] > 12) [sx, sy] = [sx + i, sy + j];
    at = { x: clamp(sx / score - 15.5, 0, 64), y: clamp(sy / score - 7, 0, 36) };
    const s = new OffscreenCanvas(360, 203);
    const c = s.getContext('2d');
    c.scale(1080 / W.w, 609 / W.h);
    c.translate((-at.x / 96) * W.w, (-at.y / 54) * W.h);
    // 창 위에 앉은 것이 허공에 뜬 것처럼 안 보이게 창의 자리만
    for (const w of [...W.windows].reverse()) {
      c.fillStyle = '#2f3750';
      c.beginPath();
      c.roundRect(w.l, w.t, w.r - w.l, w.b - w.t, 9);
      c.fill();
      c.fillStyle = '#414b69';
      c.beginPath();
      c.roundRect(w.l, w.t, w.r - w.l, Math.min(32, w.b - w.t), [9, 9, 0, 0]);
      c.fill();
    }
    c.drawImage(canvas, 0, 0);
    return s;
  }

  let last = 0;
  let stopAt = null;
  let ended = false;
  let frames = 0;
  let cost = 0;
  function finish() {
    ended = true;
    clear(1);
  }
  function frame(now) {
    if (ended) return;
    nextFrame(frame);
    const dt = clamp((now - last) / 1000, 0.001, 0.05);
    last = now;
    const from = performance.now();
    try {
      tick(dt);
      clear(dpr * quality);
      W.left = Math.max(0, total() - clock);
      if (stopAt === null && W.left < 1.1) stopAt = clock;
      const life = stopAt === null ? 1 : clamp(1 - (clock - stopAt) / 1.1);
      // 막 전체를 흐리게. 그리는 쪽의 투명도를 건드리지 않게 막의 투명도로
      paint(dt);
      if (life < 1) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = 'destination-in';
        g.fillStyle = `rgba(0,0,0,${soft(life)})`;
        g.fillRect(0, 0, canvas.width, canvas.height);
      }
      if (life <= 0) {
        finish();
        post({ kind: 'done', frames });
        return;
      }
    } catch (e) {
      try {
        finish();
      } catch { /* 막이 이미 없음 */ }
      broke('draw', e);
      return;
    }
    frames += 1;
    cost += performance.now() - from;
    if (frames % 6 === 0 && Math.abs(wantTempo - toldTempo) > 0.01) {
      toldTempo = wantTempo;
      post({ kind: 'tempo', k: toldTempo });
    }
    if (frames % 10 === 0) post({ kind: 'alive', frames, hot: stopAt === null ? hotSpots() : [] });
    if (frames % 40 !== 0) return;
    const avg = cost / 40;
    cost = 0;
    if (avg <= 13 || quality <= 0.5) return;
    quality = Math.max(0.5, quality * 0.75);
    canvas.width = Math.round(W.w * dpr * quality);
    canvas.height = Math.round(W.h * dpr * quality);
  }

  Object.assign(self, names, { W, spell: (d) => { def = d; }, __spell: (fn) => { source = fn; } });
  const hears = {
    rehearse(data) {
      takeWorld(data.world);
      void rehearse();
    },
    cast(data) {
      canvas = data.canvas;
      dpr = clamp(data.dpr ?? 1, 0.5, 2);
      takeWorld(data.world);
      canvas.width = Math.round(W.w * dpr);
      canvas.height = Math.round(W.h * dpr);
      g = canvas.getContext('2d');
      try {
        begin();
      } catch (e) {
        broke('begin', e);
        return;
      }
      last = performance.now();
      nextFrame(frame);
    },
    world(data) {
      const { w, h } = W;
      takeWorld(data.world);
      if (canvas === null || (W.w === w && W.h === h)) return;
      canvas.width = Math.round(W.w * dpr * quality);
      canvas.height = Math.round(W.h * dpr * quality);
    },
    grab: (data) => press(data.x, data.y),
    drag: (data) => drag(data.x, data.y),
    drop: (data) => release(data.x, data.y, data.vx ?? 0, data.vy ?? 0),
    stop() {
      stopAt ??= clock;
    },
    ping: () => post({ kind: 'pong' }),
  };
  // 마법 코드가 지어낸 신호는 안 받음. 멎었으면서 살아 있다고 대답할 수 있음
  self.addEventListener('message', ({ data, isTrusted }) => {
    if (!isTrusted) return;
    try {
      hears[data?.kind]?.(data);
    } catch (e) {
      ended = true;
      broke('touch', e);
    }
  });
  /* 메모리와 그래픽 카드를 혼자 다 쓰지 못하게. 큰 막과 배열은 모두 합쳐 ROOM 까지, 그림은 2d 로만.
     3D 로 그리는 길은 얘 몸을 그리는 프로세스까지 멈춰 세울 수 있음 */
  const ROOM = 256 * 1024 * 1024;
  let used = 0;
  const freed = new FinalizationRegistry((held) => { used -= held.bytes; });
  const taking = new WeakMap(); // 막이나 버퍼 -> 차지한 크기
  function take(bytes) {
    if (!(used + bytes <= ROOM)) throw new RangeError('메모리를 너무 많이 쓴다. 막과 큰 배열은 맨 위에서 한 번만 만든다');
  }
  function keep(thing, bytes) {
    const held = taking.get(thing) ?? { bytes: 0 };
    if (!taking.has(thing)) {
      taking.set(thing, held);
      freed.register(thing, held);
    }
    used += bytes - held.bytes;
    held.bytes = bytes;
    return thing;
  }
  const { width: wide, height: tall } = Object.getOwnPropertyDescriptors(OffscreenCanvas.prototype);
  for (const [name, side, other] of [['width', wide, tall], ['height', tall, wide]]) {
    Object.defineProperty(OffscreenCanvas.prototype, name, {
      configurable: false, enumerable: true, get: side.get,
      set(v) {
        const bytes = Math.max(0, Number(v) || 0) * other.get.call(this) * 4;
        take(bytes - (taking.get(this)?.bytes ?? 0));
        side.set.call(this, v);
        keep(this, bytes);
      },
    });
  }
  const paper = OffscreenCanvas.prototype.getContext;
  Object.defineProperty(OffscreenCanvas.prototype, 'getContext', { value(kind, o) { return kind === '2d' ? paper.call(this, kind, o) : null; }, configurable: false, writable: false });
  const limited = (Made, bytesOf) => new Proxy(Made, {
    construct(target, args, as) {
      const bytes = bytesOf(args);
      take(bytes);
      const made = Reflect.construct(target, args, as);
      if (bytes > 0) keep(made.buffer ?? made, bytes);
      return made;
    },
  });
  const count = (v) => (typeof v === 'number' && v > 0 ? v : 0);
  const bounded = { OffscreenCanvas: limited(OffscreenCanvas, ([w, h]) => count(w) * count(h) * 4), ArrayBuffer: limited(ArrayBuffer, ([n]) => count(n)), SharedArrayBuffer: undefined };
  for (const Made of [Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array, BigInt64Array, BigUint64Array]) {
    bounded[Made.name] = limited(Made, ([n]) => count(typeof n === 'number' ? n : Array.isArray(n) ? n.length : 0) * Made.BYTES_PER_ELEMENT);
  }
  for (const [k, value] of Object.entries(bounded)) Object.defineProperty(self, k, { value, configurable: false, writable: false });
  for (const Made of [OffscreenCanvas, ArrayBuffer]) Object.defineProperty(Made.prototype, 'constructor', { value: bounded[Made.name], configurable: false, writable: false });
  try {
    Object.defineProperty(Object.getPrototypeOf(self.navigator), 'gpu', { value: undefined, configurable: false, writable: false });
  } catch { /* 못 바꾸는 브라우저. 막에 그릴 길은 위에서 이미 없음 */ }

  /* 바깥으로 나가는 길을 막음. 진짜 벽은 액자의 규칙 (connect-src 없음) 이고 이것은 한 겹 더 */
  for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebTransport', 'EventSource', 'importScripts', 'Worker', 'indexedDB', 'caches', 'BroadcastChannel', 'postMessage', 'close', 'chrome']) {
    try {
      Object.defineProperty(self, k, { value: undefined, configurable: false, writable: false });
    } catch { /* 이미 없음 */ }
  }
})();
