"use strict";
(() => {
  // src/widgets/tools/gifenc.ts
  (function() {
    class ByteSink {
      constructor() {
        this.chunks = [];
      }
      byte(v) {
        this.chunks.push(v & 255);
      }
      short(v) {
        this.chunks.push(v & 255, v >> 8 & 255);
      }
      str(s) {
        for (let i = 0; i < s.length; i++) this.chunks.push(s.charCodeAt(i) & 255);
      }
      bytes(arr) {
        for (let i = 0; i < arr.length; i++) this.chunks.push(arr[i] & 255);
      }
      toUint8() {
        return new Uint8Array(this.chunks);
      }
    }
    function medianCut(sample, maxColors) {
      const count = sample.length / 3;
      const all = [];
      for (let i = 0; i < count; i++) all.push(i);
      const measure = (pixels) => {
        let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
        for (const p of pixels) {
          const r = sample[p * 3], g = sample[p * 3 + 1], b = sample[p * 3 + 2];
          if (r < rMin) rMin = r;
          if (r > rMax) rMax = r;
          if (g < gMin) gMin = g;
          if (g > gMax) gMax = g;
          if (b < bMin) bMin = b;
          if (b > bMax) bMax = b;
        }
        return { pixels, rMin, rMax, gMin, gMax, bMin, bMax };
      };
      let boxes = [measure(all)];
      while (boxes.length < maxColors) {
        let target = -1;
        let widest = 0;
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i];
          if (b.pixels.length < 2) continue;
          const span = Math.max(b.rMax - b.rMin, b.gMax - b.gMin, b.bMax - b.bMin);
          if (span > widest) {
            widest = span;
            target = i;
          }
        }
        if (target < 0 || widest === 0) break;
        const box = boxes[target];
        const rSpan = box.rMax - box.rMin, gSpan = box.gMax - box.gMin, bSpan = box.bMax - box.bMin;
        const axis = rSpan >= gSpan && rSpan >= bSpan ? 0 : gSpan >= bSpan ? 1 : 2;
        const sorted = box.pixels.slice().sort((x, y) => sample[x * 3 + axis] - sample[y * 3 + axis]);
        const mid = sorted.length >> 1;
        boxes.splice(target, 1, measure(sorted.slice(0, mid)), measure(sorted.slice(mid)));
      }
      return boxes.map((b) => {
        let r = 0, g = 0, bl = 0;
        for (const p of b.pixels) {
          r += sample[p * 3];
          g += sample[p * 3 + 1];
          bl += sample[p * 3 + 2];
        }
        const n = Math.max(1, b.pixels.length);
        return [Math.round(r / n), Math.round(g / n), Math.round(bl / n)];
      });
    }
    function lzw(indices, minCodeSize) {
      const clearCode = 1 << minCodeSize;
      const eoiCode = clearCode + 1;
      let codeSize = minCodeSize + 1;
      let next = eoiCode + 1;
      let dict = /* @__PURE__ */ new Map();
      const out = [];
      let cur = 0;
      let curBits = 0;
      const emit = (code) => {
        cur |= code << curBits;
        curBits += codeSize;
        while (curBits >= 8) {
          out.push(cur & 255);
          cur >>= 8;
          curBits -= 8;
        }
      };
      const reset = () => {
        dict = /* @__PURE__ */ new Map();
        codeSize = minCodeSize + 1;
        next = eoiCode + 1;
      };
      emit(clearCode);
      reset();
      let prefix = String(indices[0]);
      for (let i = 1; i < indices.length; i++) {
        const k = indices[i];
        const combined = prefix + "," + k;
        if (dict.has(combined)) {
          prefix = combined;
          continue;
        }
        emit(prefix.indexOf(",") < 0 ? Number(prefix) : dict.get(prefix));
        if (next < 4096) {
          dict.set(combined, next++);
          if (next > 1 << codeSize && codeSize < 12) codeSize++;
        } else {
          emit(clearCode);
          reset();
        }
        prefix = String(k);
      }
      emit(prefix.indexOf(",") < 0 ? Number(prefix) : dict.get(prefix));
      emit(eoiCode);
      if (curBits > 0) out.push(cur & 255);
      return out;
    }
    function blocks(sink, data) {
      for (let i = 0; i < data.length; i += 255) {
        const chunk = data.slice(i, i + 255);
        sink.byte(chunk.length);
        sink.bytes(chunk);
      }
      sink.byte(0);
    }
    function start(opts) {
      const { width, height, frames } = opts;
      const maxColors = Math.max(4, Math.min(255, opts.maxColors ?? 128));
      const dither = opts.dither !== false;
      const step = Math.max(1, Math.floor(width * height * frames.length / 24e3));
      const sampleList = [];
      for (const f of frames) {
        for (let p = 0; p < width * height; p += step) {
          sampleList.push(f.data[p * 4], f.data[p * 4 + 1], f.data[p * 4 + 2]);
        }
      }
      const palette = medianCut(new Uint8Array(sampleList), maxColors);
      const transparentIndex = palette.length;
      const tableSize = Math.max(2, 1 << Math.ceil(Math.log2(Math.max(2, palette.length + 1))));
      const cache = /* @__PURE__ */ new Map();
      const nearest = (r, g, b) => {
        const key = r >> 2 << 12 | g >> 2 << 6 | b >> 2;
        const hit = cache.get(key);
        if (hit !== void 0) return hit;
        let best = 0;
        let bestDist = Infinity;
        for (let i = 0; i < palette.length; i++) {
          const dr = r - palette[i][0], dg = g - palette[i][1], db = b - palette[i][2];
          const dist = dr * dr * 3 + dg * dg * 6 + db * db * 1;
          if (dist < bestDist) {
            bestDist = dist;
            best = i;
          }
        }
        cache.set(key, best);
        return best;
      };
      const sink = new ByteSink();
      sink.str("GIF89a");
      sink.short(width);
      sink.short(height);
      sink.byte(128 | Math.log2(tableSize) - 1);
      sink.byte(0);
      sink.byte(0);
      for (let i = 0; i < tableSize; i++) {
        const c = palette[i] || [0, 0, 0];
        sink.byte(c[0]);
        sink.byte(c[1]);
        sink.byte(c[2]);
      }
      if (opts.loop !== false) {
        sink.byte(33);
        sink.byte(255);
        sink.byte(11);
        sink.str("NETSCAPE2.0");
        sink.byte(3);
        sink.byte(1);
        sink.short(0);
        sink.byte(0);
      }
      let prev = null;
      const encodeFrame = (frame, fi) => {
        const indices = new Uint8Array(width * height);
        const work = dither ? new Float32Array(width * height * 3) : null;
        if (work) {
          for (let i = 0; i < width * height; i++) {
            work[i * 3] = frame.data[i * 4];
            work[i * 3 + 1] = frame.data[i * 4 + 1];
            work[i * 3 + 2] = frame.data[i * 4 + 2];
          }
        }
        let usesTransparent = false;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const i = y * width + x;
            if (prev && prev[i * 4] === frame.data[i * 4] && prev[i * 4 + 1] === frame.data[i * 4 + 1] && prev[i * 4 + 2] === frame.data[i * 4 + 2]) {
              indices[i] = transparentIndex;
              usesTransparent = true;
              continue;
            }
            let r, g, b;
            if (work) {
              r = Math.max(0, Math.min(255, work[i * 3]));
              g = Math.max(0, Math.min(255, work[i * 3 + 1]));
              b = Math.max(0, Math.min(255, work[i * 3 + 2]));
            } else {
              r = frame.data[i * 4];
              g = frame.data[i * 4 + 1];
              b = frame.data[i * 4 + 2];
            }
            const idx = nearest(r, g, b);
            indices[i] = idx;
            if (work) {
              const er = r - palette[idx][0], eg = g - palette[idx][1], eb = b - palette[idx][2];
              const spread = (nx, ny, w) => {
                if (nx < 0 || nx >= width || ny >= height) return;
                const n = (ny * width + nx) * 3;
                work[n] += er * w;
                work[n + 1] += eg * w;
                work[n + 2] += eb * w;
              };
              spread(x + 1, y, 7 / 16);
              spread(x - 1, y + 1, 3 / 16);
              spread(x, y + 1, 5 / 16);
              spread(x + 1, y + 1, 1 / 16);
            }
          }
        }
        sink.byte(33);
        sink.byte(249);
        sink.byte(4);
        sink.byte(1 << 2 | (usesTransparent ? 1 : 0));
        sink.short(Math.max(2, Math.round(frame.delayMs / 10)));
        sink.byte(usesTransparent ? transparentIndex : 0);
        sink.byte(0);
        sink.byte(44);
        sink.short(0);
        sink.short(0);
        sink.short(width);
        sink.short(height);
        sink.byte(0);
        const minCodeSize = Math.max(2, Math.ceil(Math.log2(tableSize)));
        sink.byte(minCodeSize);
        blocks(sink, lzw(indices, minCodeSize));
        prev = frame.data;
        opts.onProgress?.((fi + 1) / frames.length);
      };
      return {
        /** 한 장씩 진행한다. 다 끝나면 `null` 대신 완성된 파일을 돌려준다. */
        step(fi) {
          if (fi < frames.length) {
            encodeFrame(frames[fi], fi);
            return null;
          }
          sink.byte(59);
          return new Blob([sink.toUint8()], { type: "image/gif" });
        },
        count: frames.length
      };
    }
    function encode(opts) {
      const job = start(opts);
      for (let i = 0; i < job.count; i++) job.step(i);
      return job.step(job.count);
    }
    async function encodeAsync(opts) {
      const job = start(opts);
      for (let i = 0; i < job.count; i++) {
        job.step(i);
        if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
      }
      return job.step(job.count);
    }
    window.KarmoGif = {
      encode,
      encodeAsync
    };
  })();
})();
