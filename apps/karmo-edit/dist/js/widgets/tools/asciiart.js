"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // ../../packages/badapple/dist/format.js
  var MAGIC = 826425666;
  var KEY = 0;
  var DELTA = 1;
  var FLAG_LEVELS = 1 << 0;
  var FLAG_COLORS = 1 << 1;
  var PLANE_KEY = 0;
  var PLANE_DELTA = 1;
  var PLANE_SAME = 2;
  function pushVarint(out, value) {
    let v = value >>> 0;
    while (v >= 128) {
      out.push(v & 127 | 128);
      v >>>= 7;
    }
    out.push(v);
  }
  var Reader = class {
    constructor(bytes) {
      __publicField(this, "bytes");
      __publicField(this, "pos", 0);
      this.bytes = bytes;
    }
    get offset() {
      return this.pos;
    }
    seek(offset) {
      this.pos = offset;
    }
    u8() {
      const v = this.bytes[this.pos];
      if (v === void 0)
        throw new Error("bab: \uD30C\uC77C\uC774 \uC911\uAC04\uC5D0 \uB04A\uACBC\uB2E4");
      this.pos += 1;
      return v;
    }
    varint() {
      let result = 0;
      let shift = 0;
      for (; ; ) {
        const byte = this.u8();
        result |= (byte & 127) << shift;
        if ((byte & 128) === 0)
          return result >>> 0;
        shift += 7;
        if (shift > 35)
          throw new Error("bab: \uC22B\uC790\uAC00 \uB108\uBB34 \uAE38\uB2E4. \uD30C\uC77C\uC774 \uAE68\uC84C\uB2E4");
      }
    }
  };
  function rle(frame, out) {
    let expect = 0;
    let run = 0;
    for (let i = 0; i < frame.length; i++) {
      const on = frame[i] ? 1 : 0;
      if (on === expect) {
        run += 1;
      } else {
        pushVarint(out, run);
        expect = on;
        run = 1;
      }
    }
    pushVarint(out, run);
  }
  function channelOf(plane, ch, cells) {
    const out = new Uint8Array(cells);
    for (let c = 0; c < cells; c++)
      out[c] = plane[c * 3 + ch] ?? 0;
    return out;
  }
  function xor(prev, next) {
    const diff = new Uint8Array(next.length);
    for (let i = 0; i < next.length; i++)
      diff[i] = (prev[i] ?? 0) ^ (next[i] ?? 0);
    return diff;
  }
  function encodePlane(plane, prev, forceKey) {
    const asKey = [];
    rleBytes(plane, 0, plane.length, asKey);
    if (forceKey || !prev)
      return [PLANE_KEY, ...asKey];
    let same = true;
    for (let i2 = 0; i2 < plane.length; i2++) {
      if (plane[i2] !== prev[i2]) {
        same = false;
        break;
      }
    }
    if (same)
      return [PLANE_SAME];
    const asDelta = [];
    let i = 0;
    while (i < plane.length) {
      let skip = 0;
      while (i + skip < plane.length && plane[i + skip] === prev[i + skip])
        skip += 1;
      if (i + skip >= plane.length)
        break;
      let run = 0;
      while (i + skip + run < plane.length && plane[i + skip + run] !== prev[i + skip + run])
        run += 1;
      pushVarint(asDelta, skip);
      pushVarint(asDelta, run);
      rleBytes(plane, i + skip, i + skip + run, asDelta);
      i += skip + run;
    }
    return asDelta.length + 1 < asKey.length ? [PLANE_DELTA, ...asDelta] : [PLANE_KEY, ...asKey];
  }
  function rleBytes(plane, from, to, out) {
    let i = from;
    while (i < to) {
      const value = plane[i] ?? 0;
      let run = 1;
      while (i + run < to && plane[i + run] === value)
        run += 1;
      pushVarint(out, run);
      out.push(value);
      i += run;
    }
  }
  function unrleBytes(reader, from, to, into) {
    let pos = from;
    while (pos < to) {
      const run = reader.varint();
      const value = reader.u8();
      if (run <= 0)
        throw new Error("bab: \uD3C9\uBA74 \uAD6C\uAC04\uC774 0 \uC774\uB2E4. \uD30C\uC77C\uC774 \uAE68\uC84C\uB2E4");
      if (pos + run > to)
        throw new Error("bab: \uD3C9\uBA74 \uAD6C\uAC04\uC774 \uB118\uCCE4\uB2E4. \uD30C\uC77C\uC774 \uAE68\uC84C\uB2E4");
      into.fill(value, pos, pos + run);
      pos += run;
    }
  }
  function decodePlane(reader, end, into) {
    const mode = reader.u8();
    if (mode === PLANE_SAME)
      return;
    if (mode === PLANE_KEY) {
      unrleBytes(reader, 0, into.length, into);
      return;
    }
    if (mode !== PLANE_DELTA)
      throw new Error("bab: \uBAA8\uB974\uB294 \uD3C9\uBA74 \uBC29\uC2DD\uC774\uB2E4");
    let pos = 0;
    while (reader.offset < end && pos < into.length) {
      const skip = reader.varint();
      const run = reader.varint();
      pos += skip;
      if (pos + run > into.length)
        throw new Error("bab: \uD3C9\uBA74 \uAD6C\uAC04\uC774 \uD504\uB808\uC784\uC744 \uB118\uCE5C\uB2E4");
      unrleBytes(reader, pos, pos + run, into);
      pos += run;
    }
  }
  function encode(frames, meta, options = {}) {
    const keyframeInterval = Math.max(1, options.keyframeInterval ?? 60);
    const cells = meta.width * meta.height;
    if (cells <= 0)
      throw new Error("bab: \uD06C\uAE30\uAC00 0 \uC774\uB2E4");
    const levels = options.levels && options.levels.length === frames.length ? options.levels : null;
    const colors = options.colors && options.colors.length === frames.length ? options.colors : null;
    const flags = (levels ? FLAG_LEVELS : 0) | (colors ? FLAG_COLORS : 0);
    const header = new Uint8Array(16);
    const view = new DataView(header.buffer);
    view.setUint32(0, MAGIC, true);
    view.setUint16(4, meta.width, true);
    view.setUint16(6, meta.height, true);
    view.setUint16(8, Math.round(meta.fps * 10), true);
    view.setUint32(10, frames.length, true);
    view.setUint16(14, flags, true);
    const body = [];
    let prev = null;
    let prevLevel = null;
    let prevColor = null;
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      if (!frame || frame.length !== cells)
        throw new Error(`bab: ${i} \uBC88\uC9F8 \uD504\uB808\uC784 \uD06C\uAE30\uAC00 \uC548 \uB9DE\uB294\uB2E4`);
      const asKey = [];
      rle(frame, asKey);
      let chosen = asKey;
      let kind = KEY;
      if (prev && i % keyframeInterval !== 0) {
        const asDelta = [];
        rle(xor(prev, frame), asDelta);
        if (asDelta.length < asKey.length) {
          chosen = asDelta;
          kind = DELTA;
        }
      }
      const forceKey = kind === KEY;
      const planes = [];
      if (levels) {
        const plane = levels[i];
        if (!plane || plane.length !== cells)
          throw new Error(`bab: ${i} \uBC88\uC9F8 \uBC1D\uAE30 \uD3C9\uBA74 \uD06C\uAE30\uAC00 \uC548 \uB9DE\uB294\uB2E4`);
        const encoded = encodePlane(plane, forceKey ? null : prevLevel, forceKey);
        pushVarint(planes, encoded.length);
        for (const b of encoded)
          planes.push(b);
        prevLevel = plane;
      }
      if (colors) {
        const plane = colors[i];
        if (!plane || plane.length !== cells * 3)
          throw new Error(`bab: ${i} \uBC88\uC9F8 \uC0C9 \uD3C9\uBA74 \uD06C\uAE30\uAC00 \uC548 \uB9DE\uB294\uB2E4`);
        for (let ch = 0; ch < 3; ch++) {
          const channel = new Uint8Array(cells);
          for (let c = 0; c < cells; c++)
            channel[c] = plane[c * 3 + ch] ?? 0;
          const before = forceKey || !prevColor ? null : channelOf(prevColor, ch, cells);
          const encoded = encodePlane(channel, before, forceKey);
          pushVarint(planes, encoded.length);
          for (const b of encoded)
            planes.push(b);
        }
        prevColor = plane;
      }
      const payload = [];
      pushVarint(payload, chosen.length + 1 + planes.length);
      payload.push(kind);
      for (const b of chosen)
        payload.push(b);
      for (const b of planes)
        payload.push(b);
      for (const b of payload)
        body.push(b);
      prev = frame;
    }
    const out = new Uint8Array(header.length + body.length);
    out.set(header, 0);
    out.set(Uint8Array.from(body), header.length);
    return out;
  }
  function unrle(reader, end, into) {
    let pos = 0;
    let value = 0;
    while (pos < into.length) {
      if (reader.offset >= end)
        throw new Error("bab: \uD504\uB808\uC784\uC774 \uB2E4 \uC548 \uCC3C\uB2E4. \uD30C\uC77C\uC774 \uAE68\uC84C\uB2E4");
      const run = reader.varint();
      if (pos + run > into.length)
        throw new Error("bab: \uAD6C\uAC04\uC774 \uD504\uB808\uC784\uC744 \uB118\uCE5C\uB2E4. \uD30C\uC77C\uC774 \uAE68\uC84C\uB2E4");
      if (value)
        into.fill(1, pos, pos + run);
      else
        into.fill(0, pos, pos + run);
      pos += run;
      value ^= 1;
    }
    if (pos !== into.length)
      throw new Error("bab: \uD504\uB808\uC784\uC774 \uB2E4 \uC548 \uCC3C\uB2E4. \uD30C\uC77C\uC774 \uAE68\uC84C\uB2E4");
  }
  function decode(bytes) {
    if (bytes.length < 16)
      throw new Error("bab: \uD30C\uC77C\uC774 \uB108\uBB34 \uC9E7\uB2E4");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(0, true) !== MAGIC)
      throw new Error("bab: \uC774 \uD30C\uC77C\uC740 bab \uD615\uC2DD\uC774 \uC544\uB2C8\uB2E4");
    const width = view.getUint16(4, true);
    const height = view.getUint16(6, true);
    const fps = view.getUint16(8, true) / 10;
    const frameCount = view.getUint32(10, true);
    const flags = view.getUint16(14, true);
    const hasLevels = (flags & FLAG_LEVELS) !== 0;
    const hasColors = (flags & FLAG_COLORS) !== 0;
    const cells = width * height;
    const offsets = new Int32Array(frameCount);
    const ends = new Int32Array(frameCount);
    const kinds = new Uint8Array(frameCount);
    {
      const scan = new Reader(bytes);
      scan.seek(16);
      for (let i = 0; i < frameCount; i++) {
        const size = scan.varint();
        offsets[i] = scan.offset;
        ends[i] = scan.offset + size;
        kinds[i] = scan.u8();
        scan.seek(scan.offset + size - 1);
      }
    }
    let cachedIndex = -1;
    let cached = new Uint8Array(cells);
    let cachedLevels = hasLevels ? new Uint8Array(cells) : null;
    let cachedColors = hasColors ? new Uint8Array(cells * 3) : null;
    const scratch = new Uint8Array(cells);
    const channel = new Uint8Array(cells);
    function decodeInto(i, into, levelsInto, colorsInto) {
      const start = offsets[i];
      const end = ends[i];
      if (start === void 0 || end === void 0)
        throw new Error("bab: \uBAA9\uCC28\uAC00 \uAE68\uC84C\uB2E4");
      const reader = new Reader(bytes);
      reader.seek(start + 1);
      if (kinds[i] === KEY) {
        unrle(reader, end, into);
      } else {
        unrle(reader, end, scratch);
        for (let c = 0; c < cells; c++)
          into[c] = (into[c] ?? 0) ^ (scratch[c] ?? 0);
      }
      if (hasLevels) {
        const size = reader.varint();
        const stop = reader.offset + size;
        if (levelsInto)
          decodePlane(reader, stop, levelsInto);
        reader.seek(stop);
      }
      if (hasColors) {
        for (let ch = 0; ch < 3; ch++) {
          const size = reader.varint();
          const stop = reader.offset + size;
          if (colorsInto) {
            for (let c = 0; c < cells; c++)
              channel[c] = colorsInto[c * 3 + ch] ?? 0;
            decodePlane(reader, stop, channel);
            for (let c = 0; c < cells; c++)
              colorsInto[c * 3 + ch] = channel[c] ?? 0;
          }
          reader.seek(stop);
        }
      }
    }
    function seekTo2(index) {
      let i = index;
      if (!Number.isFinite(i))
        i = 0;
      i = Math.max(0, Math.min(frameCount - 1, Math.trunc(i)));
      if (i === cachedIndex)
        return;
      if (i === cachedIndex + 1 && kinds[i] === DELTA) {
        decodeInto(i, cached, cachedLevels, cachedColors);
        cachedIndex = i;
        return;
      }
      let start = i;
      while (start > 0 && kinds[start] !== KEY)
        start -= 1;
      const buffer = new Uint8Array(cells);
      const levelBuffer = hasLevels ? new Uint8Array(cells) : null;
      const colorBuffer = hasColors ? new Uint8Array(cells * 3) : null;
      for (let c = start; c <= i; c++)
        decodeInto(c, buffer, levelBuffer, colorBuffer);
      cached = buffer;
      cachedLevels = levelBuffer;
      cachedColors = colorBuffer;
      cachedIndex = i;
    }
    function frame(index) {
      seekTo2(index);
      return cached;
    }
    function levels(index) {
      if (!hasLevels)
        return null;
      seekTo2(index);
      return cachedLevels;
    }
    function colors(index) {
      if (!hasColors)
        return null;
      seekTo2(index);
      return cachedColors;
    }
    return { width, height, fps, frameCount, frame, levels, colors, hasLevels, hasColors };
  }

  // ../../packages/badapple/dist/stage.js
  function makePaint(frame, region, cols, rows) {
    const sx = region.width / cols;
    const sy = region.height / rows;
    const hasLevel = !!frame.levels && frame.levels.length >= frame.width * frame.height;
    const hasColor = !!frame.colors && frame.colors.length >= frame.width * frame.height * 3;
    let lit = 0;
    const cache = new Uint8Array(cols * rows);
    const levelCache = hasLevel ? new Uint8Array(cols * rows) : null;
    const colorCache = hasColor ? new Uint8Array(cols * rows * 3) : null;
    for (let gy = 0; gy < rows; gy++) {
      const y0 = Math.floor(region.y + gy * sy);
      const y1 = Math.max(y0 + 1, Math.ceil(region.y + (gy + 1) * sy));
      for (let gx = 0; gx < cols; gx++) {
        const x0 = Math.floor(region.x + gx * sx);
        const x1 = Math.max(x0 + 1, Math.ceil(region.x + (gx + 1) * sx));
        let on = 0;
        let levelSum = 0;
        let redSum = 0;
        let greenSum = 0;
        let blueSum = 0;
        let taken = 0;
        const needAverage = levelCache !== null || colorCache !== null;
        for (let y = y0; y < y1; y++) {
          if (y < 0 || y >= frame.height)
            continue;
          if (on && !needAverage)
            break;
          const row = y * frame.width;
          for (let x = x0; x < x1; x++) {
            if (x < 0 || x >= frame.width)
              continue;
            if (frame.cells[row + x])
              on = 1;
            if (on && !needAverage)
              break;
            if (levelCache)
              levelSum += frame.levels?.[row + x] ?? 0;
            if (colorCache) {
              const at = (row + x) * 3;
              redSum += frame.colors?.[at] ?? 0;
              greenSum += frame.colors?.[at + 1] ?? 0;
              blueSum += frame.colors?.[at + 2] ?? 0;
            }
            taken += 1;
          }
        }
        const cell = gy * cols + gx;
        cache[cell] = on;
        lit += on;
        const divisor = Math.max(1, taken);
        if (levelCache)
          levelCache[cell] = Math.round(levelSum / divisor);
        if (colorCache) {
          colorCache[cell * 3] = Math.round(redSum / divisor);
          colorCache[cell * 3 + 1] = Math.round(greenSum / divisor);
          colorCache[cell * 3 + 2] = Math.round(blueSum / divisor);
        }
      }
    }
    const inside = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows;
    return {
      cols,
      rows,
      lit,
      hasLevel,
      hasColor,
      at(x, y) {
        if (!inside(x, y))
          return false;
        return cache[y * cols + x] === 1;
      },
      level(x, y) {
        if (!inside(x, y))
          return 0;
        const cell = y * cols + x;
        if (levelCache)
          return levelCache[cell] ?? 0;
        return cache[cell] ? 255 : 0;
      },
      rgb(x, y) {
        if (!inside(x, y))
          return 0;
        const cell = y * cols + x;
        if (colorCache) {
          return (colorCache[cell * 3] ?? 0) << 16 | (colorCache[cell * 3 + 1] ?? 0) << 8 | (colorCache[cell * 3 + 2] ?? 0);
        }
        const value = levelCache ? levelCache[cell] ?? 0 : cache[cell] ? 255 : 0;
        return value << 16 | value << 8 | value;
      }
    };
  }
  var Stage = class {
    constructor() {
      __publicField(this, "attached", []);
      __publicField(this, "counter", 0);
    }
    /** 표면을 붙인다. 떼는 함수를 돌려준다 (도구가 사라질 때 그걸 부르면 끝). */
    add(surface) {
      const id = surface.id ?? `surface-${++this.counter}`;
      const entry = { surface, id };
      this.attached.push(entry);
      return () => this.remove(surface);
    }
    remove(surface) {
      const index = this.attached.findIndex((a) => a.surface === surface);
      if (index < 0)
        return;
      const [entry] = this.attached.splice(index, 1);
      try {
        entry?.surface.restore?.();
      } catch {
      }
    }
    /** 지금 붙어 있는 수 (기본 표면으로 넘길지 판단할 때 쓴다). */
    get size() {
      return this.attached.length;
    }
    /** 전부 떼고 원래대로 되돌린다. */
    clear() {
      for (const entry of [...this.attached])
        this.remove(entry.surface);
    }
    /**
     * 그림 한 장을 지금 붙어 있는 표면들에 뿌린다.
     *
     * 표면 하나가 던진 오류가 나머지를 못 그리게 하면 안 된다. 도구 하나가 화면에서 막
     * 사라지는 중이라 잰 값이 이상해지는 일은 정상적으로 일어난다. 그래서 각각 감싼다.
     */
    present(frame) {
      const mosaic = [];
      const mirror = [];
      for (const entry of this.attached) {
        let shape = null;
        try {
          shape = entry.surface.measure();
        } catch {
          shape = null;
        }
        if (!shape || shape.cols <= 0 || shape.rows <= 0)
          continue;
        if (shape.rect && shape.rect.width > 0 && shape.rect.height > 0) {
          mosaic.push({ entry, shape, rect: shape.rect });
        } else {
          mirror.push({ entry, shape });
        }
      }
      if (mosaic.length > 0) {
        let left = Infinity;
        let top = Infinity;
        let right = -Infinity;
        let bottom = -Infinity;
        for (const item of mosaic) {
          left = Math.min(left, item.rect.x);
          top = Math.min(top, item.rect.y);
          right = Math.max(right, item.rect.x + item.rect.width);
          bottom = Math.max(bottom, item.rect.y + item.rect.height);
        }
        const spanWidth = Math.max(1, right - left);
        const spanHeight = Math.max(1, bottom - top);
        const scale = Math.min(spanWidth / frame.width, spanHeight / frame.height);
        const drawWidth = frame.width * scale;
        const drawHeight = frame.height * scale;
        const padX = (spanWidth - drawWidth) / 2;
        const padY = (spanHeight - drawHeight) / 2;
        for (const item of mosaic) {
          const region = {
            x: (item.rect.x - left - padX) / Math.max(1, drawWidth) * frame.width,
            y: (item.rect.y - top - padY) / Math.max(1, drawHeight) * frame.height,
            width: item.rect.width / Math.max(1, drawWidth) * frame.width,
            height: item.rect.height / Math.max(1, drawHeight) * frame.height
          };
          try {
            item.entry.surface.paint(makePaint(frame, region, item.shape.cols, item.shape.rows));
          } catch {
          }
        }
      }
      const whole = { x: 0, y: 0, width: frame.width, height: frame.height };
      for (const item of mirror) {
        try {
          item.entry.surface.paint(makePaint(frame, whole, item.shape.cols, item.shape.rows));
        } catch {
        }
      }
    }
  };

  // ../../packages/badapple/dist/player.js
  var Player = class {
    constructor(clip, options = {}) {
      __publicField(this, "clip");
      __publicField(this, "stage", new Stage());
      __publicField(this, "playing", false);
      /** 재생 시작 기준 시각 (넣어 준 시계 기준). */
      __publicField(this, "originMs", 0);
      /** 멈춰 있는 동안 유지할 재생 위치(초). */
      __publicField(this, "heldSec", 0);
      __publicField(this, "lastIndex", -1);
      __publicField(this, "loopEnabled");
      __publicField(this, "rateValue");
      this.clip = clip;
      this.loopEnabled = options.loop ?? true;
      this.rateValue = options.rate ?? 1;
    }
    get isPlaying() {
      return this.playing;
    }
    get durationSec() {
      return this.clip.frameCount / Math.max(0.1, this.clip.fps);
    }
    /** 지금 재생 위치(초). */
    get positionSec() {
      return this.heldSec;
    }
    set loop(value) {
      this.loopEnabled = value;
    }
    set rate(value) {
      this.rateValue = Math.max(0.01, value);
    }
    /** @param nowMs 시계 값. 부르는 쪽이 준다. */
    play(nowMs) {
      if (this.playing)
        return;
      this.playing = true;
      this.originMs = nowMs - this.heldSec * 1e3 / this.rateValue;
    }
    pause(nowMs) {
      if (!this.playing)
        return;
      this.heldSec = this.positionAt(nowMs);
      this.playing = false;
    }
    /** 그 자리로 옮긴다. 재생 중이면 거기서부터 이어진다. */
    seek(sec, nowMs) {
      const clamped = Math.max(0, Math.min(this.durationSec, sec));
      this.heldSec = clamped;
      this.lastIndex = -1;
      if (this.playing)
        this.originMs = nowMs - clamped * 1e3 / this.rateValue;
    }
    positionAt(nowMs) {
      const elapsed = (nowMs - this.originMs) * this.rateValue / 1e3;
      const total = this.durationSec;
      if (total <= 0)
        return 0;
      if (elapsed < total)
        return Math.max(0, elapsed);
      if (!this.loopEnabled)
        return total;
      return elapsed % total;
    }
    /**
     * 한 번 그린다. 부르는 쪽이 시계 값을 준다.
     * @returns 이번에 그림을 새로 뿌렸으면 true (같은 프레임이면 건너뛴다)
     */
    tick(nowMs) {
      if (!this.playing)
        return false;
      const sec = this.positionAt(nowMs);
      this.heldSec = sec;
      if (!this.loopEnabled && sec >= this.durationSec) {
        this.playing = false;
      }
      const index = Math.min(this.clip.frameCount - 1, Math.floor(sec * this.clip.fps));
      if (index === this.lastIndex)
        return false;
      this.lastIndex = index;
      const frame = {
        width: this.clip.width,
        height: this.clip.height,
        cells: this.clip.frame(index),
        // 파일에 붙어 있을 때만 찬다. 표면 쪽은 있든 없든 같은 코드로 읽는다 (`Paint.hasLevel`).
        levels: this.clip.levels?.(index) ?? null,
        colors: this.clip.colors?.(index) ?? null
      };
      this.stage.present(frame);
      return true;
    }
    /** 재생을 접고 붙어 있던 표면들을 원래대로 되돌린다. */
    dispose() {
      this.playing = false;
      this.stage.clear();
    }
  };

  // ../../packages/badapple/dist/sample.js
  function luma(r, g, b) {
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }
  function seekTo(video, time, timeoutMs = 3e3) {
    return new Promise((resolve) => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const target = Math.min(Math.max(0, time), Math.max(0, duration - 0.02));
      if (Math.abs(video.currentTime - target) < 0.01)
        return resolve();
      let timer = 0;
      const done = () => {
        window.clearTimeout(timer);
        video.removeEventListener("seeked", done);
        resolve();
      };
      video.addEventListener("seeked", done);
      timer = window.setTimeout(done, timeoutMs);
      video.currentTime = target;
    });
  }
  async function sampleVideo(video, options) {
    const width = Math.max(1, Math.round(options.width));
    const height = Math.max(1, Math.round(options.height));
    const fps = Math.max(1, options.fps ?? 15);
    const threshold = options.threshold ?? 128;
    const invert = options.invert ?? false;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const start = Math.max(0, options.startSec ?? 0);
    const end = Math.min(duration, options.endSec ?? duration);
    const span = Math.max(0, end - start);
    const total = Math.max(1, Math.floor(span * fps));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx)
      throw new Error("badapple: \uADF8\uB9BC\uD310\uC744 \uBABB \uB9CC\uB4E4\uC5C8\uB2E4");
    const wantLevels = options.levels === true;
    const wantColors = options.colors === true;
    const frames = [];
    const levels = [];
    const colors = [];
    for (let i = 0; i < total; i++) {
      await seekTo(video, start + i / fps);
      ctx.drawImage(video, 0, 0, width, height);
      const data = ctx.getImageData(0, 0, width, height).data;
      const cells = new Uint8Array(width * height);
      const level = wantLevels ? new Uint8Array(width * height) : null;
      const color = wantColors ? new Uint8Array(width * height * 3) : null;
      for (let c = 0; c < cells.length; c++) {
        const p = c * 4;
        const red = data[p] ?? 0;
        const green = data[p + 1] ?? 0;
        const blue = data[p + 2] ?? 0;
        const bright = luma(red, green, blue);
        const on = invert ? bright < threshold : bright >= threshold;
        cells[c] = on ? 1 : 0;
        if (level)
          level[c] = Math.max(0, Math.min(255, Math.round(invert ? 255 - bright : bright)));
        if (color) {
          color[c * 3] = invert ? 255 - red : red;
          color[c * 3 + 1] = invert ? 255 - green : green;
          color[c * 3 + 2] = invert ? 255 - blue : blue;
        }
      }
      frames.push(cells);
      if (level)
        levels.push(level);
      if (color)
        colors.push(color);
      options.onProgress?.(i + 1, total);
    }
    const sampled = { frames, width, height, fps };
    if (wantLevels)
      sampled.levels = levels;
    if (wantColors)
      sampled.colors = colors;
    return sampled;
  }

  // ../../packages/badapple/dist/surfaces/ascii.js
  var AsciiSurface = class {
    constructor(options) {
      __publicField(this, "options");
      __publicField(this, "id", "ascii");
      this.options = options;
    }
    measure() {
      const { cols, rows } = this.options;
      if (cols <= 0 || rows <= 0)
        return null;
      return { cols, rows };
    }
    paint(paint) {
      const ramp = this.options.ramp && this.options.ramp.length > 0 ? this.options.ramp : " .:-=+*#%@";
      const last = ramp.length - 1;
      const wantColor = this.options.color === true && paint.hasColor;
      const colors = wantColor ? new Int32Array(paint.cols * paint.rows) : null;
      const lines = [];
      for (let y = 0; y < paint.rows; y++) {
        let line = "";
        for (let x = 0; x < paint.cols; x++) {
          const level = paint.level(x, y);
          const index = Math.max(0, Math.min(last, Math.round(level / 255 * last)));
          line += ramp[index];
          if (colors)
            colors[y * paint.cols + x] = paint.rgb(x, y);
        }
        lines.push(line);
      }
      this.options.write({ cols: paint.cols, rows: paint.rows, text: lines.join("\n"), colors });
    }
  };

  // ../karmolab/src/lib/desktop-save.ts
  function desktopInvoke() {
    const w = globalThis;
    return w.__KARMOLAB_DESKTOP__ && typeof w.__TAURI__?.core?.invoke === "function" ? w.__TAURI__.core.invoke : null;
  }
  function saveInDesktop(blob, filename, fallback) {
    const invoke = desktopInvoke();
    if (!invoke) return false;
    void blob.arrayBuffer().then((buf) => invoke("download_save", new Uint8Array(buf), { headers: { "x-file-name": encodeURIComponent(filename) } })).then((path) => showSaved(invoke, String(path))).catch(() => {
      fallback();
      showSaved(invoke, null, filename);
    });
    return true;
  }
  function showSaved(invoke, path, fallbackName = "") {
    const toast = document.getElementById("statusToast");
    if (!toast) return;
    const name = path ? path.split(/[\\/]/).pop() || path : fallbackName;
    toast.replaceChildren();
    const msg = document.createElement("span");
    msg.className = "status-toast-msg";
    msg.textContent = path ? `\uC800\uC7A5\uB428  ${name}` : `\uB2E4\uC6B4\uB85C\uB4DC \uD3F4\uB354\uB97C \uD655\uC778\uD558\uC138\uC694  ${name}`;
    toast.append(msg);
    if (path) {
      const action = (label, cmd) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "status-toast-action";
        b.textContent = label;
        b.onclick = (ev) => {
          ev.stopPropagation();
          void invoke(cmd, { path }).catch(() => {
          });
        };
        toast.append(b);
      };
      action("\uD3F4\uB354 \uC5F4\uAE30", "download_reveal");
      if (/\.(png|jpe?g|gif|webp|bmp|svg|apng|avif|ico|mp3|wav|ogg|flac|m4a|mp4|webm|mov|txt|md|csv|json|pdf)$/i.test(name)) action("\uD30C\uC77C \uC5F4\uAE30", "download_open");
    }
    toast.className = "status-toast visible has-detail success";
    toast.onclick = null;
    toast.style.pointerEvents = "auto";
    clearTimeout(toast._toastHide);
    toast._toastHide = window.setTimeout(() => {
      toast.classList.remove("visible");
      toast.style.pointerEvents = "";
    }, 7e3);
  }

  // ../karmolab/src/widgets/tools/shared/image.ts
  async function loadImage(src) {
    const url = typeof src === "string" ? src : URL.createObjectURL(src);
    try {
      return await new Promise((res, rej) => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = () => rej(new Error("\uC774 \uADF8\uB9BC\uC740 \uBABB \uC77D\uC2B5\uB2C8\uB2E4"));
        img.decoding = "async";
        img.src = url;
      });
    } finally {
      if (typeof src !== "string") setTimeout(() => URL.revokeObjectURL(url), 6e4);
    }
  }
  function download(blob, filename) {
    if (saveInDesktop(blob, filename, () => anchorDownload(blob, filename))) return;
    anchorDownload(blob, filename);
  }
  function anchorDownload(blob, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2e3);
  }
  function downloadUrl(url, filename) {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
  }

  // ../karmolab/src/lib/i18n-registry.ts
  var DEFAULT_LOCALE = "ko";
  var LOCALES = [
    {
      "code": "ko",
      "prefix": "",
      "htmlLang": "ko",
      "ogLocale": "ko_KR",
      "endonym": "\uD55C\uAD6D\uC5B4",
      "source": true,
      "enabled": true
    },
    {
      "code": "en",
      "prefix": "/en",
      "htmlLang": "en",
      "ogLocale": "en_US",
      "endonym": "English",
      "source": false,
      "enabled": true
    },
    {
      "code": "ja",
      "prefix": "/ja",
      "htmlLang": "ja",
      "ogLocale": "ja_JP",
      "endonym": "\u65E5\u672C\u8A9E",
      "source": false,
      "enabled": true
    }
  ];

  // ../karmolab/src/lib/i18n.ts
  var ENABLED_LOCALES = LOCALES.filter((l) => l.enabled);
  var PREF_KEY = "karmolab_locale";
  var store = typeof window !== "undefined" && (window.__KARMO_I18N || (window.__KARMO_I18N = {})) || {};
  function fromPath(pathname) {
    if (typeof pathname !== "string") return null;
    for (const l of ENABLED_LOCALES) {
      if (!l.prefix) continue;
      if (pathname === l.prefix || pathname.startsWith(l.prefix + "/")) return l.code;
    }
    return null;
  }
  function fromDocument() {
    if (typeof document === "undefined") return null;
    const raw = document.documentElement?.getAttribute("lang");
    if (!raw) return null;
    const base = String(raw).toLowerCase().split("-")[0];
    return ENABLED_LOCALES.find((l) => l.code === base)?.code || null;
  }
  function fromNavigator() {
    const wanted = typeof navigator !== "undefined" && navigator.languages || [];
    for (const raw of wanted) {
      const base = String(raw).toLowerCase().split("-")[0];
      const hit = ENABLED_LOCALES.find((l) => l.code === base);
      if (hit) return hit.code;
    }
    return null;
  }
  var current = null;
  function locale() {
    if (current) return current;
    if (typeof window === "undefined") return DEFAULT_LOCALE;
    current = window.__KARMO_LOCALE || (typeof location !== "undefined" ? fromPath(location.pathname) : null) || fromDocument() || safeGet(PREF_KEY) || fromNavigator() || DEFAULT_LOCALE;
    if (!ENABLED_LOCALES.some((l) => l.code === current)) current = DEFAULT_LOCALE;
    return current;
  }
  function safeGet(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  }
  var pending = /* @__PURE__ */ new Map();
  var MissingTranslationError = class extends Error {
    constructor(key, code = locale()) {
      super(`[i18n] Missing translation: ${code}/${key}`);
      this.name = "MissingTranslationError";
      this.key = key;
      this.code = code;
    }
  };
  var CatalogLoadError = class extends Error {
    constructor(code, ns) {
      super(`[i18n] Failed to load catalog: ${code}/${ns}`);
      this.name = "CatalogLoadError";
    }
  };
  function catalogUrl(code, ns) {
    const tag = typeof window !== "undefined" && window.KARMOLAB_BUILD_PRINT || "";
    return `/apps/karmolab/js/i18n/${code}/${ns}.js` + (tag ? `?b=${tag}` : "");
  }
  function have(code, ns) {
    return !!store[code]?.[ns];
  }
  function fetchOnce(code, ns, bust) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = catalogUrl(code, ns) + (bust ? (catalogUrl(code, ns).includes("?") ? "&" : "?") + "r=" + bust : "");
      s.onload = () => {
        if (have(code, ns)) {
          resolve();
          return;
        }
        reject(new CatalogLoadError(code, ns));
      };
      s.onerror = () => reject(new CatalogLoadError(code, ns));
      document.head.appendChild(s);
    });
  }
  function inject(code, ns) {
    const key = code + "/" + ns;
    const already = pending.get(key);
    if (already) return already;
    const p = fetchOnce(code, ns, 0).catch(() => new Promise((r) => setTimeout(r, 400)).then(() => fetchOnce(code, ns, 1))).catch(() => new Promise((r) => setTimeout(r, 1200)).then(() => fetchOnce(code, ns, 2)));
    const tracked = p.finally(() => pending.delete(key));
    pending.set(key, tracked);
    return tracked;
  }
  function known(ns) {
    const list = typeof window !== "undefined" && window.__KARMO_I18N_NS || null;
    return !list || list.includes(ns);
  }
  async function loadNamespace(ns) {
    if (!known(ns)) return;
    const code = locale();
    const jobs = [];
    if (!have(code, ns)) {
      const own = inject(code, ns);
      jobs.push(code === DEFAULT_LOCALE ? own : own.catch(() => void 0));
    }
    if (code !== DEFAULT_LOCALE && !have(DEFAULT_LOCALE, ns)) jobs.push(inject(DEFAULT_LOCALE, ns));
    if (jobs.length) await Promise.all(jobs);
  }
  if (typeof window !== "undefined") window.__KARMO_LOAD_NAMESPACE = loadNamespace;
  function split(key) {
    const i = key.indexOf(".");
    return i < 0 ? ["common", key] : [key.slice(0, i), key];
  }
  var warned = /* @__PURE__ */ new Set();
  function fill(raw, vars) {
    return raw.replace(/\{(\w+)\}/g, (whole, name) => name in vars ? String(vars[name]) : whole);
  }
  function lookup(key) {
    const [ns] = split(key);
    const code = locale();
    const mine = store[code]?.[ns]?.[key];
    if (typeof mine === "string") return mine;
    const src = store[DEFAULT_LOCALE]?.[ns]?.[key];
    if (typeof src === "string") {
      if (code !== DEFAULT_LOCALE && !warned.has(key)) {
        warned.add(key);
        console.warn(`[i18n] ${code} \uC5D0 \uC5C6\uC5B4 ${DEFAULT_LOCALE} \uB85C \uB5A8\uC5B4\uC9D0: ${key}`);
      }
      return src;
    }
    return null;
  }
  function t(key, vars, fallback) {
    const raw = lookup(key);
    if (raw == null) {
      if (fallback != null) return vars ? fill(fallback, vars) : fallback;
      if (!warned.has(key)) {
        warned.add(key);
        console.warn(`[i18n] \uC5C6\uB294 \uC5F4\uC1E0: ${key}`);
      }
      throw new MissingTranslationError(key);
    }
    return vars ? fill(raw, vars) : raw;
  }

  // ../karmolab/src/widgets/tools/shared/media.ts
  function attachMedia(el, src) {
    const prev = el.dataset.karmoObjectUrl;
    if (prev) URL.revokeObjectURL(prev);
    const url = URL.createObjectURL(src);
    el.dataset.karmoObjectUrl = url;
    el.src = url;
    return url;
  }

  // ../karmolab/src/widgets/tools/shared/text.ts
  function escapeHtml(v) {
    return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // src/lib/karmogif/index.ts
  function getKarmoGif() {
    if (typeof window === "undefined") return void 0;
    return window.KarmoGif;
  }

  // ../karmolab/src/widgets/tools/shared/say.ts
  function markLive(el) {
    const native = /^(textarea|input|select|button|a)$/i.test(el.tagName);
    if (!native && !el.getAttribute("role")) el.setAttribute("role", "status");
    if (!el.getAttribute("aria-live")) el.setAttribute("aria-live", "polite");
  }
  function statusLine(el) {
    markLive(el);
    return (msg, kind = "") => {
      el.textContent = msg;
      el.className = "tool-status" + (kind ? " " + kind : "");
    };
  }

  // ../karmolab/src/widgets/tools/shared/paste.ts
  function acceptPastedFiles(container, onFiles, accept = (f) => f.type.startsWith("image/")) {
    const handler = (e) => {
      if (!container.isConnected || !container.offsetParent) return;
      const active = document.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable)) return;
      const files = Array.from(e.clipboardData?.items || []).map((i) => i.kind === "file" ? i.getAsFile() : null).filter((f) => !!f && accept(f));
      if (!files.length) return;
      e.preventDefault();
      onFiles(files);
    };
    document.addEventListener("paste", handler);
  }

  // ../karmolab/src/widgets/tools/shared/drop-well.ts
  function matcher(accept) {
    const parts = (accept || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return () => true;
    return (f) => parts.some((p) => {
      if (p.endsWith("/*")) return f.type.toLowerCase().startsWith(p.slice(0, -1));
      if (p.startsWith(".")) return f.name.toLowerCase().endsWith(p);
      return f.type.toLowerCase() === p;
    });
  }
  function wireDrop(o) {
    const over = o.overClass ?? "over";
    const hand = (list) => {
      const files = Array.from(list || []);
      if (files.length) o.onFiles(files);
    };
    o.drop.addEventListener("click", () => o.input.click());
    const ownControl = o.drop.querySelector('button, a[href], [role="button"]');
    if (!ownControl) {
      if (!o.drop.hasAttribute("tabindex")) o.drop.tabIndex = 0;
      if (!o.drop.getAttribute("role")) o.drop.setAttribute("role", "button");
    }
    o.drop.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        o.input.click();
      }
    });
    o.input.addEventListener("change", () => hand(o.input.files));
    o.drop.addEventListener("dragover", (e) => {
      e.preventDefault();
      o.drop.classList.add(over);
    });
    o.drop.addEventListener("dragleave", () => o.drop.classList.remove(over));
    o.drop.addEventListener("drop", (e) => {
      e.preventDefault();
      o.drop.classList.remove(over);
      hand(e.dataTransfer?.files);
    });
    acceptPastedFiles(o.scope || o.drop, (files) => hand(files), matcher(o.input.accept));
  }

  // src/frame/define-tool.ts
  var STYLE_ID = "ke-frame-style";
  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const el = document.createElement("style");
    el.id = STYLE_ID;
    el.textContent = `
.ke-frame{display:flex;flex-direction:column;gap:var(--space-lg)}
.ke-frame [hidden]{display:none!important}
.ke-drop-hint{display:block;font-size:var(--font-size-3xs);color:var(--text-tertiary)}
.ke-frame .tool-status:empty{display:none}
.ke-section{display:flex;flex-direction:column;gap:var(--space-md)}
.ke-received>.tool-drop .ke-drop-hint{display:none}
.ke-section>.tool-actions{position:sticky;bottom:-16px;z-index:2}
`;
    document.head.appendChild(el);
  }
  function defineTool(def) {
    Toolbox.register({
      id: def.id,
      tabs: [
        {
          id: "app",
          label: def.tabLabel(),
          build(container) {
            void loadNamespace(def.namespace).then(() => mount(def, container));
          }
        },
        ...(def.extraTabs || []).map((tab) => ({
          id: tab.id,
          label: tab.label(),
          build(container) {
            void loadNamespace(def.namespace).then(() => {
              injectStyle();
              tab.build(container);
            });
          }
        }))
      ]
    });
  }
  function mount(def, container) {
    injectStyle();
    const { ids } = def;
    const runRow = def.live ? "" : `<div class="tool-actions">
          <button class="btn btn-primary" id="${ids.run}" disabled>${escapeHtml(def.runLabel ? def.runLabel() : "")}</button>
          ${ids.stop ? `<button class="btn btn-ghost" id="${ids.stop}" hidden>${escapeHtml(def.stopLabel ? def.stopLabel() : "")}</button>` : ""}
          ${def.actions ? def.actions() : ""}
        </div>`;
    container.innerHTML = `
    <div class="ke-frame" data-for="${def.id}">
      <div class="tool-drop" id="${ids.drop}">
        <input type="file" id="${ids.file}" accept="${escapeHtml(def.accept)}"${def.multiple ? " multiple" : ""} hidden>
        <span>${escapeHtml(def.dropLabel())}</span>
        <small class="ke-drop-hint">${escapeHtml(def.dropHint())}</small>
      </div>
      ${def.receive ? def.receive() : ""}
      <div class="tool-status" id="${ids.status}"></div>
      <div class="ke-section" data-ke="work" hidden>
        ${def.body()}
        ${runRow}
      </div>
      <div class="ke-section" data-ke="result" hidden>
        ${def.result()}
        <div class="tool-actions">
          <button class="btn btn-secondary" id="${ids.save}">${escapeHtml(def.saveLabel())}</button>
          ${def.resultActions ? def.resultActions() : ""}
        </div>
      </div>
    </div>`;
    const $ = (selector) => container.querySelector(selector);
    const statusEl = $("#" + ids.status);
    const say = statusLine(statusEl);
    const work = $('[data-ke="work"]');
    const resultBox = $('[data-ke="result"]');
    const runBtn = ids.run ? $("#" + ids.run) : null;
    const stopBtn = ids.stop ? $("#" + ids.stop) : null;
    const saveBtn = $("#" + ids.save);
    let current2 = null;
    const frame = $(".ke-frame");
    let held = "";
    let latest = 0;
    let loading = Promise.resolve();
    const publish = (result) => {
      current2 = result;
      resultBox.hidden = !result;
    };
    let handlers = { load: async () => false };
    const open = () => {
      if (!work.hidden) return;
      work.hidden = false;
      handlers.shown?.();
    };
    handlers = def.setup({
      root: container,
      $,
      say,
      publish,
      open,
      reset() {
        held = "";
        latest++;
        publish(null);
        work.hidden = true;
        if (runBtn) runBtn.disabled = true;
      }
    });
    const receive = async (files) => {
      const key = files.map((f) => `${f.name}:${f.size}`).join("|");
      if (!def.accumulate && key === held) return;
      held = key;
      const ticket = ++latest;
      publish(null);
      if (runBtn) runBtn.disabled = true;
      const step = loading.then(async () => ticket === latest || def.accumulate ? handlers.load(files) : false);
      loading = step.catch(() => false);
      const ok = await step;
      if (ticket !== latest) return;
      if (!ok) held = "";
      const wasHidden = work.hidden;
      work.hidden = !ok;
      frame.classList.toggle("ke-received", ok);
      if (runBtn) runBtn.disabled = !ok;
      if (ok && wasHidden) handlers.shown?.();
    };
    if (runBtn) {
      runBtn.onclick = async () => {
        const ticket = latest;
        runBtn.disabled = true;
        publish(null);
        if (stopBtn) stopBtn.hidden = false;
        try {
          const result = await handlers.run?.() ?? null;
          if (ticket === latest) publish(result);
        } finally {
          if (stopBtn) stopBtn.hidden = true;
          if (ticket === latest) runBtn.disabled = false;
        }
      };
    }
    if (stopBtn) stopBtn.onclick = () => handlers.stop?.();
    saveBtn.onclick = async () => {
      const item = current2;
      if (!item) return;
      try {
        const blob = typeof item.blob === "function" ? await item.blob() : item.blob;
        const name = typeof item.name === "function" ? item.name() : item.name;
        download(blob, name);
        Toolbox.offerNext?.(statusEl, { blob, name, from: def.id });
        if (item.savedMessage) say(item.savedMessage, "ok");
      } catch (err) {
        say(err.message, "error");
      }
    };
    if (!container.closest("#pfHost")) Toolbox.onHandoff?.(def.id, (file) => void receive([file]));
    wireDrop({
      drop: $("#" + ids.drop),
      input: $("#" + ids.file),
      scope: container,
      onFiles: (files) => void receive(files)
    });
  }

  // src/widgets/tools/asciiart.ts
  var RAMPS = {
    detail: "@%#*+=-:. ",
    block: "\u2588\u2593\u2592\u2591 ",
    simple: "#+-. ",
    binary: "#. ",
    braille: "\u28FF\u28F7\u28EF\u28DF\u287F\u28BF\u28FB\u28FD\u28FE\u283F\u281F\u280F\u2806\u2804 "
  };
  var CHAR_ASPECT = 0.5;
  var toDarkFirst = (ramp) => [...ramp].reverse().join("");
  var EFFECTS = {
    none: {},
    neon: { filter: (accent) => `drop-shadow(0 0 3px ${accent}) drop-shadow(0 0 9px ${accent}) saturate(1.5)` },
    crt: { filter: (accent) => `drop-shadow(0 0 2px ${accent}) contrast(1.15)`, overlay: "scanline" },
    bloom: { filter: () => "blur(0.6px) brightness(1.25) contrast(1.3)" },
    ink: { filter: () => "grayscale(1) contrast(2)" }
  };
  function toAnsi(text, cols, colors) {
    const lines = text.split(String.fromCharCode(10));
    if (!colors) return text;
    const out = [];
    for (let y = 0; y < lines.length; y++) {
      const line = lines[y] ?? "";
      let painted = "";
      let brush = -1;
      for (let x = 0; x < line.length; x++) {
        const tone = colors[y * cols + x] ?? 0;
        if (tone !== brush) {
          brush = tone;
          painted += `\x1B[38;2;${tone >> 16 & 255};${tone >> 8 & 255};${tone & 255}m`;
        }
        painted += line[x];
      }
      out.push(`${painted}\x1B[0m`);
    }
    return out.join(String.fromCharCode(10));
  }
  function setup({ root: container, $, say, publish, open }) {
    const nameEl = $("#aaName");
    const out = $("#aaOut");
    const widthInput = $("#aaWidth");
    const stageCanvas = $("#aaCanvas");
    const videoBox = $("#aaVideoBox");
    const bakeBtn = $("#aaBake");
    const playBtn = $("#aaPlay");
    const seek = $("#aaSeek");
    const gifBtn = $("#aaGif");
    const babBtn = $("#aaBab");
    let image = null;
    let plainText = "";
    let cellColors = null;
    let video = null;
    let player = null;
    let raf = 0;
    let clipFrames = 0;
    let current2 = null;
    let baking = false;
    let clipFps = 12;
    const isVideoMode = () => video !== null;
    let glyphCanvas = null;
    function glyphLayer(width, height) {
      if (!glyphCanvas) glyphCanvas = document.createElement("canvas");
      if (glyphCanvas.width !== width || glyphCanvas.height !== height) {
        glyphCanvas.width = width;
        glyphCanvas.height = height;
      }
      return glyphCanvas.getContext("2d");
    }
    function paintCanvas(frame) {
      const size = Math.max(6, Math.min(16, Math.floor(1100 / Math.max(1, frame.cols))));
      const charWidth = size * 0.6;
      const lineHeight = size;
      const width = Math.ceil(frame.cols * charWidth);
      const height = frame.rows * lineHeight;
      if (stageCanvas.width !== width || stageCanvas.height !== height) {
        stageCanvas.width = width;
        stageCanvas.height = height;
      }
      const ctx = stageCanvas.getContext("2d");
      if (!ctx) return;
      const invert = $("#aaInvert").checked;
      ctx.filter = "none";
      ctx.fillStyle = invert ? "#fff" : "#0b0d12";
      ctx.fillRect(0, 0, width, height);
      ctx.font = `${size}px ui-monospace, monospace`;
      ctx.textBaseline = "top";
      const plain = invert ? "#0b0d12" : "#e8ecf4";
      const effect = EFFECTS[$("#aaEffect").value] ?? EFFECTS.none;
      const layer = effect.filter ? glyphLayer(width, height) : null;
      const paintTo = layer ?? ctx;
      if (layer) {
        layer.clearRect(0, 0, width, height);
        layer.font = ctx.font;
        layer.textBaseline = "top";
      }
      const lines = frame.text.split(String.fromCharCode(10));
      if (!frame.colors) {
        paintTo.fillStyle = plain;
        lines.forEach((line, y) => paintTo.fillText(line, 0, y * lineHeight));
      } else {
        let brush = -1;
        for (let y = 0; y < lines.length; y++) {
          const line = lines[y] ?? "";
          for (let x = 0; x < line.length; x++) {
            const color = frame.colors[y * frame.cols + x] ?? 0;
            if (color !== brush) {
              brush = color;
              paintTo.fillStyle = `#${color.toString(16).padStart(6, "0")}`;
            }
            paintTo.fillText(line[x] ?? " ", x * charWidth, y * lineHeight);
          }
        }
      }
      if (layer && effect.filter) {
        ctx.filter = effect.filter(plain);
        ctx.drawImage(layer.canvas, 0, 0);
      }
      ctx.filter = "none";
      if (effect.overlay === "scanline") {
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        for (let y = 0; y < height; y += 2) ctx.fillRect(0, y, width, 1);
      }
    }
    function mount2(bytes) {
      stopLoop();
      player?.dispose();
      const clip = decode(bytes);
      clipFrames = clip.frameCount;
      clipFps = clip.fps;
      player = new Player(clip, { loop: true });
      const cols = parseInt(widthInput.value, 10);
      const rows = Math.max(1, Math.round(cols * clip.height / clip.width));
      player.stage.add(
        new AsciiSurface({
          cols,
          rows,
          ramp: toDarkFirst(RAMPS[$("#aaRamp").value] || RAMPS.detail),
          color: $("#aaColor").checked,
          write: (frame) => {
            current2 = frame;
            plainText = frame.text;
            cellColors = frame.colors;
            paintCanvas(frame);
          }
        })
      );
      out.hidden = true;
      stageCanvas.hidden = false;
      seek.max = String(Math.max(0, clip.frameCount - 1));
      seek.value = "0";
      seek.disabled = false;
      playBtn.disabled = false;
      gifBtn.hidden = false;
      babBtn.hidden = false;
      player.seek(0, performance.now());
      player.play(performance.now());
      startLoop();
      say(t("asciiart.status.baked", {
        cols,
        rows,
        frames: clip.frameCount,
        fps: clip.fps,
        kb: Math.max(1, Math.round(bytes.length / 1024)).toLocaleString(locale())
      }), "ok");
      offerText();
    }
    function startLoop() {
      if (raf) return;
      const tick = (now) => {
        raf = requestAnimationFrame(tick);
        if (!player) return;
        if (player.tick(now)) seek.value = String(Math.min(clipFrames - 1, Math.floor(player.positionSec * clipFps)));
      };
      raf = requestAnimationFrame(tick);
      playBtn.textContent = t("asciiart.btn.pause");
    }
    function stopLoop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      playBtn.textContent = t("asciiart.btn.play");
    }
    async function bake() {
      if (!video || baking) return;
      baking = true;
      bakeBtn.disabled = true;
      const cols = parseInt(widthInput.value, 10);
      const rows = Math.max(1, Math.round(cols * video.videoHeight / Math.max(1, video.videoWidth) * CHAR_ASPECT));
      const fps = parseInt($("#aaFps").value, 10);
      const span = parseInt($("#aaSpan").value, 10);
      try {
        const sampled = await sampleVideo(video, {
          width: cols,
          height: rows,
          fps,
          endSec: span,
          invert: $("#aaInvert").checked,
          levels: true,
          colors: $("#aaColor").checked,
          onProgress: (done, total) => {
            say(t("asciiart.status.baking", { done, total }));
          }
        });
        const bytes = encode(
          sampled.frames,
          { width: sampled.width, height: sampled.height, fps: sampled.fps },
          { levels: sampled.levels, colors: sampled.colors }
        );
        baked = bytes;
        Toolbox.trackUse?.("convert");
        mount2(bytes);
      } catch {
        say(t("asciiart.err.bake"), "error");
      } finally {
        baking = false;
        bakeBtn.disabled = false;
      }
    }
    let baked = null;
    function offerText() {
      publish({
        name: "ascii-art.txt",
        blob: async () => new Blob([plainText], { type: "text/plain;charset=utf-8" })
      });
    }
    Toolbox.onDispose?.(() => {
      resetVideo();
    });
    function render() {
      if (!image) return;
      const cols = parseInt(widthInput.value, 10);
      const ramp = RAMPS[$("#aaRamp").value] || RAMPS.detail;
      const invert = $("#aaInvert").checked;
      const colorize = $("#aaColor").checked;
      const bright = parseInt($("#aaBright").value, 10);
      const contrast = parseInt($("#aaContrast").value, 10);
      const rows = Math.max(1, Math.round(cols * image.naturalHeight / image.naturalWidth * CHAR_ASPECT));
      const canvas = document.createElement("canvas");
      canvas.width = cols;
      canvas.height = rows;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(image, 0, 0, cols, rows);
      const data = ctx.getImageData(0, 0, cols, rows).data;
      const c = 259 * (contrast + 255) / (255 * (259 - contrast));
      const lines = [];
      const colorLines = [];
      const tones = colorize ? new Int32Array(cols * rows) : null;
      for (let y = 0; y < rows; y++) {
        let line = "";
        let colorLine = "";
        for (let x = 0; x < cols; x++) {
          const i = (y * cols + x) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3] / 255;
          let lum = (0.299 * r + 0.587 * g + 0.114 * b) * a + 255 * (1 - a);
          lum = c * (lum - 128) + 128 + bright;
          lum = Math.max(0, Math.min(255, lum));
          const norm = invert ? 255 - lum : lum;
          const idx = Math.min(ramp.length - 1, Math.floor(norm / 256 * ramp.length));
          const ch = ramp[idx];
          line += ch;
          if (tones) tones[y * cols + x] = r << 16 | g << 8 | b;
          if (colorize) {
            const esc = ch === "<" ? "&lt;" : ch === ">" ? "&gt;" : ch === "&" ? "&amp;" : ch;
            colorLine += `<span style="color:rgb(${r},${g},${b})">${esc}</span>`;
          }
        }
        lines.push(line);
        if (colorize) colorLines.push(colorLine);
      }
      plainText = lines.join("\n");
      cellColors = tones;
      offerText();
      const wantEffect = ($("#aaEffect").value ?? "none") !== "none";
      if (wantEffect) {
        out.hidden = true;
        stageCanvas.hidden = false;
        paintCanvas({ cols, rows, text: plainText, colors: tones });
        say(t("asciiart.status.done", {
          cols,
          rows,
          chars: plainText.length.toLocaleString(locale())
        }), "ok");
        return;
      }
      out.hidden = false;
      stageCanvas.hidden = true;
      if (colorize) {
        out.innerHTML = colorLines.join("\n");
      } else {
        out.textContent = plainText;
      }
      say(t("asciiart.status.done", {
        cols,
        rows,
        chars: plainText.length.toLocaleString(locale())
      }), "ok");
    }
    function load(src, label) {
      return loadImage(src).then((img) => {
        image = img;
        nameEl.textContent = `${label}, ${img.naturalWidth}\xD7${img.naturalHeight}`;
        Toolbox.trackUse?.("convert");
        render();
        return true;
      }).catch(() => {
        say(t("asciiart.err.read"), "error");
        return false;
      });
    }
    function loadFile(files) {
      const file = files[0];
      if (file.type.startsWith("video/")) return loadVideo(file);
      if (!file.type.startsWith("image/")) {
        say(t("asciiart.err.notMedia"), "error");
        return Promise.resolve(false);
      }
      resetVideo();
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => void load(String(reader.result), file.name).then(resolve);
        reader.onerror = () => resolve(false);
        reader.readAsDataURL(file);
      });
    }
    function resetVideo() {
      stopLoop();
      player?.dispose();
      player = null;
      current2 = null;
      cellColors = null;
      baked = null;
      if (video) URL.revokeObjectURL(video.src);
      video = null;
      videoBox.hidden = true;
      stageCanvas.hidden = true;
      out.hidden = false;
      seek.disabled = true;
      playBtn.disabled = true;
      gifBtn.hidden = true;
      babBtn.hidden = true;
    }
    function loadVideo(file) {
      resetVideo();
      image = null;
      publish(null);
      const element = document.createElement("video");
      element.muted = true;
      element.playsInline = true;
      element.preload = "auto";
      attachMedia(element, file);
      return new Promise((resolve) => {
        element.addEventListener("loadedmetadata", () => {
          video = element;
          videoBox.hidden = false;
          const seconds = Number.isFinite(element.duration) ? element.duration : 0;
          const span = $("#aaSpan");
          span.max = String(Math.max(1, Math.ceil(seconds)));
          span.value = String(Math.max(1, Math.min(10, Math.floor(seconds) || 1)));
          $("#aaSpanVal").textContent = t("asciiart.value.seconds", { n: span.value });
          nameEl.textContent = t("asciiart.name.video", {
            name: file.name,
            w: element.videoWidth,
            h: element.videoHeight,
            sec: seconds.toFixed(1)
          });
          out.textContent = t("asciiart.out.bakeFirst");
          say(t("asciiart.status.videoIdle"));
          resolve(true);
        });
        element.addEventListener("error", () => {
          say(t("asciiart.err.video"), "error");
          resolve(false);
        });
      });
    }
    container.querySelectorAll('input[type="range"], select, input[type="checkbox"]').forEach((el) => {
      el.addEventListener("input", () => {
        $("#aaWidthVal").textContent = t("asciiart.value.chars", { n: widthInput.value });
        $("#aaBrightVal").textContent = $("#aaBright").value;
        $("#aaContrastVal").textContent = $("#aaContrast").value;
        $("#aaFpsVal").textContent = $("#aaFps").value;
        $("#aaSpanVal").textContent = t("asciiart.value.seconds", { n: $("#aaSpan").value });
        if (baked) mount2(baked);
        if (current2 && !raf) paintCanvas(current2);
        render();
      });
      el.addEventListener("change", render);
    });
    bakeBtn.onclick = () => void bake();
    playBtn.onclick = () => {
      if (!player) return;
      if (raf) {
        player.pause(performance.now());
        stopLoop();
      } else {
        player.play(performance.now());
        startLoop();
      }
    };
    seek.addEventListener("input", () => {
      if (!player) return;
      player.seek(parseInt(seek.value, 10) / Math.max(1, clipFps), performance.now());
      const wasStopped = raf === 0;
      if (wasStopped) {
        player.play(performance.now());
        player.tick(performance.now());
        player.pause(performance.now());
      }
    });
    $("#aaCopy").onclick = async () => {
      if (!plainText) return;
      await Toolbox.copyText?.(plainText, { message: t("asciiart.copy.done") });
    };
    $("#aaPng").onclick = () => {
      if (!stageCanvas.hidden) {
        Toolbox.trackUse?.("save-png");
        downloadUrl(stageCanvas.toDataURL("image/png"), "ascii-frame.png");
        return;
      }
      if (!plainText) return;
      const lines = plainText.split("\n");
      const fontSize = 10;
      const lineHeight = fontSize;
      const charWidth = fontSize * 0.6;
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(lines[0].length * charWidth) + 20;
      canvas.height = lines.length * lineHeight + 20;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const invert = $("#aaInvert").checked;
      ctx.fillStyle = invert ? "#000" : "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = invert ? "#fff" : "#000";
      ctx.font = `${fontSize}px monospace`;
      ctx.textBaseline = "top";
      lines.forEach((line, i) => ctx.fillText(line, 10, 10 + i * lineHeight));
      Toolbox.trackUse?.("save-png");
      downloadUrl(canvas.toDataURL("image/png"), "ascii-art.png");
    };
    const save = download;
    $("#aaAnsi").onclick = async () => {
      if (!plainText) return;
      const cols = current2 ? current2.cols : parseInt(widthInput.value, 10);
      const text = toAnsi(plainText, cols, cellColors);
      Toolbox.trackUse?.("copy-ansi");
      await Toolbox.copyText?.(text, {
        message: cellColors ? t("asciiart.copy.ansi") : t("asciiart.copy.ansiPlain")
      });
    };
    babBtn.onclick = () => {
      if (!baked) return;
      Toolbox.trackUse?.("save-bab");
      save(new Blob([baked.slice().buffer], { type: "application/octet-stream" }), "ascii-video.bab");
    };
    gifBtn.onclick = async () => {
      const gif = getKarmoGif();
      if (!player || !gif || clipFrames <= 0) {
        say(t("asciiart.err.gif"), "error");
        return;
      }
      const wasPlaying = raf !== 0;
      stopLoop();
      gifBtn.disabled = true;
      try {
        const ctx = stageCanvas.getContext("2d");
        if (!ctx) throw new Error("no ctx");
        const delayMs = Math.round(1e3 / Math.max(1, clipFps));
        const frames = [];
        const now = performance.now();
        for (let i = 0; i < clipFrames; i++) {
          player.seek(i / Math.max(1, clipFps), now);
          player.play(now);
          player.tick(now);
          player.pause(now);
          frames.push({ data: ctx.getImageData(0, 0, stageCanvas.width, stageCanvas.height).data, delayMs });
          if (i % 8 === 7) {
            say(t("asciiart.status.gifFrames", { done: i + 1, total: clipFrames }));
            await new Promise((r) => setTimeout(r, 0));
          }
        }
        const blob = await gif.encodeAsync({
          width: stageCanvas.width,
          height: stageCanvas.height,
          frames,
          onProgress: (ratio) => {
            say(t("asciiart.status.gifPacking", { pct: Math.round(ratio * 100) }));
          }
        });
        save(blob, "ascii-video.gif");
        Toolbox.trackUse?.("save-gif");
        say(t("asciiart.status.gifDone", {
          kb: Math.max(1, Math.round(blob.size / 1024)).toLocaleString(locale())
        }), "ok");
      } catch {
        say(t("asciiart.err.gif"), "error");
      } finally {
        gifBtn.disabled = false;
        if (wasPlaying && player) {
          player.play(performance.now());
          startLoop();
        }
      }
    };
    $("#aaSample").onclick = () => {
      resetVideo();
      const c = document.createElement("canvas");
      c.width = 240;
      c.height = 240;
      const g = c.getContext("2d");
      if (!g) return;
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, 240, 240);
      const grad = g.createRadialGradient(100, 90, 10, 120, 120, 130);
      grad.addColorStop(0, "#ffe08a");
      grad.addColorStop(1, "#1a1a2e");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(120, 120, 90, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#12151c";
      g.beginPath();
      g.moveTo(20, 240);
      g.lineTo(110, 110);
      g.lineTo(200, 240);
      g.closePath();
      g.fill();
      void load(c.toDataURL("image/png"), t("asciiart.sample.name")).then((ok) => {
        if (ok) open();
      });
    };
    return { load: loadFile };
  }
  defineTool({
    id: "asciiart",
    namespace: "asciiart",
    tabLabel: () => t("asciiart.tab", void 0, "\uC544\uC2A4\uD0A4 \uC544\uD2B8"),
    ids: { drop: "aaDrop", file: "aaFile", status: "aaStatus", save: "aaTxt" },
    accept: "image/*,video/*",
    live: true,
    dropLabel: () => t("asciiart.drop.label"),
    dropHint: () => t("asciiart.status.idle"),
    saveLabel: () => t("asciiart.btn.txt"),
    receive: () => `<div class="tool-chips"><button class="btn btn-ghost" id="aaSample" type="button">${escapeHtml(t("asciiart.btn.sample"))}</button></div>`,
    body: () => `
    <div class="tool-status" id="aaName"></div>
    <div class="field-group">
      <div class="tool-grid-2">
        <div>
          <div class="tool-sublabel">${escapeHtml(t("asciiart.label.width"))} <span id="aaWidthVal" class="range-value">${escapeHtml(
      t("asciiart.value.chars", { n: 100 })
    )}</span></div>
          <input type="range" id="aaWidth" aria-label="${escapeHtml(t("asciiart.label.width"))}" min="20" max="300" step="2" value="100">
        </div>
        <div>
          <div class="tool-sublabel">${escapeHtml(t("asciiart.label.effect"))}</div>
          <select id="aaEffect" aria-label="${escapeHtml(t("asciiart.label.effect"))}">
            <option value="none">${escapeHtml(t("asciiart.effect.none"))}</option>
            <option value="neon">${escapeHtml(t("asciiart.effect.neon"))}</option>
            <option value="crt">${escapeHtml(t("asciiart.effect.crt"))}</option>
            <option value="bloom">${escapeHtml(t("asciiart.effect.bloom"))}</option>
            <option value="ink">${escapeHtml(t("asciiart.effect.ink"))}</option>
          </select>
        </div>
        <div>
          <div class="tool-sublabel">${escapeHtml(t("asciiart.label.ramp"))}</div>
          <select id="aaRamp" aria-label="${escapeHtml(t("asciiart.label.ramp"))}">
            <option value="detail">${escapeHtml(t("asciiart.ramp.detail"))}</option>
            <option value="block">${escapeHtml(t("asciiart.ramp.block"))}</option>
            <option value="simple">${escapeHtml(t("asciiart.ramp.simple"))}</option>
            <option value="binary">${escapeHtml(t("asciiart.ramp.binary"))}</option>
            <option value="braille">${escapeHtml(t("asciiart.ramp.braille"))}</option>
          </select>
        </div>
      </div>
      <div class="tool-grid-2">
        <div>
          <div class="tool-sublabel">${escapeHtml(t("asciiart.label.bright"))} <span id="aaBrightVal" class="range-value">0</span></div>
          <input type="range" id="aaBright" aria-label="${escapeHtml(t("asciiart.label.bright"))}" min="-100" max="100" value="0">
        </div>
        <div>
          <div class="tool-sublabel">${escapeHtml(t("asciiart.label.contrast"))} <span id="aaContrastVal" class="range-value">0</span></div>
          <input type="range" id="aaContrast" aria-label="${escapeHtml(t("asciiart.label.contrast"))}" min="-100" max="100" value="0">
        </div>
      </div>
      <div style="display:flex; gap:14px; flex-wrap:wrap;">
        <label class="tool-checkline">
          <input type="checkbox" id="aaInvert"> ${escapeHtml(t("asciiart.opt.invert"))}
        </label>
        <label class="tool-checkline">
          <input type="checkbox" id="aaColor"> ${escapeHtml(t("asciiart.opt.color"))}
        </label>
      </div>
    </div>

    <div class="field-group" id="aaVideoBox" hidden>
      <div class="tool-grid-2">
        <div>
          <div class="tool-sublabel">${escapeHtml(t("asciiart.label.fps"))} <span id="aaFpsVal" class="range-value">12</span></div>
          <input type="range" id="aaFps" aria-label="${escapeHtml(t("asciiart.label.fps"))}" min="4" max="30" step="1" value="12">
        </div>
        <div>
          <div class="tool-sublabel">${escapeHtml(t("asciiart.label.span"))} <span id="aaSpanVal" class="range-value">10s</span></div>
          <input type="range" id="aaSpan" aria-label="${escapeHtml(t("asciiart.label.span"))}" min="1" max="60" step="1" value="10">
        </div>
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
        <button class="btn btn-primary" id="aaBake">${escapeHtml(t("asciiart.btn.bake"))}</button>
        <button class="btn btn-secondary" id="aaPlay" disabled>${escapeHtml(t("asciiart.btn.play"))}</button>
        <input type="range" id="aaSeek" aria-label="${escapeHtml(t("asciiart.label.seek"))}" min="0" max="0" value="0" style="flex:1; min-width:140px;" disabled>
      </div>
    </div>
    <pre id="aaOut" class="aa-out">${escapeHtml(t("asciiart.out.empty"))}</pre>
    <canvas id="aaCanvas" class="aa-canvas" hidden></canvas>`,
    result: () => "",
    resultActions: () => `
    <button class="btn btn-secondary" id="aaCopy">${escapeHtml(t("asciiart.btn.copy"))}</button>
    <button class="btn btn-secondary" id="aaPng">${escapeHtml(t("asciiart.btn.png"))}</button>
    <button class="btn btn-secondary" id="aaAnsi">${escapeHtml(t("asciiart.btn.ansi"))}</button>
    <button class="btn btn-secondary" id="aaGif" hidden>${escapeHtml(t("asciiart.btn.gif"))}</button>
    <button class="btn btn-ghost" id="aaBab" hidden>${escapeHtml(t("asciiart.btn.bab"))}</button>`,
    setup
  });
})();
