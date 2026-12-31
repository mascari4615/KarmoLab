"use strict";
(() => {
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
  async function encode(canvas, format = "png", quality = 0.9, background = "#fff") {
    let src = canvas;
    if (format === "jpeg") {
      const c = document.createElement("canvas");
      c.width = canvas.width;
      c.height = canvas.height;
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("\uCE94\uBC84\uC2A4\uB97C \uBABB \uC501\uB2C8\uB2E4");
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(canvas, 0, 0);
      src = c;
    }
    return await new Promise((res, rej) => {
      src.toBlob((b) => b ? res(b) : rej(new Error("\uB0B4\uBCF4\uB0B4\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4")), `image/${format}`, quality);
    });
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

  // ../karmolab/src/lib/tick.ts
  function intervalWhileVisible(fn, ms, options = {}) {
    let timer = null;
    let disposed = false;
    const start = () => {
      if (disposed || timer !== null) return;
      timer = window.setInterval(fn, ms);
    };
    const stopTimer = () => {
      if (timer === null) return;
      window.clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => {
      if (disposed) return;
      if (document.hidden) {
        stopTimer();
        return;
      }
      if (options.refreshOnResume !== false) fn();
      start();
    };
    document.addEventListener("visibilitychange", onVisibility);
    if (!document.hidden) start();
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      stopTimer();
    };
  }

  // ../karmolab/src/lib/ui-zoom.ts
  function uiZoom(el) {
    if (typeof getComputedStyle !== "function") return 1;
    let z = 1;
    for (let n = el; n; n = n.parentElement) {
      const v = parseFloat(getComputedStyle(n).zoom || "1");
      if (v > 0) z *= v;
    }
    return z > 0 ? z : 1;
  }

  // src/widgets/meok/doc.ts
  var BLEND_MODES = [
    "normal",
    "multiply",
    "screen",
    "overlay",
    "darken",
    "lighten",
    "color-dodge",
    "color-burn",
    "hard-light",
    "soft-light",
    "difference",
    "exclusion"
  ];
  var seq = 0;
  var nextId = (prefix = "L") => prefix + (seq += 1).toString(36) + Math.random().toString(36).slice(2, 6);
  function createSurface(w, h, fill2) {
    const width = Math.max(1, w | 0);
    const height = Math.max(1, h | 0);
    const data = new Uint8ClampedArray(width * height * 4);
    if (fill2) {
      for (let i = 0; i < data.length; i += 4) {
        data[i] = fill2[0];
        data[i + 1] = fill2[1];
        data[i + 2] = fill2[2];
        data[i + 3] = fill2[3];
      }
    }
    return { w: width, h: height, data };
  }
  var cloneSurface = (s) => ({ w: s.w, h: s.h, data: new Uint8ClampedArray(s.data) });
  function createLayer(doc, name, opts = {}) {
    const cels = new Array(Math.max(1, doc.frames)).fill(null);
    cels[0] = createSurface(doc.w, doc.h);
    return {
      id: nextId(),
      name,
      visible: true,
      locked: false,
      opacity: 1,
      blend: "normal",
      clip: false,
      mask: null,
      cels,
      ...opts
    };
  }
  function createDoc(w = 1024, h = 1024, name = "untitled") {
    const base = {
      w: Math.max(1, w | 0),
      h: Math.max(1, h | 0),
      layers: [],
      frames: 1,
      fps: 12,
      activeLayer: null,
      activeFrame: 0,
      grid: 0,
      palette: [],
      name
    };
    const layer = createLayer(base, "Layer 1");
    base.layers.push(layer);
    base.activeLayer = layer.id;
    return base;
  }
  function celAt(layer, frame) {
    for (let i = Math.min(frame, layer.cels.length - 1); i >= 0; i -= 1) {
      const cel = layer.cels[i];
      if (cel) return cel;
    }
    return null;
  }
  var isHold = (layer, frame) => !layer.cels[frame];
  function ensureCel(doc, layer, frame) {
    const own = layer.cels[frame];
    if (own) return own;
    const held = celAt(layer, frame);
    const fresh = held ? cloneSurface(held) : createSurface(doc.w, doc.h);
    layer.cels[frame] = fresh;
    return fresh;
  }
  var findLayer = (doc, id) => id ? doc.layers.find((l) => l.id === id) || null : null;
  var activeLayer = (doc) => findLayer(doc, doc.activeLayer);
  function addLayer(doc, name, above) {
    const layer = createLayer(doc, name || "Layer " + (doc.layers.length + 1));
    const at = above ? doc.layers.findIndex((l) => l.id === above) : -1;
    if (at >= 0) doc.layers.splice(at + 1, 0, layer);
    else doc.layers.push(layer);
    doc.activeLayer = layer.id;
    return layer;
  }
  function removeLayer(doc, id) {
    if (doc.layers.length <= 1) return false;
    const at = doc.layers.findIndex((l) => l.id === id);
    if (at < 0) return false;
    doc.layers.splice(at, 1);
    if (doc.activeLayer === id) doc.activeLayer = doc.layers[Math.min(at, doc.layers.length - 1)].id;
    return true;
  }
  function moveLayer(doc, id, to) {
    const at = doc.layers.findIndex((l) => l.id === id);
    const dest = Math.max(0, Math.min(doc.layers.length - 1, to | 0));
    if (at < 0 || at === dest) return false;
    const picked = doc.layers.splice(at, 1)[0];
    doc.layers.splice(dest, 0, picked);
    return true;
  }
  function mergeDown(doc, id, composite2) {
    const at = doc.layers.findIndex((l) => l.id === id);
    if (at <= 0) return false;
    const upper = doc.layers[at];
    const lower = doc.layers[at - 1];
    const baked = [];
    for (let f = 0; f < doc.frames; f += 1) {
      baked.push(composite2(doc, f, [{ ...lower, clip: false }, upper]));
    }
    baked.forEach((surface, f) => {
      lower.cels[f] = surface;
    });
    lower.mask = null;
    lower.opacity = 1;
    lower.blend = "normal";
    doc.layers.splice(at, 1);
    if (doc.activeLayer === id) doc.activeLayer = lower.id;
    return true;
  }
  function setFrameCount(doc, count) {
    const next = Math.max(1, Math.min(512, count | 0));
    doc.layers.forEach((layer) => {
      if (next > layer.cels.length) {
        while (layer.cels.length < next) layer.cels.push(null);
      } else {
        layer.cels.length = next;
      }
    });
    doc.frames = next;
    doc.activeFrame = Math.min(doc.activeFrame, next - 1);
  }
  function insertFrame(doc, at, copy = false) {
    const index = Math.max(0, Math.min(doc.frames, at | 0));
    doc.layers.forEach((layer) => {
      const source = copy ? celAt(layer, Math.max(0, index - 1)) : null;
      layer.cels.splice(index, 0, source ? cloneSurface(source) : null);
    });
    doc.frames += 1;
    doc.activeFrame = index;
  }
  function removeFrame(doc, at) {
    if (doc.frames <= 1) return false;
    const index = Math.max(0, Math.min(doc.frames - 1, at | 0));
    doc.layers.forEach((layer) => {
      const own = layer.cels[index];
      if (own && index + 1 < layer.cels.length && !layer.cels[index + 1]) layer.cels[index + 1] = own;
      layer.cels.splice(index, 1);
    });
    doc.frames -= 1;
    doc.activeFrame = Math.min(doc.activeFrame, doc.frames - 1);
    return true;
  }

  // src/widgets/meok/brush.ts
  var defaultBrush = () => ({
    size: 24,
    hardness: 0.8,
    opacity: 1,
    flow: 1,
    spacing: 0.12,
    smoothing: 0.4,
    mode: "paint",
    pixel: false,
    grid: 1,
    color: [24, 24, 32],
    pressureSize: 1,
    pressureFlow: 0.35
  });
  var clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
  var Stroke = class {
    constructor(surface, settings, selection) {
      this.last = null;
      /** 보정된(끌려오는) 커서 자리 */
      this.eased = null;
      /** 도장 간격을 채우고 남은 거리 */
      this.carry = 0;
      this.minX = Infinity;
      this.minY = Infinity;
      this.maxX = -Infinity;
      this.maxY = -Infinity;
      /** 지난 `flush` 뒤로 **새로 바뀐** 자리. 굽는 것은 여기까지다. */
      this.pendMinX = Infinity;
      this.pendMinY = Infinity;
      this.pendMaxX = -Infinity;
      this.pendMaxY = -Infinity;
      this.surface = surface;
      this.base = cloneSurface(surface);
      this.settings = { ...settings };
      this.mask = new Float32Array(surface.w * surface.h);
      this.selection = selection && selection.length === surface.w * surface.h ? selection : null;
    }
    /** 이 획이 건드린 사각형. 아무것도 안 그렸으면 null. */
    get dirty() {
      if (this.maxX < this.minX) return null;
      return { x: this.minX, y: this.minY, w: this.maxX - this.minX + 1, h: this.maxY - this.minY + 1 };
    }
    begin(point) {
      const start = this.snap(point);
      this.last = start;
      this.eased = start;
      this.carry = 0;
      this.stamp(start);
      this.flush();
    }
    move(point) {
      if (!this.last || !this.eased) return this.begin(point);
      const target = this.snap(point);
      const k = 1 - Math.min(0.95, Math.max(0, this.settings.smoothing));
      const eased = {
        x: this.eased.x + (target.x - this.eased.x) * k,
        y: this.eased.y + (target.y - this.eased.y) * k,
        pressure: target.pressure
      };
      this.eased = eased;
      this.line(this.last, this.settings.pixel ? this.snap(eased) : eased);
      this.last = this.settings.pixel ? this.snap(eased) : eased;
      this.flush();
    }
    /** 손을 뗀다. 굳힌 결과는 이미 `surface` 에 들어 있다. */
    end() {
      this.last = null;
      this.eased = null;
    }
    /** 픽셀 모드면 격자 한가운데로 붙인다. */
    snap(point) {
      if (!this.settings.pixel) return point;
      const g = Math.max(1, this.settings.grid | 0);
      return {
        x: Math.floor(point.x / g) * g + g / 2,
        y: Math.floor(point.y / g) * g + g / 2,
        pressure: point.pressure
      };
    }
    /** 두 점 사이를 간격만큼 띄워 도장으로 채운다. 빠르게 그어도 점선이 안 된다. */
    line(from, to) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const distance = Math.hypot(dx, dy);
      if (distance <= 0) return;
      const step = Math.max(
        this.settings.pixel ? Math.max(1, this.settings.grid) : 0.5,
        this.settings.size * Math.max(0.01, this.settings.spacing)
      );
      let travelled = step - this.carry;
      while (travelled <= distance) {
        const t2 = travelled / distance;
        this.stamp({
          x: from.x + dx * t2,
          y: from.y + dy * t2,
          pressure: (from.pressure ?? 1) + ((to.pressure ?? 1) - (from.pressure ?? 1)) * t2
        });
        travelled += step;
      }
      this.carry = distance - (travelled - step);
    }
    /** 도장 한 번. 획 마스크에 `max` 로 쌓는다(겹쳐도 안 진해진다). */
    stamp(point) {
      const s = this.settings;
      const pressure = clamp01(point.pressure ?? 1);
      const sizeScale = 1 - s.pressureSize + s.pressureSize * pressure;
      const radius = Math.max(s.pixel ? Math.max(1, s.grid) / 2 : 0.5, s.size * sizeScale / 2);
      const flow = clamp01(s.flow * (1 - s.pressureFlow + s.pressureFlow * pressure));
      if (flow <= 0) return;
      const x0 = Math.max(0, Math.floor(point.x - radius));
      const x1 = Math.min(this.surface.w - 1, Math.ceil(point.x + radius));
      const y0 = Math.max(0, Math.floor(point.y - radius));
      const y1 = Math.min(this.surface.h - 1, Math.ceil(point.y + radius));
      const inner = radius * clamp01(s.hardness);
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          let cover;
          if (s.pixel) {
            const g = Math.max(1, s.grid | 0);
            const cx = Math.floor(point.x / g) * g;
            const cy = Math.floor(point.y / g) * g;
            cover = x >= cx && x < cx + g && y >= cy && y < cy + g ? 1 : 0;
          } else {
            const distance = Math.hypot(x + 0.5 - point.x, y + 0.5 - point.y);
            if (distance > radius) continue;
            cover = radius <= inner ? 1 : clamp01((radius - distance) / Math.max(1e-4, radius - inner));
            if (s.hardness >= 1) cover = clamp01(radius + 0.5 - distance);
          }
          if (cover <= 0) continue;
          const index = y * this.surface.w + x;
          if (this.selection) {
            cover *= this.selection[index] / 255;
            if (cover <= 0) continue;
          }
          const next = Math.max(this.mask[index], cover * flow);
          if (next === this.mask[index]) continue;
          this.mask[index] = next;
          if (x < this.minX) this.minX = x;
          if (x > this.maxX) this.maxX = x;
          if (y < this.minY) this.minY = y;
          if (y > this.maxY) this.maxY = y;
          if (x < this.pendMinX) this.pendMinX = x;
          if (x > this.pendMaxX) this.pendMaxX = x;
          if (y < this.pendMinY) this.pendMinY = y;
          if (y > this.pendMaxY) this.pendMaxY = y;
        }
      }
    }
    /**
     * **이번에 새로 바뀐 자리만** 원본 더하기 획 마스크로 다시 굽기.
     *
     * 예전에는 획이 지나온 자리 전체를 매번 다시 구웠다. 그래서 획이 길수록 한 번의 굽기가
     * 커졌다 (1024^2 에서 한 획 100번 움직일 때 뒤쪽 구간이 앞쪽의 2.2배). 마스크가 실제로
     * 달라진 픽셀은 붓 크기만 하므로, 그 자리만 다시 구우면 획 길이와 무관.
     * 되돌리기 패치가 보는 `dirty` 는 그대로 누적 범위.
     */
    flush() {
      if (this.pendMaxX < this.pendMinX) return;
      const rect = {
        x: this.pendMinX,
        y: this.pendMinY,
        w: this.pendMaxX - this.pendMinX + 1,
        h: this.pendMaxY - this.pendMinY + 1
      };
      this.pendMinX = Infinity;
      this.pendMinY = Infinity;
      this.pendMaxX = -Infinity;
      this.pendMaxY = -Infinity;
      const s = this.settings;
      const [r, g, b] = s.color;
      const out = this.surface.data;
      const base = this.base.data;
      for (let y = rect.y; y < rect.y + rect.h; y += 1) {
        for (let x = rect.x; x < rect.x + rect.w; x += 1) {
          const p = y * this.surface.w + x;
          const alpha = clamp01(this.mask[p] * s.opacity);
          const i = p * 4;
          if (alpha <= 0) {
            out[i] = base[i];
            out[i + 1] = base[i + 1];
            out[i + 2] = base[i + 2];
            out[i + 3] = base[i + 3];
            continue;
          }
          if (s.mode === "erase") {
            out[i] = base[i];
            out[i + 1] = base[i + 1];
            out[i + 2] = base[i + 2];
            out[i + 3] = base[i + 3] * (1 - alpha);
            continue;
          }
          const ab = base[i + 3] / 255;
          const ao = alpha + ab * (1 - alpha);
          out[i] = (r * alpha + base[i] * ab * (1 - alpha)) / ao;
          out[i + 1] = (g * alpha + base[i + 1] * ab * (1 - alpha)) / ao;
          out[i + 2] = (b * alpha + base[i + 2] * ab * (1 - alpha)) / ao;
          out[i + 3] = ao * 255;
        }
      }
    }
  };
  function pickColor(surface, x, y) {
    const px = Math.floor(x);
    const py = Math.floor(y);
    if (px < 0 || py < 0 || px >= surface.w || py >= surface.h) return null;
    const i = (py * surface.w + px) * 4;
    return [surface.data[i], surface.data[i + 1], surface.data[i + 2], surface.data[i + 3]];
  }

  // src/widgets/meok/composite.ts
  var hardLight = (b, s) => s <= 0.5 ? b * (2 * s) : 1 - (1 - b) * (2 - 2 * s);
  var BLEND = {
    "normal": (_b, s) => s,
    "multiply": (b, s) => b * s,
    "screen": (b, s) => b + s - b * s,
    "overlay": (b, s) => hardLight(s, b),
    "darken": (b, s) => Math.min(b, s),
    "lighten": (b, s) => Math.max(b, s),
    "color-dodge": (b, s) => b === 0 ? 0 : s >= 1 ? 1 : Math.min(1, b / (1 - s)),
    "color-burn": (b, s) => b >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min(1, (1 - b) / s),
    "hard-light": hardLight,
    "soft-light": (b, s) => {
      if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b);
      const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
      return b + (2 * s - 1) * (d - b);
    },
    "difference": (b, s) => Math.abs(b - s),
    "exclusion": (b, s) => b + s - 2 * b * s
  };
  function drawLayerInto(dst, width, rect, layer, cel, alphaScale, clipAlpha) {
    const blend = BLEND[layer.blend] || BLEND.normal;
    const src = cel.data;
    const mask = layer.mask;
    for (let ry = 0; ry < rect.h; ry += 1) {
      let p = (rect.y + ry) * width + rect.x;
      let q = ry * rect.w;
      for (let rx = 0; rx < rect.w; rx += 1, p += 1, q += 1) {
        const i = p * 4;
        const j = q * 4;
        let as = src[i + 3] / 255 * layer.opacity * alphaScale;
        if (mask) as *= mask[p] / 255;
        if (clipAlpha) as *= clipAlpha[q];
        if (as <= 0) continue;
        const ab = dst[j + 3];
        const ao = as + ab * (1 - as);
        for (let c = 0; c < 3; c += 1) {
          const cs = src[i + c] / 255;
          const cb = ab > 0 ? dst[j + c] / ab : 0;
          dst[j + c] = as * (1 - ab) * cs + as * ab * blend(cb, cs) + (1 - as) * ab * cb;
        }
        dst[j + 3] = ao;
      }
    }
  }
  function alphaOf(layer, cel, width, rect, out) {
    const src = cel.data;
    const mask = layer.mask;
    for (let ry = 0; ry < rect.h; ry += 1) {
      let p = (rect.y + ry) * width + rect.x;
      let q = ry * rect.w;
      for (let rx = 0; rx < rect.w; rx += 1, p += 1, q += 1) {
        let a = src[p * 4 + 3] / 255 * layer.opacity;
        if (mask) a *= mask[p] / 255;
        out[q] = a;
      }
    }
  }
  function composite(doc, frame, only, opts = {}) {
    const out = opts.into && opts.into.w === doc.w && opts.into.h === doc.h ? opts.into : createSurface(doc.w, doc.h);
    const rx = Math.max(0, Math.min(doc.w - 1, opts.rect ? opts.rect.x | 0 : 0));
    const ry = Math.max(0, Math.min(doc.h - 1, opts.rect ? opts.rect.y | 0 : 0));
    const rect = {
      x: rx,
      y: ry,
      w: Math.max(0, Math.min(doc.w - rx, opts.rect ? opts.rect.w | 0 : doc.w)),
      h: Math.max(0, Math.min(doc.h - ry, opts.rect ? opts.rect.h | 0 : doc.h))
    };
    if (rect.w <= 0 || rect.h <= 0) return out;
    const area = rect.w * rect.h;
    const buf = new Float32Array(area * 4);
    const layers = only || doc.layers;
    const onionBefore = only ? 0 : Math.max(0, opts.onionBefore || 0);
    const onionAfter = only ? 0 : Math.max(0, opts.onionAfter || 0);
    const onionOpacity = opts.onionOpacity == null ? 0.28 : opts.onionOpacity;
    const ghosts = [];
    for (let d = onionBefore; d >= 1; d -= 1) {
      if (frame - d >= 0) ghosts.push({ frame: frame - d, alpha: onionOpacity / d });
    }
    for (let d = onionAfter; d >= 1; d -= 1) {
      if (frame + d < doc.frames) ghosts.push({ frame: frame + d, alpha: onionOpacity / d });
    }
    const anyClip = layers.some((layer) => layer.clip);
    let clipBuf = null;
    const paint = (atFrame, alphaScale) => {
      let clipAlpha = null;
      layers.forEach((layer) => {
        if (!layer.visible) return;
        if (opts.soloLayer && layer.id !== opts.soloLayer) return;
        if (opts.skipLayer && layer.id === opts.skipLayer) return;
        const cel = celAt(layer, atFrame);
        if (!cel) return;
        if (layer.clip) {
          drawLayerInto(buf, doc.w, rect, layer, cel, alphaScale, clipAlpha);
        } else {
          drawLayerInto(buf, doc.w, rect, layer, cel, alphaScale, null);
          if (!anyClip) return;
          if (!clipBuf) clipBuf = new Float32Array(area);
          alphaOf(layer, cel, doc.w, rect, clipBuf);
          clipAlpha = clipBuf;
        }
      });
    };
    ghosts.forEach((g) => paint(g.frame, g.alpha));
    paint(frame, 1);
    for (let ry2 = 0; ry2 < rect.h; ry2 += 1) {
      let pixel = (rect.y + ry2) * doc.w + rect.x;
      let local = ry2 * rect.w;
      for (let rx2 = 0; rx2 < rect.w; rx2 += 1, pixel += 1, local += 1) {
        const i = pixel * 4;
        const j = local * 4;
        const a = buf[j + 3];
        if (a <= 0) {
          out.data[i] = 0;
          out.data[i + 1] = 0;
          out.data[i + 2] = 0;
          out.data[i + 3] = 0;
          continue;
        }
        out.data[i] = Math.round(buf[j] / a * 255);
        out.data[i + 1] = Math.round(buf[j + 1] / a * 255);
        out.data[i + 2] = Math.round(buf[j + 2] / a * 255);
        out.data[i + 3] = Math.round(a * 255);
      }
    }
    return out;
  }
  var compositeAll = (doc) => Array.from({ length: doc.frames }, (_unused, f) => composite(doc, f));
  function spriteSheet(doc, cols, scale = 1) {
    const frames = compositeAll(doc);
    const columns = Math.max(1, cols || frames.length);
    const rows = Math.ceil(frames.length / columns);
    const zoom = Math.max(1, scale | 0);
    const sheet = createSurface(doc.w * columns * zoom, doc.h * rows * zoom);
    frames.forEach((frame, index) => {
      const ox = index % columns * doc.w * zoom;
      const oy = Math.floor(index / columns) * doc.h * zoom;
      for (let y = 0; y < doc.h * zoom; y += 1) {
        for (let x = 0; x < doc.w * zoom; x += 1) {
          const s = (Math.floor(y / zoom) * doc.w + Math.floor(x / zoom)) * 4;
          const d = ((oy + y) * sheet.w + (ox + x)) * 4;
          sheet.data[d] = frame.data[s];
          sheet.data[d + 1] = frame.data[s + 1];
          sheet.data[d + 2] = frame.data[s + 2];
          sheet.data[d + 3] = frame.data[s + 3];
        }
      }
    });
    return sheet;
  }

  // src/lib/karmogif/index.ts
  function getKarmoGif() {
    if (typeof window === "undefined") return void 0;
    return window.KarmoGif;
  }

  // src/widgets/meok/apng.ts
  var crcTable = null;
  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n += 1) {
        let c2 = n;
        for (let k = 0; k < 8; k += 1) c2 = c2 & 1 ? 3988292384 ^ c2 >>> 1 : c2 >>> 1;
        crcTable[n] = c2 >>> 0;
      }
    }
    let c = 4294967295;
    for (let i = 0; i < bytes.length; i += 1) c = crcTable[(c ^ bytes[i]) & 255] ^ c >>> 8;
    return (c ^ 4294967295) >>> 0;
  }
  function chunk(name, body) {
    const out = new Uint8Array(body.length + 12);
    const view = new DataView(out.buffer);
    view.setUint32(0, body.length);
    for (let i = 0; i < 4; i += 1) out[4 + i] = name.charCodeAt(i);
    out.set(body, 8);
    view.setUint32(out.length - 4, crc32(out.subarray(4, out.length - 4)));
    return out;
  }
  function scanlines(data, width, height) {
    const stride = width * 4;
    const out = new Uint8Array((stride + 1) * height);
    const up = new Uint8Array(stride);
    for (let y = 0; y < height; y += 1) {
      const src = y * stride;
      const dst = y * (stride + 1);
      let sumNone = 0;
      let sumUp = 0;
      for (let i = 0; i < stride; i += 1) {
        const raw = data[src + i];
        const above = y === 0 ? 0 : data[src - stride + i];
        const diff = raw - above & 255;
        up[i] = diff;
        sumNone += raw < 128 ? raw : 256 - raw;
        sumUp += diff < 128 ? diff : 256 - diff;
      }
      if (y > 0 && sumUp < sumNone) {
        out[dst] = 2;
        out.set(up, dst + 1);
      } else {
        out[dst] = 0;
        for (let i = 0; i < stride; i += 1) out[dst + 1 + i] = data[src + i];
      }
    }
    return out;
  }
  async function deflate(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  function delayParts(delayMs) {
    return [Math.max(1, Math.min(65535, Math.round(delayMs))), 1e3];
  }
  async function encodeApng(opts) {
    const { width, height, frames } = opts;
    if (frames.length === 0) throw new Error("apng: \uC7A5\uC774 \uC5C6\uB2E4");
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])];
    const ihdr = new Uint8Array(13);
    const ihdrView = new DataView(ihdr.buffer);
    ihdrView.setUint32(0, width);
    ihdrView.setUint32(4, height);
    ihdr[8] = 8;
    ihdr[9] = 6;
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;
    parts.push(chunk("IHDR", ihdr));
    const actl = new Uint8Array(8);
    const actlView = new DataView(actl.buffer);
    actlView.setUint32(0, frames.length);
    actlView.setUint32(4, opts.plays ?? 0);
    parts.push(chunk("acTL", actl));
    let sequence = 0;
    for (let i = 0; i < frames.length; i += 1) {
      const [num, den] = delayParts(frames[i].delayMs);
      const fctl = new Uint8Array(26);
      const fctlView = new DataView(fctl.buffer);
      fctlView.setUint32(0, sequence);
      sequence += 1;
      fctlView.setUint32(4, width);
      fctlView.setUint32(8, height);
      fctlView.setUint32(12, 0);
      fctlView.setUint32(16, 0);
      fctlView.setUint16(20, num);
      fctlView.setUint16(22, den);
      fctl[24] = 0;
      fctl[25] = 0;
      parts.push(chunk("fcTL", fctl));
      const compressed = await deflate(scanlines(frames[i].data, width, height));
      if (i === 0) {
        parts.push(chunk("IDAT", compressed));
      } else {
        const fdat = new Uint8Array(compressed.length + 4);
        new DataView(fdat.buffer).setUint32(0, sequence);
        sequence += 1;
        fdat.set(compressed, 4);
        parts.push(chunk("fdAT", fdat));
      }
      opts.onProgress?.((i + 1) / frames.length);
    }
    parts.push(chunk("IEND", new Uint8Array(0)));
    return new Blob(parts, { type: "image/apng" });
  }

  // src/widgets/meok/styles.ts
  function injectStyles() {
    if (document.getElementById("meok-style")) return;
    const style = document.createElement("style");
    style.id = "meok-style";
    style.textContent = [
      /* 높이는 **부모가 준 자리**로만. `height:100%` 금지. 부모 높이가 확정이 아닌 자리에서 auto 로
         떨어지고, 자식이 부모를 다시 정하는 순환에 화면이 굳는다 (2026-08-29 실측: 탭 두 개 응답 상실).
         옛 값 min(78vh,820px) 은 1440p 에서 상한에 걸려 화면 절반만 씀. 안 늘어나는 자리는 min-height 가 받음. */
      ".meok{--meok-gap:8px;display:flex;flex-direction:column;flex:1 1 auto;min-height:min(62vh,420px);color:var(--text-primary);overflow:hidden;font-size:var(--font-size-2xs)}",
      ".meok-host{display:flex;flex-direction:column;flex:1;min-height:0}",
      /* 먹 탭에서만 도는 사슬. 셸에서 그림판까지 세로를 흘려 보낸다. 클래스는 탭을 떠날 때 뗀다. */
      ".tool-page.meok-page{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;max-width:none}",
      ".meok-page .tab-panel.active{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}",
      ".meok-page .pf-body{flex:1 1 auto;min-height:0;align-items:stretch}",
      ".meok-page .pf-right{display:flex;flex-direction:column;min-height:0}",
      ".meok-page .pf-mount{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}",
      /* 묶음 머리말은 그림 그리는 동안 자리만 먹는다 (실측 109px). 도구 사이를 오가는 `pf-head` 는 남긴다. */
      ".meok-page > .tool-page-hero{display:none}",
      /* 데스크톱 앱에서만. 상세 장의 머리(길 28px, 번호 제목 129px)와 아래 상세 글(1568px)을 걷고
         그림판이 창 높이를 다 쓴다. 위 여백 40px 는 상단 막대 자리라 둔다. 상세 글 때문에 칸이 세로로 굴렀다 (2026-09-25 실측 1600x900, 굴림 2437/900).
         웹은 tools.css 의 상세 장 규칙(76vh, 아래 글)을 그대로 둔다. 선택자가 길어진 것은 그 규칙보다 세야 해서 */
      "body.tool-detail .main-content:has(.tool-page.layout-full.meok-app.active) > :is(.tool-crumb,.tool-page-hero,.tool-seo){display:none}",
      "body.tool-detail .main-content:has(.tool-page.layout-full.meok-app.active){overflow:hidden}",
      "body.tool-detail .content-body:has(.tool-page.layout-full.meok-app.active){flex:1 1 auto;min-height:0}",
      "body.tool-detail .tool-page.layout-full.meok-app.active{height:auto;min-height:0;flex:1 1 auto}",
      ".meok-app .meok{border:0;border-radius:0}",
      /* 사진 놓는 자리도 접는다 (실측 106px). 먹에는 열기와 붙이기 버튼이 자기 머리줄에 있다. */
      ".meok-page .pf-drop{display:none}",
      ".meok:fullscreen{width:100vw;height:100vh;min-height:0;border:0;border-radius:0}",
      ".meok *{box-sizing:border-box}",
      ".meok button{border:0;background:var(--k-faint);color:var(--text-primary);min-height:32px;padding:0 10px;cursor:pointer;font:600 13px/1.2 var(--font-sans)}",
      ".meok button:hover{background:var(--k-faint-hi)}",
      ".meok button:disabled{opacity:.4;cursor:default}",
      ".meok button.active{background:var(--ke-on);box-shadow:var(--ke-on-line)}",
      ".meok-bar{display:flex;align-items:center;gap:10px;min-height:56px;padding:0 16px;background:var(--k-glass);position:relative;z-index:20}",
      ".meok-logo{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--text-primary);color:var(--k-n0);font-size:14px;font-weight:700;flex:0 0 auto}",
      ".meok-name{margin-left:auto;flex:0 1 180px;min-width:90px}",
      ".meok-status{color:var(--text-tertiary);font-size:var(--font-size-3xs);min-width:48px}",
      /* 윗메뉴. 제목은 테두리 없는 글자, 펼친 목록은 제목 아래 띄움 */
      ".meok-menubar{display:flex;align-items:center;gap:2px}",
      ".meok-menu{position:relative}",
      ".meok .meok-menu-title{background:none;padding:0 12px;min-height:40px;font-size:14px;color:var(--k-sub)}",
      '.meok .meok-menu-title:hover,.meok .meok-menu-title[aria-expanded="true"]{background:var(--k-faint);color:var(--text-primary)}',
      ".meok-menu-list{position:absolute;left:0;top:calc(100% + 8px);min-width:236px;padding:6px 0;display:flex;flex-direction:column;background:var(--ke-pop);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);box-shadow:var(--shadow-float);z-index:30}",
      ".meok-menu-list[hidden]{display:none}",
      ".meok .meok-menu-item{display:flex;align-items:center;justify-content:space-between;gap:18px;width:100%;min-height:36px;padding:0 16px;background:none;text-align:left;font-size:14px}",
      ".meok .meok-menu-item:hover:not(:disabled),.meok .meok-menu-item:focus-visible{background:var(--k-faint-hi);outline:none}",
      ".meok .meok-menu-item:disabled{opacity:.4;cursor:default}",
      ".meok-menu-item kbd{font-family:inherit;font-size:var(--font-size-3xs);color:var(--text-tertiary)}",
      ".meok-menu-sep{border:0;height:0;margin:5px 0}",
      ".meok-menu-head{padding:6px 16px 2px;font-size:var(--font-size-3xs);color:var(--text-tertiary)}",
      /* C2 배치 (memo change.meok-app). 도구 | 왼쪽 칸 | 경계 | 굵기 막대 | 캔버스 | 경계 | 오른쪽 칸. 아래 경계와 타임라인은 굵기 막대부터 캔버스까지 */
      ".meok-body{flex:1;display:grid;grid-template-columns:80px var(--meok-dl,0px) 4px 40px minmax(0,1fr) 4px var(--meok-dr,272px);grid-template-rows:minmax(0,1fr) 4px var(--meok-tb,150px);min-height:0}",
      ".meok-tools{grid-column:1;grid-row:1/4}",
      '.meok-dock[data-dock="left"]{grid-column:2;grid-row:1/4}',
      '.meok-split[data-split="left"]{grid-column:3;grid-row:1/4}',
      '.meok-body:not(.meok-has-left) .meok-split[data-split="left"]{display:none}',
      '.meok-body:not(.meok-has-left) .meok-dock[data-dock="left"]{border:0}',
      ".meok-sizebar{grid-column:4;grid-row:1;display:flex;flex-direction:column;align-items:center;gap:8px;padding:12px 0;color:var(--k-sub);font-size:var(--font-size-3xs)}",
      ".meok-sizebar b{font-weight:700;color:var(--text-primary)}",
      "#ktMain .meok-sizebar input{flex:1;min-height:0;height:auto;writing-mode:vertical-lr;direction:rtl;width:24px;margin:0;background:linear-gradient(var(--k-faint-hi),var(--k-faint-hi)) 50% 0/8px 100% no-repeat}",
      "#ktMain .meok-sizebar input::-webkit-slider-runnable-track{width:24px;height:auto}",
      "#ktMain .meok-sizebar input::-webkit-slider-thumb{width:24px;height:6px}",
      "#ktMain .meok-sizebar input::-moz-range-thumb{width:24px;height:6px}",
      ".meok-stage{grid-column:5;grid-row:1;position:relative}",
      ".meok-zoombar{position:absolute;right:16px;bottom:16px;display:flex;align-items:center;gap:10px;padding:0 0 0 14px;background:var(--k-glass);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);color:var(--text-primary);font-size:14px;font-weight:650}",
      '.meok-split[data-split="right"]{grid-column:6;grid-row:1/4}',
      '.meok-dock[data-dock="right"]{grid-column:7;grid-row:1/4}',
      ".meok-split-h{grid-column:4/6;grid-row:2}",
      ".meok-timeline{grid-column:4/6;grid-row:3;display:grid;grid-template-columns:minmax(180px,34%) minmax(0,1fr);gap:0 8px;min-height:0;background:var(--k-glass)}",
      ".meok-split{background:var(--k-glass);cursor:col-resize;touch-action:none}",
      ".meok-split-h{cursor:row-resize}",
      ".meok-split:hover,.meok-split:focus-visible{background:var(--k-line);outline:none}",
      /* 도킹 칸과 패널. 패널 머리를 끌어 칸 사이로 옮김 (dock.ts) */
      ".meok-dock{display:flex;flex-direction:column;min-width:0;min-height:0;overflow-y:auto;background:var(--k-glass)}",
      ".meok-docking .meok-dock{outline:3px solid var(--k-faint-hi);outline-offset:-3px}",
      ".meok-panel>summary{display:flex;align-items:center;gap:6px;min-height:44px;padding:0 18px;cursor:grab;user-select:none;font-size:15px;font-weight:700;color:var(--text-primary)}",
      ".meok-panel>summary:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}",
      ".meok-panel>summary::-webkit-details-marker{display:none}",
      '.meok-panel>summary::after{content:"";margin-left:auto;width:7px;height:7px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(-45deg);opacity:.7}',
      ".meok-panel[open]>summary::after{transform:rotate(45deg) translate(-2px,-2px)}",
      ".meok-panel>:not(summary){padding:0 18px 12px}",
      ".meok-panel-body{display:flex;flex-direction:column;gap:8px}",
      ".meok-panel-body>label{display:flex;align-items:center;gap:6px;color:var(--text-secondary);font-weight:600}",
      ".meok-panel-body>label input[type=range]{flex:1;min-width:0}",
      ".meok-panel-body>label b{min-width:30px;text-align:right;color:var(--text-primary);font-weight:700}",
      "#ktMain .meok-panel input[type=color]{width:100%;height:48px}",
      ".meok-panel-moving{opacity:.45}",
      ".meok-drop-mark{height:3px;margin:0 6px;border-radius:var(--radius-sm);background:var(--k-line)}",
      ".meok-fix label{display:flex;align-items:center;gap:6px;margin:4px 0;color:var(--text-secondary);font-weight:600}",
      ".meok-fix>:not(summary),.meok-emote>:not(summary){margin-left:18px;margin-right:18px;padding-left:0;padding-right:0}",
      ".meok-tools{display:flex;flex-direction:column;padding:8px 0;background:var(--k-glass);overflow:auto}",
      ".meok-tools button{display:flex;flex:none;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:62px;padding:0 2px;background:none;color:var(--k-sub)}",
      ".meok-tools button:hover{background:var(--k-faint);color:var(--text-primary)}",
      ".meok-tools button.active{background:linear-gradient(90deg,transparent -40%,var(--k-core-hi));box-shadow:inset calc(var(--k-mark) * -1) 0 0 var(--k-line);color:var(--text-primary)}",
      ".meok-tools small{font-size:13px;color:inherit;white-space:nowrap}",
      ".meok-tools svg{width:22px;height:22px}",
      ".meok-palette{display:grid;grid-template-columns:repeat(8,1fr);gap:3px}",
      ".meok .meok-swatch{aspect-ratio:1;min-height:0;padding:0}",
      /* 누를 곳은 24x24 이상 (WCAG 2.2 2.5.8). 높이가 23px 이었다 */
      ".meok-mini{padding:0 12px!important;white-space:normal}",
      ".meok-presets{display:grid;grid-template-columns:1fr 1fr;gap:3px}",
      ".meok-presets button{font-size:var(--font-size-4xs);padding:0 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".meok-stage{display:flex;flex-direction:column;min-width:0;min-height:0}",
      ".meok-canvas{flex:1;min-height:0;position:relative;overflow:hidden;background:rgba(13,14,17,.3)}",
      ".meok-canvas canvas{position:absolute;inset:0;touch-action:none}",
      ".meok-tl-bar{display:flex;align-items:center;gap:10px;min-height:46px;padding:0 12px}",
      ".meok-tl-bar .meok-onion{margin-right:auto}",
      ".meok-tl-layers{display:flex;flex-direction:column;min-height:0}",
      ".meok-tl-frames{display:flex;flex-direction:column;min-height:0;min-width:0}",
      ".meok-layer-head{display:flex;align-items:center;gap:6px;min-height:46px;padding:0 6px 0 14px}",
      ".meok-layer-head b{flex:1;font-size:14px;color:var(--text-primary)}",
      ".meok-layer-list{flex:1;min-height:0;overflow:auto;padding:0 6px 8px 10px}",
      ".meok-frames{flex:1;display:flex;gap:8px;overflow:auto;padding:0 12px 8px;align-items:flex-start}",
      ".meok-tl-bar label{display:flex;align-items:center;gap:4px;color:var(--text-secondary);font-weight:600}",
      ".meok-timeline input[type=number]{width:60px!important;min-height:32px!important}",
      ".meok .meok-frame{padding:5px 5px 6px;display:flex;flex-direction:column;align-items:center;gap:3px}",
      ".meok-frame canvas{width:46px;height:46px;image-rendering:pixelated;background:#fff;border-radius:var(--radius-sm)}",
      ".meok-frame small{font-size:var(--font-size-4xs);color:var(--text-tertiary)}",
      ".meok-layer-props{display:flex;flex-direction:column;gap:8px;padding:0}",
      ".meok-layer-props label{display:flex;align-items:center;gap:6px;color:var(--text-secondary);font-weight:600}",
      ".meok-layer-props input[type=range]{flex:1}",
      "#ktMain .meok-layer-props select{flex:1;min-height:34px}",
      ".meok-fix label{display:flex;align-items:center;gap:6px;margin:4px 0;color:var(--text-secondary);font-weight:600}",
      ".meok-fix>label{margin:6px 18px;padding:0!important}",
      ".meok-fix label input{flex:1;min-width:0}",
      ".meok-fix-row{--ic:17px;display:flex;gap:6px;margin:6px 0;flex-wrap:wrap}",
      ".meok-fix-row button{flex:1 1 0;min-width:0;padding:0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".meok-fix-row button[disabled]{opacity:.35;cursor:default}",
      ".meok-filters{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px}",
      /* 이모트 판. 미리보기는 올라갈 크기 그대로. 키우거나 줄이면 보는 뜻이 없음.
         `meok-fix` 를 같이 걸지 마라. 실브라우저 검사가 `.meok-fix summary` 하나를 집는데
         둘이 되면 그 자리에서 죽는다 (2026-08-29 실측). 생김새만 여기서 따로 맞춘다. */
      ".meok-emote-picks{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:4px 0 10px}",
      ".meok-emote-picks button{font-size:var(--font-size-4xs);padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".meok-emote-shots{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;padding:10px;background:rgba(0,0,0,.44);min-height:40px}",
      ".meok-emote-shot{display:flex;flex-direction:column;align-items:center;gap:2px}",
      ".meok-emote-shot canvas{background:#fff;border-radius:var(--radius-sm);image-rendering:auto}",
      ".meok-emote-shot small{font-size:var(--font-size-4xs);color:var(--text-tertiary)}",
      ".meok-emote-note{margin:6px 0 0;font-size:var(--font-size-4xs);color:var(--text-tertiary);line-height:1.4}",
      ".meok-filters button{padding:0 6px}",
      ".meok-layer{display:flex;align-items:center;gap:8px;padding:6px 8px;color:var(--k-sub);cursor:pointer}",
      ".meok-layer:hover{background:var(--k-faint)}",
      ".meok-layer.active{color:var(--text-primary);background:linear-gradient(90deg,var(--k-core-hi),var(--k-core));box-shadow:inset var(--k-mark) 0 0 var(--k-line)}",
      ".meok-layer canvas{width:34px;height:34px;background:#fff;border-radius:var(--radius-sm);image-rendering:pixelated}",
      ".meok-layer-name{flex:1;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".meok-maskmark{color:var(--accent);font-weight:400}",
      ".meok .meok-eye,.meok .meok-lock{--ic:17px;padding:0;background:none;color:inherit;min-width:28px;min-height:28px}",
      ".meok .meok-eye:not(.is-on),.meok .meok-lock:not(.is-on){opacity:.5}",
      "[data-adjust=brightness]{--g:linear-gradient(90deg,#0d0e11,#f8f5ec)}[data-adjust=contrast]{--g:linear-gradient(90deg,#97a0a6 20%,#0d0e11 50%,#f8f5ec 50.5%)}",
      "[data-adjust=saturation]{--g:linear-gradient(90deg,#97a0a6,#e29a5e,#c66561)}[data-adjust=hue]{--g:linear-gradient(90deg,#0398a1,#458ace,#8378cd,#c66561,#e29a5e,#329c69,#0398a1)}",
      /* 밟았을 때 그림이 달라져야 한다 (2.4.11). 이 셋은 표시가 없었다 */
      ".meok-menu-title:focus-visible,.meok-tools button:focus,.meok-timeline button:focus,.meok-tools button:focus-visible,.meok-timeline button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}",
      "@media(max-width:860px){.meok-body{grid-template-columns:72px 0 0 36px minmax(0,1fr) 0 0;grid-template-rows:minmax(0,1fr) 0 auto auto}.meok-dock{grid-column:1/-1!important;grid-row:4!important;max-height:40vh}.meok-split{display:none}.meok-timeline{grid-column:1/-1}.meok{height:auto}}"
    ].join("");
    document.head.append(style);
  }

  // src/widgets/meok/dock.ts
  var KEY = "meok_dock_v1";
  var LIMIT = { dl: [160, 520], dr: [200, 520], tb: [84, 420] };
  var clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(v)));
  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && parsed.v === 1 ? parsed : null;
    } catch {
      return null;
    }
  }
  function write(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
    }
  }
  function setupDock(root, onLayout) {
    const body = root.querySelector(".meok-body");
    const docks = {
      left: root.querySelector('.meok-dock[data-dock="left"]'),
      right: root.querySelector('.meok-dock[data-dock="right"]')
    };
    const panels = /* @__PURE__ */ new Map();
    root.querySelectorAll("details.meok-panel[data-panel]").forEach((p) => panels.set(p.dataset.panel, p));
    const defaults = () => {
      const pick = (side) => [...docks[side].querySelectorAll("details.meok-panel")].map((p) => p.dataset.panel);
      const closed = {};
      panels.forEach((p, id) => {
        closed[id] = !p.hasAttribute("open");
      });
      return { v: 1, left: pick("left"), right: pick("right"), closed, hidden: {}, dl: 220, dr: 272, tb: 150 };
    };
    const base = defaults();
    let state = (() => {
      const saved = read();
      if (!saved) return { ...base, closed: { ...base.closed } };
      const known2 = (ids) => Array.isArray(ids) ? ids.filter((id) => typeof id === "string" && panels.has(id)) : [];
      const left = known2(saved.left);
      const right = known2(saved.right);
      for (const id of panels.keys()) if (!left.includes(id) && !right.includes(id)) (base.left.includes(id) ? left : right).push(id);
      return {
        v: 1,
        left,
        right,
        closed: { ...base.closed, ...saved.closed || {} },
        hidden: { ...saved.hidden || {} },
        dl: clamp(Number(saved.dl) || base.dl, LIMIT.dl),
        dr: clamp(Number(saved.dr) || base.dr, LIMIT.dr),
        tb: clamp(Number(saved.tb) || base.tb, LIMIT.tb)
      };
    })();
    const apply = () => {
      for (const side of ["left", "right"]) {
        for (const id of state[side]) {
          const p = panels.get(id);
          if (!p) continue;
          docks[side].append(p);
          p.open = !state.closed[id];
          p.hidden = !!state.hidden[id];
        }
      }
      const shownLeft = state.left.some((id) => !state.hidden[id]);
      body.classList.toggle("meok-has-left", shownLeft);
      body.style.setProperty("--meok-dl", (shownLeft ? state.dl : 0) + "px");
      body.style.setProperty("--meok-dr", state.dr + "px");
      body.style.setProperty("--meok-tb", state.tb + "px");
      onLayout();
    };
    const save = () => {
      write(state);
    };
    let swallowClick = false;
    panels.forEach((p, id) => {
      p.addEventListener("toggle", () => {
        state.closed[id] = !p.open;
        save();
      });
      const head = p.querySelector(":scope > summary");
      head.addEventListener("click", (e) => {
        if (swallowClick) {
          e.preventDefault();
          swallowClick = false;
        }
      });
      head.addEventListener("pointerdown", (e) => startDrag(e, id));
    });
    const marker = document.createElement("div");
    marker.className = "meok-drop-mark";
    function startDrag(e, id) {
      if (e.button !== 0) return;
      const sx = e.clientX, sy = e.clientY;
      let dragging = false;
      let target = null;
      const move = (ev) => {
        if (!dragging) {
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
          dragging = true;
          root.classList.add("meok-docking");
          panels.get(id).classList.add("meok-panel-moving");
          if (!body.classList.contains("meok-has-left")) body.style.setProperty("--meok-dl", "140px");
        }
        target = null;
        marker.remove();
        const under = document.elementFromPoint(ev.clientX, ev.clientY);
        const dock = under?.closest(".meok-dock");
        if (!dock || !root.contains(dock)) return;
        const side = dock.dataset.dock;
        const list = [...dock.querySelectorAll("details.meok-panel:not([hidden])")].filter((p) => p.dataset.panel !== id);
        let index = list.length;
        for (let i = 0; i < list.length; i++) {
          const r = list[i].getBoundingClientRect();
          if (ev.clientY < r.top + r.height / 2) {
            index = i;
            break;
          }
        }
        target = { side, index };
        if (index < list.length) list[index].before(marker);
        else dock.append(marker);
      };
      const up = () => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", up);
        document.removeEventListener("pointercancel", up);
        marker.remove();
        root.classList.remove("meok-docking");
        panels.get(id).classList.remove("meok-panel-moving");
        if (!dragging) return;
        swallowClick = true;
        setTimeout(() => {
          swallowClick = false;
        }, 60);
        if (!target) {
          apply();
          return;
        }
        state.left = state.left.filter((x) => x !== id);
        state.right = state.right.filter((x) => x !== id);
        const visible = state[target.side].filter((x) => !state.hidden[x]);
        const before = visible[target.index];
        const list = state[target.side];
        const at = before ? list.indexOf(before) : list.length;
        list.splice(at, 0, id);
        save();
        apply();
      };
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", up);
      document.addEventListener("pointercancel", up);
    }
    root.querySelectorAll(".meok-split").forEach((split2) => {
      const which = split2.dataset.split;
      const keyOf = which === "left" ? "dl" : which === "right" ? "dr" : "tb";
      const nudge = (delta) => {
        state[keyOf] = clamp(state[keyOf] + delta, LIMIT[keyOf]);
        save();
        apply();
      };
      split2.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        split2.setPointerCapture(e.pointerId);
        const start = { x: e.clientX, y: e.clientY, v: state[keyOf] };
        const z = parseFloat(getComputedStyle(document.documentElement).zoom || "1") || 1;
        const move = (ev) => {
          const d = which === "left" ? ev.clientX - start.x : which === "right" ? start.x - ev.clientX : start.y - ev.clientY;
          state[keyOf] = clamp(start.v + d / z, LIMIT[keyOf]);
          apply();
        };
        const up = () => {
          split2.removeEventListener("pointermove", move);
          split2.removeEventListener("pointerup", up);
          save();
        };
        split2.addEventListener("pointermove", move);
        split2.addEventListener("pointerup", up);
      });
      split2.addEventListener("keydown", (e) => {
        const grow = which === "bottom" ? "ArrowUp" : which === "left" ? "ArrowRight" : "ArrowLeft";
        const shrink = which === "bottom" ? "ArrowDown" : which === "left" ? "ArrowLeft" : "ArrowRight";
        if (e.key === grow) {
          e.preventDefault();
          nudge(16);
        }
        if (e.key === shrink) {
          e.preventDefault();
          nudge(-16);
        }
      });
    });
    apply();
    return {
      reset() {
        state = { ...base, closed: { ...base.closed }, hidden: {}, left: [...base.left], right: [...base.right] };
        save();
        apply();
      },
      toggle(id) {
        if (!panels.has(id)) return false;
        state.hidden[id] = !state.hidden[id];
        save();
        apply();
        return !state.hidden[id];
      },
      isShown(id) {
        return panels.has(id) && !state.hidden[id];
      },
      dispose() {
        marker.remove();
      }
    };
  }

  // src/widgets/meok/markup.ts
  var esc = (value) => String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  var T = (key, fallback) => t("meok." + key, void 0, fallback);
  var toolButton = (id, hotkey, label, path, active = false) => '<button data-tool="' + id + '"' + (active ? ' class="active"' : "") + ' title="' + esc(label + " (" + hotkey + ")") + '"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + path + "</svg><small>" + esc(label) + "</small></button>";
  var item = (attr, label, hot = "", extra = "", help = "") => '<button type="button" role="menuitem" class="meok-menu-item" ' + attr + extra + (help ? ' title="' + esc(help) + '"' : "") + "><span>" + esc(label) + "</span>" + (hot ? "<kbd>" + esc(hot) + "</kbd>" : "") + "</button>";
  var act = (id, label, hot = "", extra = "", help = "") => item('data-act="' + id + '"', label, hot, extra, help);
  var alias = (id, label, hot = "", extra = "") => item('data-menu-act="' + id + '"', label, hot, extra);
  var sep = '<hr class="meok-menu-sep">';
  var heading = (label) => '<div class="meok-menu-head" role="presentation">' + esc(label) + "</div>";
  var menu = (id, label, entries) => '<div class="meok-menu" data-menu="' + id + '" role="none"><button type="button" class="meok-menu-title" role="menuitem" aria-haspopup="menu" aria-expanded="false">' + esc(label) + '</button><div class="meok-menu-list" role="menu" aria-label="' + esc(label) + '" hidden>' + entries.join("") + "</div></div>";
  var menuBar = () => {
    const needSel = " data-needs-selection";
    const needMask = " data-needs-mask";
    return '<nav class="meok-menubar" role="menubar" aria-label="' + esc(T("menuBar", "\uBA54\uB274")) + '">' + menu("file", T("menuFile", "\uD30C\uC77C"), [
      act("new", T("menuNew", "\uC0C8\uB85C \uB9CC\uB4E4\uAE30"), "", "", T("newHelp", "\uBE48 \uADF8\uB9BC\uC744 \uC0C8\uB85C \uC2DC\uC791\uD55C\uB2E4")),
      act("new-pixel", T("menuNewPixel", "\uC0C8 \uD53D\uC140 \uADF8\uB9BC"), "", "", T("newPixelHelp", "\uACA9\uC790\uC5D0 \uBD99\uB294 \uD53D\uC140 \uADF8\uB9BC. \uB3C4\uD2B8 \uC560\uB2C8\uBA54\uC774\uC158\uC6A9")),
      item("data-menu-open", T("menuOpen", "\uC5F4\uAE30...")),
      sep,
      act("save-meok", T("menuSaveMeok", ".meok \uB85C \uC800\uC7A5"), "", "", T("saveMeokHelp", "\uB808\uC774\uC5B4, \uD504\uB808\uC784\uAE4C\uC9C0 \uADF8\uB300\uB85C \uB2F4\uC740 \uD30C\uC77C")),
      act("save-project", T("menuSaveProject", "\uD504\uB85C\uC81D\uD2B8\uB85C \uC800\uC7A5")),
      sep,
      heading(T("menuExport", "\uB0B4\uBCF4\uB0B4\uAE30")),
      act("save-png", "PNG"),
      act("save-sheet", T("menuSheet", "\uC2A4\uD504\uB77C\uC774\uD2B8 \uC2DC\uD2B8")),
      act("save-gif", "GIF", "", "", T("saveGifHelp", "\uD504\uB808\uC784\uC744 \uC6C0\uC9C1\uC774\uB294 GIF \uD55C \uC7A5\uC73C\uB85C. \uCD08\uB2F9 \uAC12\uC774 \uC18D\uB3C4\uAC00 \uB41C\uB2E4")),
      act("save-apng", "APNG", "", "", T("saveApngHelp", "\uC6C0\uC9C1\uC774\uB294 PNG. \uBC18\uD22C\uBA85 \uAC00\uC7A5\uC790\uB9AC\uAC00 \uC0B4\uC544 \uC788\uB2E4. \uB514\uC2A4\uCF54\uB4DC \uC2A4\uD2F0\uCEE4\uAC00 \uC774 \uD615\uC2DD")),
      alias("emote-save", T("menuEmote", "\uC774\uBAA8\uD2B8 \uD55C \uBC8C")),
      sep,
      act("to-shelf", T("menuShelf", "\uC120\uBC18\uC5D0 \uC62C\uB9AC\uAE30"), "", "", T("toShelfHelp", "\uB9CC\uB4E0 \uAC83\uC744 \uC120\uBC18\uC5D0 \uC62C\uB9B0\uB2E4 (CC0)"))
    ]) + menu("edit", T("menuEdit", "\uD3B8\uC9D1"), [
      act("undo", T("undo", "\uB418\uB3CC\uB9AC\uAE30"), "Ctrl+Z", ' data-hot="Ctrl+Z"'),
      act("redo", T("redo", "\uB2E4\uC2DC"), "Ctrl+Shift+Z", ' data-hot="Ctrl+Shift+Z"'),
      sep,
      act("add-text", T("menuAddText", "\uAE00\uC790 \uB123\uAE30"), "", "", T("addTextHelp", "\uAE00\uC790\uB97C \uC0C8 \uB808\uC774\uC5B4\uB85C \uC5B9\uB294\uB2E4")),
      act("add-image", T("menuAddImage", "\uADF8\uB9BC \uBD99\uC774\uAE30..."), "", "", T("addImageHelp", "\uADF8\uB9BC \uD30C\uC77C\uC744 \uC0C8 \uB808\uC774\uC5B4\uB85C \uC5B9\uB294\uB2E4")),
      sep,
      alias("brush-save", T("brushSave", "\uC774 \uBD93 \uB2F4\uAE30")),
      alias("pick-palette", T("paletteFromArt", "\uADF8\uB9BC\uC5D0\uC11C \uC0C9 \uBF51\uAE30"))
    ]) + menu("image", T("menuImage", "\uC774\uBBF8\uC9C0"), [
      alias("resize", T("resizeDoc", "\uD06C\uAE30...")),
      alias("trim", T("trim", "\uC5EC\uBC31 \uC790\uB974\uAE30")),
      alias("crop-selection", T("cropToSelection", "\uACE0\uB978 \uC790\uB9AC\uB85C \uC790\uB974\uAE30"), "", needSel),
      sep,
      alias("rot-left", T("rotLeft", "\uC67C\uCABD\uC73C\uB85C 90\uB3C4")),
      alias("rot-right", T("rotRight", "\uC624\uB978\uCABD\uC73C\uB85C 90\uB3C4")),
      alias("rotate-free", T("menuRotateFree", "\uC790\uC720 \uD68C\uC804...")),
      alias("flip-x", T("flipX", "\uC88C\uC6B0 \uB4A4\uC9D1\uAE30")),
      alias("flip-y", T("flipY", "\uC0C1\uD558 \uB4A4\uC9D1\uAE30")),
      sep,
      alias("adjust-apply", T("applyAdjust", "\uBCF4\uC815 \uAD73\uD788\uAE30")),
      alias("adjust-reset", T("menuResetAdjust", "\uBCF4\uC815 \uB418\uB3CC\uB9AC\uAE30")),
      alias("rembg", T("rembg", "\uBC30\uACBD \uC9C0\uC6B0\uAE30"))
    ]) + menu("layer", T("menuLayer", "\uB808\uC774\uC5B4"), [
      alias("add-layer", T("menuAddLayer", "\uC0C8 \uB808\uC774\uC5B4")),
      alias("merge-layer", T("menuMergeLayer", "\uC544\uB798\uC640 \uD569\uCE58\uAE30")),
      alias("del-layer", T("menuDelLayer", "\uB808\uC774\uC5B4 \uC9C0\uC6B0\uAE30")),
      sep,
      alias("mask-from-selection", T("menuMaskMake", "\uAC00\uB9BC\uB9C9 \uB9CC\uB4E4\uAE30"), "", needSel),
      alias("mask-invert", T("menuMaskInvert", "\uAC00\uB9BC\uB9C9 \uB4A4\uC9D1\uAE30"), "", needMask),
      alias("mask-apply", T("menuMaskApply", "\uAC00\uB9BC\uB9C9 \uAD73\uD788\uAE30"), "", needMask),
      alias("mask-clear", T("menuMaskClear", "\uAC00\uB9BC\uB9C9 \uC5C6\uC560\uAE30"), "", needMask)
    ]) + menu("select", T("menuSelect", "\uC120\uD0DD"), [
      act("deselect", T("deselect", "\uC120\uD0DD \uD480\uAE30"), "Ctrl+D", needSel),
      act("feather-selection", T("featherEdge", "\uAC00\uC7A5\uC790\uB9AC \uBD80\uB4DC\uB7FD\uAC8C"), "", needSel),
      act("clear-selection", T("clearSelection", "\uACE0\uB978 \uC790\uB9AC \uC9C0\uC6B0\uAE30"), "Delete", needSel)
    ]) + menu("view", T("menuView", "\uBCF4\uAE30"), [
      alias("fit", T("menuFit", "\uD654\uBA74\uC5D0 \uB9DE\uCDA4")),
      act("fullscreen", T("menuFullscreen", "\uC804\uCCB4\uD654\uBA74"), "", "", T("fullscreenHelp", "\uCC3D\uC744 \uD654\uBA74 \uC804\uCCB4\uB85C. \uB2E4\uC2DC \uB204\uB974\uBA74 \uB3CC\uC544\uC628\uB2E4")),
      sep,
      alias("play", T("menuPlay", "\uC560\uB2C8\uBA54\uC774\uC158 \uC7AC\uC0DD"))
    ]) + menu("window", T("menuWindow", "\uCC3D"), [
      item('data-panel-toggle="color"', T("color", "\uC0C9")),
      item('data-panel-toggle="brush"', T("panelBrush", "\uBD93")),
      item('data-panel-toggle="layer"', T("panelLayer", "\uB808\uC774\uC5B4 \uC18D\uC131")),
      item('data-panel-toggle="fix"', T("fix", "\uACE0\uCE58\uAE30")),
      item('data-panel-toggle="emote"', T("emote", "\uC774\uBAA8\uD2B8")),
      sep,
      item("data-dock-reset", T("menuDockReset", "\uBC30\uCE58 \uCD08\uAE30\uD654"))
    ]) + "</nav>";
  };
  function meokMarkup() {
    return '<div class="meok"><h1 class="kl-sr">' + esc(T("title", "\uBA39")) + '</h1><header class="meok-bar"><strong class="meok-logo">\uBA39</strong>' + menuBar() + '<input class="meok-name" data-name aria-label="' + esc(T("docName", "\uADF8\uB9BC \uC774\uB984")) + '"><span class="meok-status" data-status></span><input data-open type="file" accept="image/*,application/json,.json,.meok,.ditherdeck.json" hidden><input data-place type="file" accept="image/*" hidden></header><div class="meok-body"><div class="meok-tools">' + toolButton("brush", "B", T("toolBrush", "\uBD93"), '<path d="M4 20c2.5.4 4.6-.6 5.4-2.6.5-1.3 0-2.6-1-3.3-1.2-.8-2.8-.5-3.5.8C4 16.4 4.2 18.3 4 20z"/><path d="M10.5 14.8 19.2 5.4a1.7 1.7 0 0 0-2.4-2.4L7.3 11.6"/>', true) + toolButton("eraser", "E", T("toolEraser", "\uC9C0\uC6B0\uAC1C"), '<path d="m5.5 15.5 6-6a2 2 0 0 1 2.8 0l3.7 3.7a2 2 0 0 1 0 2.8l-4 4H8l-2.5-2.5a2 2 0 0 1 0-2z"/><path d="M9.5 20h10"/>') + toolButton("fill", "F", T("toolFill", "\uCC44\uC6B0\uAE30"), '<path d="m10 3 8.2 8.2a1.4 1.4 0 0 1 0 2L12 19.4a1.4 1.4 0 0 1-2 0l-6.2-6.2a1.4 1.4 0 0 1 0-2L10 5"/><path d="M20.5 15.5c1 1.4 1.5 2.4 1.5 3a1.5 1.5 0 1 1-3 0c0-.6.5-1.6 1.5-3z" fill="currentColor"/>') + toolButton("pick", "I", T("toolPick", "\uC2A4\uD3EC\uC774\uB4DC"), '<path d="m13.5 7.5 3 3M4 20l1-3.2 8-8 2.2 2.2-8 8z"/><path d="M15 4.6a2 2 0 0 1 2.8 0l1.6 1.6a2 2 0 0 1 0 2.8l-1.5 1.5-4.4-4.4z"/>') + toolButton("marquee", "M", T("toolMarquee", "\uC0AC\uAC01 \uC120\uD0DD"), '<rect x="3.5" y="5.5" width="17" height="13" rx="1" stroke-dasharray="3 2.5"/>') + toolButton("lasso", "L", T("toolLasso", "\uC62C\uAC00\uBBF8"), '<path d="M12 4.5c4.4 0 8 2.5 8 5.6 0 3-3.6 5.5-8 5.5-1.3 0-2.6-.2-3.7-.6-1.4 1.2-1.6 2.6-1 4.5-2-1.3-2.6-3.4-1.6-5.5C4.4 13 4 11.6 4 10.1c0-3.1 3.6-5.6 8-5.6z"/>') + toolButton("wand", "W", T("toolWand", "\uB9C8\uC220\uBD09"), '<path d="m4 20 9.5-9.5M15 4l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9zM19.5 12.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/>') + toolButton("pan", "Space", T("toolPan", "\uC774\uB3D9"), '<path d="M12 3v18M3 12h18M12 3 9.5 5.8M12 3l2.5 2.8M12 21l-2.5-2.8M12 21l2.5-2.8M3 12l2.8-2.5M3 12l2.8 2.5M21 12l-2.8-2.5M21 12l-2.8 2.5"/>') + '</div><div class="meok-dock" data-dock="left" role="region" aria-label="' + esc(T("dockLeft", "\uC67C\uCABD \uCE78")) + '"></div><div class="meok-split" data-split="left" role="separator" aria-orientation="vertical" tabindex="0" aria-label="' + esc(T("splitLeft", "\uC67C\uCABD \uCE78 \uD3ED")) + '"></div><div class="meok-sizebar" title="' + esc(T("size", "\uAD75\uAE30")) + '"><b data-out="size"></b><input data-brush="size" type="range" aria-label="' + esc(T("size", "\uAD75\uAE30")) + '" orient="vertical" min="1" max="200" step="1"><small>px</small></div><section class="meok-stage"><div class="meok-canvas" data-canvas-wrap><canvas data-canvas></canvas></div><div class="meok-zoombar"><span class="meok-zoom" data-zoom></span><button data-act="fit" class="meok-mini">' + esc(T("fit", "\uB9DE\uCDA4")) + '</button></div></section><div class="meok-split" data-split="right" role="separator" aria-orientation="vertical" tabindex="0" aria-label="' + esc(T("splitRight", "\uC624\uB978\uCABD \uCE78 \uD3ED")) + '"></div><div class="meok-dock" data-dock="right" role="region" aria-label="' + esc(T("dockRight", "\uC624\uB978\uCABD \uCE78")) + '"><details class="meok-panel" data-panel="color" open><summary>' + esc(T("color", "\uC0C9")) + '</summary><div class="meok-panel-body"><input data-color type="color" value="#18202c" aria-label="' + esc(T("color", "\uC0C9")) + '"><div class="meok-palette" data-palette></div><button data-act="pick-palette" class="meok-mini">' + esc(T("paletteFromArt", "\uADF8\uB9BC\uC5D0\uC11C \uC0C9 \uBF51\uAE30")) + '</button></div></details><details class="meok-panel" data-panel="brush" open><summary>' + esc(T("panelBrush", "\uBD93")) + '</summary><div class="meok-panel-body"><div class="meok-presets" data-presets></div><button data-act="brush-save" class="meok-mini">' + esc(T("brushSave", "\uC774 \uBD93 \uB2F4\uAE30")) + "</button><label>" + esc(T("hardness", "\uB2E8\uB2E8\uD568")) + '<input data-brush="hardness" type="range" min="0" max="1" step="0.01"><b data-out="hardness"></b></label><label>' + esc(T("opacity", "\uC9D9\uAE30")) + '<input data-brush="opacity" type="range" min="0" max="1" step="0.01"><b data-out="opacity"></b></label><label>' + esc(T("flow", "\uD750\uB984")) + '<input data-brush="flow" type="range" min="0.02" max="1" step="0.01"><b data-out="flow"></b></label><label>' + esc(T("smoothing", "\uC190\uB5A8\uB9BC")) + '<input data-brush="smoothing" type="range" min="0" max="0.95" step="0.01"><b data-out="smoothing"></b></label></div></details><details class="meok-panel" data-panel="layer" open><summary>' + esc(T("panelLayer", "\uB808\uC774\uC5B4 \uC18D\uC131")) + '</summary><div class="meok-panel-body"><div class="meok-layer-props"><label>' + esc(T("layerOpacity", "\uBD88\uD22C\uBA85\uB3C4")) + '<input data-layer="opacity" type="range" min="0" max="1" step="0.01"></label><label>' + esc(T("blend", "\uC11E\uAE30")) + '<select data-layer="blend"></select></label><label class="meok-check"><input data-layer="clip" type="checkbox"> ' + esc(T("clip", "\uC544\uB798\uC5D0 \uB07C\uC6B0\uAE30")) + '</label><div class="meok-fix-row"><button data-act="mask-from-selection" data-needs-selection title="' + esc(T("maskFromSelectionHelp", "\uACE0\uB978 \uC790\uB9AC\uB9CC \uBCF4\uC774\uAC8C \uAC00\uB9BC\uB9C9\uC744 \uB9CC\uB4E0\uB2E4. \uADF8\uB9BC\uC740 \uC548 \uC9C0\uC6B4\uB2E4")) + '">' + esc(T("maskFromSelection", "\uAC00\uB9BC\uB9C9")) + '</button><button data-act="mask-invert" data-needs-mask title="' + esc(T("maskInvertHelp", "\uBCF4\uC774\uB294 \uC790\uB9AC\uC640 \uAC00\uB9B0 \uC790\uB9AC\uB97C \uB9DE\uBC14\uAFBC\uB2E4")) + '">' + esc(T("maskInvert", "\uB4A4\uC9D1\uAE30")) + '</button><button data-act="mask-apply" data-needs-mask title="' + esc(T("maskApplyHelp", "\uAC00\uB9BC\uB9C9\uB300\uB85C \uADF8\uB9BC\uC744 \uC2E4\uC81C\uB85C \uC9C0\uC6B4\uB2E4")) + '">' + esc(T("maskApply", "\uAD73\uD788\uAE30")) + '</button><button data-act="mask-clear" data-needs-mask>' + esc(T("maskClear", "\uC5C6\uC560\uAE30")) + '</button></div></div></div></details><details class="meok-panel meok-fix" data-panel="fix"><summary>' + esc(T("fix", "\uACE0\uCE58\uAE30")) + '</summary><div class="meok-fix-row"><button data-act="crop-selection" data-needs-selection title="' + esc(T("cropToSelection", "\uACE0\uB978 \uC790\uB9AC\uB85C \uC790\uB974\uAE30")) + '">' + esc(T("cropShort", "\uACE0\uB978 \uC790\uB9AC")) + '</button><button data-act="trim" title="' + esc(T("trim", "\uC5EC\uBC31 \uC790\uB974\uAE30")) + '">' + esc(T("trimShort", "\uC5EC\uBC31")) + '</button><button data-act="resize">' + esc(T("resizeDoc", "\uD06C\uAE30...")) + '</button></div><div class="meok-fix-row"><button data-act="rot-left" title="' + esc(T("rotLeft", "\uC67C\uCABD\uC73C\uB85C 90\uB3C4")) + '"></button><button data-act="rot-right" title="' + esc(T("rotRight", "\uC624\uB978\uCABD\uC73C\uB85C 90\uB3C4")) + '"></button><button data-act="flip-x" title="' + esc(T("flipX", "\uC88C\uC6B0 \uB4A4\uC9D1\uAE30")) + '"></button><button data-act="flip-y" title="' + esc(T("flipY", "\uC0C1\uD558 \uB4A4\uC9D1\uAE30")) + '"></button><button data-act="rotate-free" title="' + esc(T("rotateFreeHelp", "\uC6D0\uD558\uB294 \uAC01\uB3C4\uB85C \uAE30\uC6B8\uC5EC \uB3CC\uB9B0\uB2E4")) + '"></button></div><label>' + esc(T("brightness", "\uBC1D\uAE30")) + '<input data-adjust="brightness" type="range" min="-1" max="1" step="0.01" value="0"></label><label>' + esc(T("contrast", "\uB300\uBE44")) + '<input data-adjust="contrast" type="range" min="-0.9" max="0.9" step="0.01" value="0"></label><label>' + esc(T("saturation", "\uCC44\uB3C4")) + '<input data-adjust="saturation" type="range" min="-1" max="1" step="0.01" value="0"></label><label>' + esc(T("hue", "\uC0C9\uC870")) + '<input data-adjust="hue" type="range" min="-180" max="180" step="1" value="0"></label><div class="meok-fix-row"><button data-act="adjust-apply">' + esc(T("applyAdjust", "\uBCF4\uC815 \uAD73\uD788\uAE30")) + '</button><button data-act="adjust-reset">' + esc(T("resetAdjust", "\uB418\uB3CC\uB9AC\uAE30")) + '</button></div><div class="meok-fix-row"><button data-act="rembg" title="' + esc(T("rembgHelp", "\uC774 \uB808\uC774\uC5B4\uC5D0\uC11C \uBC30\uACBD\uC744 \uC9C0\uC6B4\uB2E4. \uAE30\uAE30 \uC548\uC5D0\uC11C \uACC4\uC0B0\uD55C\uB2E4(\uCC98\uC74C \uD55C \uBC88\uC740 \uBAA8\uB378\uC744 \uBC1B\uB290\uB77C \uB290\uB9AC\uB2E4)")) + '">' + esc(T("rembg", "\uBC30\uACBD \uC9C0\uC6B0\uAE30")) + '</button></div><div class="meok-filters" data-filters></div></details><details class="meok-panel meok-emote" data-panel="emote"><summary>' + esc(T("emote", "\uC774\uBAA8\uD2B8")) + '</summary><div class="meok-emote-picks" data-emote-picks></div><div class="meok-emote-shots" data-emote-shots></div><p class="meok-emote-note" data-emote-note></p><div class="meok-fix-row"><button data-act="emote-save">' + esc(T("emoteSave", "\uD55C \uBC8C \uBF51\uAE30")) + '</button></div></details></div><div class="meok-split meok-split-h" data-split="bottom" role="separator" aria-orientation="horizontal" tabindex="0" aria-label="' + esc(T("splitBottom", "\uD0C0\uC784\uB77C\uC778 \uB192\uC774")) + '"></div><div class="meok-timeline"><div class="meok-tl-layers"><div class="meok-layer-head"><b>' + esc(T("layers", "\uB808\uC774\uC5B4")) + '</b><button data-act="add-layer" title="' + esc(T("addLayerHelp", "\uC704\uC5D0 \uC0C8 \uB808\uC774\uC5B4")) + '"></button><button data-act="merge-layer" title="' + esc(T("mergeHelp", "\uC544\uB798 \uB808\uC774\uC5B4\uC5D0 \uB20C\uB7EC \uBD99\uC778\uB2E4")) + '"></button><button data-act="del-layer" title="' + esc(T("menuDelLayer", "\uB808\uC774\uC5B4 \uC9C0\uC6B0\uAE30")) + '"></button></div><div class="meok-layer-list" data-layers></div></div><div class="meok-tl-frames"><div class="meok-tl-bar"><button data-act="play" title="' + esc(T("menuPlay", "\uC560\uB2C8\uBA54\uC774\uC158 \uC7AC\uC0DD")) + '"></button><label>' + esc(T("fps", "\uCD08\uB2F9")) + '<input data-fps type="number" min="1" max="60" value="12"></label><label class="meok-onion"><input data-onion type="checkbox"> ' + esc(T("onion", "\uC5B4\uB2C8\uC5B8\uC2A4\uD0A8")) + '</label><button data-act="add-frame" title="' + esc(T("addFrameHelp", "\uC9C0\uAE08 \uD504\uB808\uC784\uC744 \uBCF5\uC0AC\uD574 \uB4A4\uC5D0 \uB07C\uC6B4\uB2E4")) + '"></button><button data-act="del-frame" title="' + esc(T("delFrame", "\uC9C0\uAE08 \uD504\uB808\uC784 \uC9C0\uC6B0\uAE30")) + '"></button></div><div class="meok-frames" data-frames></div></div></div></div></div>';
  }

  // src/widgets/meok/emote.ts
  var KB = 1024;
  var EMOTE_PRESETS = [
    {
      id: "twitch",
      label: "Twitch",
      sizes: [112, 56, 28],
      limitStill: 1e3 * KB,
      limitAnimated: 1e3 * KB,
      animated: "gif",
      note: "28 \uC5D0\uC11C \uB514\uD14C\uC77C\uC774 \uC8FD\uB294\uB2E4. \uC62C\uB9AC\uAE30 \uC804\uC5D0 \uADF8 \uD06C\uAE30\uB97C \uBD10\uB77C"
    },
    {
      id: "discord-emoji",
      label: "Discord \uC774\uBAA8\uC9C0",
      sizes: [128],
      limitStill: 256 * KB,
      limitAnimated: 256 * KB,
      animated: "gif",
      note: "2\uCD08 \uC560\uB2C8\uAC00 256KB \uB97C \uC27D\uAC8C \uB118\uB294\uB2E4. \uB118\uC73C\uBA74 \uD504\uB808\uC784\uC744 \uC904\uC5EC\uB77C"
    },
    {
      id: "discord-sticker",
      label: "Discord \uC2A4\uD2F0\uCEE4",
      sizes: [320],
      limitStill: 512 * KB,
      limitAnimated: 512 * KB,
      animated: "apng",
      note: "\uC6C0\uC9C1\uC774\uB294 \uAC83\uC740 APNG \uB9CC \uBC1B\uB294\uB2E4"
    },
    {
      id: "seventv",
      label: "7TV",
      sizes: [256, 128],
      limitStill: 2500 * KB,
      limitAnimated: 2500 * KB,
      animated: "gif",
      note: "32 \uC774\uD558\uB85C \uC62C\uB9AC\uBA74 \uCD5C\uADFC\uC811 \uD655\uB300\uAC00 \uAC78\uB9B0\uB2E4"
    }
  ];
  var findPreset = (id) => EMOTE_PRESETS.find((preset) => preset.id === id) || EMOTE_PRESETS[0];
  function fitBox(w, h, box) {
    const long = Math.max(w, h);
    if (long <= 0) return { w: 1, h: 1 };
    const scale = box / long;
    return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
  }
  function emoteName(base, size, format, sizeCount) {
    const ext = format === "apng" ? "png" : format;
    return sizeCount > 1 ? base + "-" + size + "." + ext : base + "." + ext;
  }
  var limitRatio = (bytes, preset, animated) => bytes / (animated ? preset.limitAnimated : preset.limitStill);
  function overBudgetHint(bytes, frames, preset, animated) {
    const ratio = limitRatio(bytes, preset, animated);
    if (ratio <= 1) return "";
    if (!animated) return "\uD55C\uB3C4\uB97C " + Math.round((ratio - 1) * 100) + "% \uB118\uC5C8\uB2E4. \uC0C9\uC744 \uC904\uC5EC \uBD10\uB77C";
    const keep = Math.max(2, Math.floor(frames / ratio));
    return "\uD55C\uB3C4\uB97C " + Math.round((ratio - 1) * 100) + "% \uB118\uC5C8\uB2E4. \uC7A5\uC744 " + frames + "\uC5D0\uC11C " + keep + " \uB85C \uC904\uC5EC \uBD10\uB77C";
  }

  // ../karmolab/src/lib/history.ts
  var History = class {
    constructor(limit = 200, mergeWindow = 900, byteLimit = Infinity) {
      this.done = [];
      this.undone = [];
      this.lastKey = "";
      this.lastAt = 0;
      this.listeners = [];
      /** 지금 쌓인 동작들이 붙들고 있는 바이트 합. */
      this.bytes = 0;
      this.limit = Math.max(1, limit);
      this.mergeWindow = mergeWindow;
      this.byteLimit = byteLimit;
    }
    /** 개수와 무게 둘 다 상한 안으로. 오래된 것부터 버린다. 하나는 남긴다. */
    trim() {
      while (this.done.length > this.limit) this.bytes -= this.done.shift()?.bytes || 0;
      while (this.done.length > 1 && this.bytes > this.byteLimit) {
        this.bytes -= this.done.shift()?.bytes || 0;
      }
    }
    onChange(fn) {
      this.listeners.push(fn);
      return () => {
        this.listeners = this.listeners.filter((l) => l !== fn);
      };
    }
    emit() {
      this.listeners.forEach((fn) => fn());
    }
    /**
     * 이미 **적용된** 동작을 기록한다(다시 실행하지 않는다. 화면은 벌써 그렇게 돼 있다).
     * 새 동작이 들어오면 앞으로가기(redo) 가지는 버린다.
     */
    push(command, now = Date.now()) {
      const key = command.coalesceKey;
      const merged = !!key && key === this.lastKey && now - this.lastAt <= this.mergeWindow && this.done.length > 0;
      if (merged) {
        const first = this.done[this.done.length - 1];
        this.done[this.done.length - 1] = {
          label: command.label,
          coalesceKey: key,
          bytes: (first.bytes || 0) + (command.bytes || 0),
          redo: () => command.redo(),
          undo: () => first.undo()
        };
        this.bytes += command.bytes || 0;
      } else {
        this.done.push(command);
        this.bytes += command.bytes || 0;
      }
      this.trim();
      this.undone.length = 0;
      this.lastKey = key || "";
      this.lastAt = now;
      this.emit();
    }
    /** 만들면서 바로 실행한다. 하기와 기록을 두 번 안 적게. */
    run(command, now = Date.now()) {
      command.redo();
      this.push(command, now);
    }
    get canUndo() {
      return this.done.length > 0;
    }
    get canRedo() {
      return this.undone.length > 0;
    }
    /** 다음에 되돌릴 동작 이름. 되돌리기: 붓처럼 화면에 보여 준다. */
    get undoLabel() {
      return this.done.length ? this.done[this.done.length - 1].label : "";
    }
    get redoLabel() {
      return this.undone.length ? this.undone[this.undone.length - 1].label : "";
    }
    get depth() {
      return this.done.length;
    }
    /** 지금 되돌리기가 붙들고 있는 바이트. 검사와 화면 표시용. */
    get heldBytes() {
      return this.bytes;
    }
    undo() {
      const command = this.done.pop();
      if (!command) return false;
      command.undo();
      this.undone.push(command);
      this.lastKey = "";
      this.emit();
      return true;
    }
    redo() {
      const command = this.undone.pop();
      if (!command) return false;
      command.redo();
      this.done.push(command);
      this.lastKey = "";
      this.emit();
      return true;
    }
    clear() {
      this.done.length = 0;
      this.undone.length = 0;
      this.lastKey = "";
      this.emit();
    }
  };
  function fieldChange(target, key, next, label, coalesceKey) {
    const previous = target[key];
    return {
      label,
      coalesceKey,
      redo: () => {
        target[key] = next;
      },
      undo: () => {
        target[key] = previous;
      }
    };
  }

  // src/widgets/meok/history.ts
  function dirtyRect(before, after) {
    let minX = before.w, minY = before.h, maxX = -1, maxY = -1;
    const a = before.data;
    const b = after.data;
    for (let y = 0; y < before.h; y += 1) {
      const row = y * before.w * 4;
      for (let x = 0; x < before.w; x += 1) {
        const i = row + x * 4;
        if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }
  function cutRect(surface, rect) {
    const out = new Uint8ClampedArray(rect.w * rect.h * 4);
    for (let y = 0; y < rect.h; y += 1) {
      const from = ((rect.y + y) * surface.w + rect.x) * 4;
      out.set(surface.data.subarray(from, from + rect.w * 4), y * rect.w * 4);
    }
    return out;
  }
  function pasteRect(surface, rect, pixels) {
    for (let y = 0; y < rect.h; y += 1) {
      const to = ((rect.y + y) * surface.w + rect.x) * 4;
      surface.data.set(pixels.subarray(y * rect.w * 4, (y + 1) * rect.w * 4), to);
    }
  }
  function pixelPatch(surface, before, label, coalesceKey) {
    const rect = dirtyRect(before, surface);
    if (!rect) return null;
    const oldPixels = cutRect(before, rect);
    const newPixels = cutRect(surface, rect);
    return {
      label,
      coalesceKey,
      /* 이 동작이 붙들고 있는 무게. 전과 후 두 벌이다. */
      bytes: oldPixels.byteLength + newPixels.byteLength,
      redo: () => pasteRect(surface, rect, newPixels),
      undo: () => pasteRect(surface, rect, oldPixels)
    };
  }

  // src/widgets/meok/ops.ts
  var clamp255 = (v) => v < 0 ? 0 : v > 255 ? 255 : v;
  function crop(surface, rect) {
    const out = createSurface(Math.max(1, Math.round(rect.w)), Math.max(1, Math.round(rect.h)));
    const ox = Math.round(rect.x);
    const oy = Math.round(rect.y);
    for (let y = 0; y < out.h; y += 1) {
      const sy = oy + y;
      if (sy < 0 || sy >= surface.h) continue;
      for (let x = 0; x < out.w; x += 1) {
        const sx = ox + x;
        if (sx < 0 || sx >= surface.w) continue;
        const from = (sy * surface.w + sx) * 4;
        const to = (y * out.w + x) * 4;
        out.data[to] = surface.data[from];
        out.data[to + 1] = surface.data[from + 1];
        out.data[to + 2] = surface.data[from + 2];
        out.data[to + 3] = surface.data[from + 3];
      }
    }
    return out;
  }
  function resize(surface, w, h, smooth = true) {
    const width = Math.max(1, Math.round(w));
    const height = Math.max(1, Math.round(h));
    const out = createSurface(width, height);
    const sx = surface.w / width;
    const sy = surface.h / height;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const to = (y * width + x) * 4;
        if (!smooth) {
          const px = Math.min(surface.w - 1, Math.floor(x * sx));
          const py = Math.min(surface.h - 1, Math.floor(y * sy));
          const from = (py * surface.w + px) * 4;
          out.data[to] = surface.data[from];
          out.data[to + 1] = surface.data[from + 1];
          out.data[to + 2] = surface.data[from + 2];
          out.data[to + 3] = surface.data[from + 3];
          continue;
        }
        const fx = Math.min(surface.w - 1, Math.max(0, (x + 0.5) * sx - 0.5));
        const fy = Math.min(surface.h - 1, Math.max(0, (y + 0.5) * sy - 0.5));
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const x1 = Math.min(surface.w - 1, x0 + 1);
        const y1 = Math.min(surface.h - 1, y0 + 1);
        const tx = fx - x0;
        const ty = fy - y0;
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        const corners = [
          [x0, y0, (1 - tx) * (1 - ty)],
          [x1, y0, tx * (1 - ty)],
          [x0, y1, (1 - tx) * ty],
          [x1, y1, tx * ty]
        ];
        corners.forEach((corner) => {
          const from = (corner[1] * surface.w + corner[0]) * 4;
          const alpha = surface.data[from + 3] / 255;
          const weight = corner[2];
          r += surface.data[from] * alpha * weight;
          g += surface.data[from + 1] * alpha * weight;
          b += surface.data[from + 2] * alpha * weight;
          a += alpha * weight;
        });
        out.data[to + 3] = Math.round(a * 255);
        if (a > 0) {
          out.data[to] = Math.round(r / a);
          out.data[to + 1] = Math.round(g / a);
          out.data[to + 2] = Math.round(b / a);
        }
      }
    }
    return out;
  }
  function rotateQuarter(surface, turns) {
    const t2 = (turns % 4 + 4) % 4;
    if (t2 === 0) return crop(surface, { x: 0, y: 0, w: surface.w, h: surface.h });
    const swap = t2 % 2 === 1;
    const out = createSurface(swap ? surface.h : surface.w, swap ? surface.w : surface.h);
    for (let y = 0; y < surface.h; y += 1) {
      for (let x = 0; x < surface.w; x += 1) {
        const from = (y * surface.w + x) * 4;
        const nx = t2 === 1 ? surface.h - 1 - y : t2 === 2 ? surface.w - 1 - x : y;
        const ny = t2 === 1 ? x : t2 === 2 ? surface.h - 1 - y : surface.w - 1 - x;
        const to = (ny * out.w + nx) * 4;
        out.data[to] = surface.data[from];
        out.data[to + 1] = surface.data[from + 1];
        out.data[to + 2] = surface.data[from + 2];
        out.data[to + 3] = surface.data[from + 3];
      }
    }
    return out;
  }
  function flip(surface, axis) {
    const out = createSurface(surface.w, surface.h);
    for (let y = 0; y < surface.h; y += 1) {
      for (let x = 0; x < surface.w; x += 1) {
        const from = (y * surface.w + x) * 4;
        const nx = axis === "x" ? surface.w - 1 - x : x;
        const ny = axis === "y" ? surface.h - 1 - y : y;
        const to = (ny * surface.w + nx) * 4;
        out.data[to] = surface.data[from];
        out.data[to + 1] = surface.data[from + 1];
        out.data[to + 2] = surface.data[from + 2];
        out.data[to + 3] = surface.data[from + 3];
      }
    }
    return out;
  }
  function rotateFree(surface, degrees, smooth = true) {
    const rad = degrees * Math.PI / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const w = Math.ceil(Math.abs(surface.w * cos) + Math.abs(surface.h * sin));
    const h = Math.ceil(Math.abs(surface.w * sin) + Math.abs(surface.h * cos));
    const out = createSurface(w, h);
    const cx = surface.w / 2;
    const cy = surface.h / 2;
    const ox = w / 2;
    const oy = h / 2;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const dx = x + 0.5 - ox;
        const dy = y + 0.5 - oy;
        const sx = cx + dx * cos + dy * sin;
        const sy = cy - dx * sin + dy * cos;
        if (sx < -0.5 || sy < -0.5 || sx > surface.w - 0.5 || sy > surface.h - 0.5) continue;
        const to = (y * w + x) * 4;
        if (!smooth) {
          const px = Math.min(surface.w - 1, Math.max(0, Math.round(sx - 0.5)));
          const py = Math.min(surface.h - 1, Math.max(0, Math.round(sy - 0.5)));
          const from = (py * surface.w + px) * 4;
          out.data[to] = surface.data[from];
          out.data[to + 1] = surface.data[from + 1];
          out.data[to + 2] = surface.data[from + 2];
          out.data[to + 3] = surface.data[from + 3];
          continue;
        }
        const fx = sx - 0.5;
        const fy = sy - 0.5;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        for (let ky = 0; ky <= 1; ky += 1) {
          for (let kx = 0; kx <= 1; kx += 1) {
            const px = Math.min(surface.w - 1, Math.max(0, x0 + kx));
            const py = Math.min(surface.h - 1, Math.max(0, y0 + ky));
            const weight = (kx ? tx : 1 - tx) * (ky ? ty : 1 - ty);
            if (weight <= 0) continue;
            const from = (py * surface.w + px) * 4;
            const alpha = surface.data[from + 3] / 255;
            r += surface.data[from] * alpha * weight;
            g += surface.data[from + 1] * alpha * weight;
            b += surface.data[from + 2] * alpha * weight;
            a += alpha * weight;
          }
        }
        out.data[to + 3] = Math.round(a * 255);
        if (a > 0) {
          out.data[to] = Math.round(r / a);
          out.data[to + 1] = Math.round(g / a);
          out.data[to + 2] = Math.round(b / a);
        }
      }
    }
    return out;
  }
  var luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  function adjust(surface, values, selection) {
    const out = createSurface(surface.w, surface.h);
    out.data.set(surface.data);
    const brightness = values.brightness || 0;
    const contrast = values.contrast || 0;
    const saturation = values.saturation == null ? 0 : values.saturation;
    const hue = (values.hue || 0) * Math.PI / 180;
    const gamma = values.gamma && values.gamma > 0 ? values.gamma : 1;
    const c = contrast * 255;
    const contrastK = 259 * (c + 255) / (255 * (259 - c));
    const cosH = Math.cos(hue);
    const sinH = Math.sin(hue);
    for (let p = 0; p < surface.w * surface.h; p += 1) {
      const weight = selection ? selection[p] / 255 : 1;
      if (weight <= 0) continue;
      const i = p * 4;
      if (surface.data[i + 3] === 0) continue;
      let r = surface.data[i];
      let g = surface.data[i + 1];
      let b = surface.data[i + 2];
      if (brightness) {
        const add = brightness * 255;
        r += add;
        g += add;
        b += add;
      }
      if (contrast) {
        r = contrastK * (r - 128) + 128;
        g = contrastK * (g - 128) + 128;
        b = contrastK * (b - 128) + 128;
      }
      if (saturation) {
        const grey = luma(r, g, b);
        const k = 1 + saturation;
        r = grey + (r - grey) * k;
        g = grey + (g - grey) * k;
        b = grey + (b - grey) * k;
      }
      if (hue) {
        const y = 0.299 * r + 0.587 * g + 0.114 * b;
        const iq1 = 0.596 * r - 0.274 * g - 0.322 * b;
        const iq2 = 0.211 * r - 0.523 * g + 0.312 * b;
        const ri = iq1 * cosH - iq2 * sinH;
        const rq = iq1 * sinH + iq2 * cosH;
        r = y + 0.956 * ri + 0.621 * rq;
        g = y - 0.272 * ri - 0.647 * rq;
        b = y - 1.106 * ri + 1.703 * rq;
      }
      if (gamma !== 1) {
        r = 255 * Math.pow(Math.max(0, r) / 255, 1 / gamma);
        g = 255 * Math.pow(Math.max(0, g) / 255, 1 / gamma);
        b = 255 * Math.pow(Math.max(0, b) / 255, 1 / gamma);
      }
      out.data[i] = clamp255(surface.data[i] + (clamp255(r) - surface.data[i]) * weight);
      out.data[i + 1] = clamp255(surface.data[i + 1] + (clamp255(g) - surface.data[i + 1]) * weight);
      out.data[i + 2] = clamp255(surface.data[i + 2] + (clamp255(b) - surface.data[i + 2]) * weight);
    }
    return out;
  }
  function convolve(surface, kernel, divisor, offset, selection) {
    const out = createSurface(surface.w, surface.h);
    out.data.set(surface.data);
    const w = surface.w;
    const h = surface.h;
    const src = surface.data;
    const at = (x, y) => (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4;
    const taps = [];
    for (let ky = -1; ky <= 1; ky += 1) {
      for (let kx = -1; kx <= 1; kx += 1) {
        const k = kernel[(ky + 1) * 3 + (kx + 1)];
        if (k) taps.push([(ky * w + kx) * 4, k]);
      }
    }
    const write2 = (i, weight, r, g, b) => {
      const nr = clamp255(r / divisor + offset);
      const ng = clamp255(g / divisor + offset);
      const nb = clamp255(b / divisor + offset);
      out.data[i] = clamp255(src[i] + (nr - src[i]) * weight);
      out.data[i + 1] = clamp255(src[i + 1] + (ng - src[i + 1]) * weight);
      out.data[i + 2] = clamp255(src[i + 2] + (nb - src[i + 2]) * weight);
    };
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const p = y * w + x;
        const weight = selection ? selection[p] / 255 : 1;
        if (weight <= 0) continue;
        const i = p * 4;
        let r = 0;
        let g = 0;
        let b = 0;
        for (let t2 = 0; t2 < taps.length; t2 += 1) {
          const from = i + taps[t2][0];
          const k = taps[t2][1];
          r += src[from] * k;
          g += src[from + 1] * k;
          b += src[from + 2] * k;
        }
        write2(i, weight, r, g, b);
      }
    }
    const edge = (x, y) => {
      const p = y * w + x;
      const weight = selection ? selection[p] / 255 : 1;
      if (weight <= 0) return;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let ky = -1; ky <= 1; ky += 1) {
        for (let kx = -1; kx <= 1; kx += 1) {
          const k = kernel[(ky + 1) * 3 + (kx + 1)];
          if (!k) continue;
          const from = at(x + kx, y + ky);
          r += src[from] * k;
          g += src[from + 1] * k;
          b += src[from + 2] * k;
        }
      }
      write2(p * 4, weight, r, g, b);
    };
    for (let x = 0; x < w; x += 1) {
      edge(x, 0);
      if (h > 1) edge(x, h - 1);
    }
    for (let y = 1; y < h - 1; y += 1) {
      edge(0, y);
      if (w > 1) edge(w - 1, y);
    }
    return out;
  }
  function filter(surface, name, amount = 1, selection) {
    if (name === "blur") return convolve(surface, [1, 2, 1, 2, 4, 2, 1, 2, 1], 16, 0, selection);
    if (name === "sharpen") return convolve(surface, [0, -1, 0, -1, 5, -1, 0, -1, 0], 1, 0, selection);
    if (name === "edge") return convolve(surface, [-1, -1, -1, -1, 8, -1, -1, -1, -1], 1, 0, selection);
    if (name === "emboss") return convolve(surface, [-2, -1, 0, -1, 1, 1, 0, 1, 2], 1, 0, selection);
    const out = createSurface(surface.w, surface.h);
    out.data.set(surface.data);
    const steps = Math.max(2, Math.round(2 + (1 - Math.min(1, amount)) * 14));
    for (let p = 0; p < surface.w * surface.h; p += 1) {
      const weight = selection ? selection[p] / 255 : 1;
      if (weight <= 0) continue;
      const i = p * 4;
      if (surface.data[i + 3] === 0) continue;
      const r = surface.data[i];
      const g = surface.data[i + 1];
      const b = surface.data[i + 2];
      let nr = r;
      let ng = g;
      let nb = b;
      if (name === "grayscale") {
        const y = luma(r, g, b);
        nr = y;
        ng = y;
        nb = y;
      } else if (name === "sepia") {
        nr = 0.393 * r + 0.769 * g + 0.189 * b;
        ng = 0.349 * r + 0.686 * g + 0.168 * b;
        nb = 0.272 * r + 0.534 * g + 0.131 * b;
      } else if (name === "invert") {
        nr = 255 - r;
        ng = 255 - g;
        nb = 255 - b;
      } else if (name === "posterize") {
        const step = 255 / (steps - 1);
        nr = Math.round(r / step) * step;
        ng = Math.round(g / step) * step;
        nb = Math.round(b / step) * step;
      }
      const mix = weight * Math.min(1, Math.max(0, amount));
      out.data[i] = clamp255(r + (clamp255(nr) - r) * mix);
      out.data[i + 1] = clamp255(g + (clamp255(ng) - g) * mix);
      out.data[i + 2] = clamp255(b + (clamp255(nb) - b) * mix);
    }
    return out;
  }
  function contentBounds(surface, threshold = 4) {
    let minX = surface.w;
    let minY = surface.h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < surface.h; y += 1) {
      for (let x = 0; x < surface.w; x += 1) {
        if (surface.data[(y * surface.w + x) * 4 + 3] > threshold) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }

  // src/widgets/meok/pixel.ts
  function parseHex(value) {
    const hex = String(value || "").trim().replace(/^#/, "");
    if (/^[0-9a-f]{3}$/i.test(hex)) {
      return [parseInt(hex[0] + hex[0], 16), parseInt(hex[1] + hex[1], 16), parseInt(hex[2] + hex[2], 16), 255];
    }
    if (/^[0-9a-f]{6}$/i.test(hex)) {
      return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), 255];
    }
    if (/^[0-9a-f]{8}$/i.test(hex)) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        parseInt(hex.slice(6, 8), 16)
      ];
    }
    return null;
  }
  var pad2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  var toHex = (r, g, b) => "#" + pad2(r) + pad2(g) + pad2(b);
  function difference(data, a, b) {
    const dr = data[a] - data[b];
    const dg = data[a + 1] - data[b + 1];
    const db = data[a + 2] - data[b + 2];
    const da = data[a + 3] - data[b + 3];
    return Math.sqrt(dr * dr + dg * dg + db * db + da * da) / 510;
  }
  function floodFill(surface, x, y, color, options = {}) {
    const g = Math.max(1, (options.grid || 1) | 0);
    const startX = Math.floor(x / g) * g;
    const startY = Math.floor(y / g) * g;
    if (startX < 0 || startY < 0 || startX >= surface.w || startY >= surface.h) return 0;
    const tolerance = Math.max(0, Math.min(1, options.tolerance ?? 0));
    const data = surface.data;
    const seed = (startY * surface.w + startX) * 4;
    const same = (index) => difference(data, seed, index * 4) <= tolerance;
    const hit = new Uint8Array(surface.w * surface.h);
    if (options.contiguous === false) {
      for (let p = 0; p < hit.length; p += 1) if (same(p)) hit[p] = 1;
    } else {
      const stack = [[startX, startY]];
      const seen = /* @__PURE__ */ new Set();
      while (stack.length) {
        const spot = stack.pop();
        const cx = spot[0];
        const cy = spot[1];
        if (cx < 0 || cy < 0 || cx >= surface.w || cy >= surface.h) continue;
        const key = cy * surface.w + cx;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!same(key)) continue;
        for (let dy = 0; dy < g && cy + dy < surface.h; dy += 1) {
          for (let dx = 0; dx < g && cx + dx < surface.w; dx += 1) hit[(cy + dy) * surface.w + cx + dx] = 1;
        }
        stack.push([cx + g, cy], [cx - g, cy], [cx, cy + g], [cx, cy - g]);
      }
    }
    let changed = 0;
    const selection = options.selection && options.selection.length === hit.length ? options.selection : null;
    for (let p = 0; p < hit.length; p += 1) {
      if (!hit[p]) continue;
      if (selection && selection[p] < 128) continue;
      const i = p * 4;
      if (data[i] === color[0] && data[i + 1] === color[1] && data[i + 2] === color[2] && data[i + 3] === color[3]) continue;
      data[i] = color[0];
      data[i + 1] = color[1];
      data[i + 2] = color[2];
      data[i + 3] = color[3];
      changed += 1;
    }
    return changed;
  }
  var DITHER_SIZES = [8, 12, 16, 24, 32];
  var isDitherdeckProject = (raw) => {
    const value = raw;
    return !!value && Array.isArray(value.frames) && typeof value.size === "number";
  };
  function docFromDitherdeck(raw, cell = 32) {
    const size = DITHER_SIZES.includes(Number(raw.size)) ? Number(raw.size) : 16;
    const zoom = Math.max(1, cell | 0);
    const frames = Array.isArray(raw.frames) && raw.frames.length ? raw.frames : [[]];
    const doc = createDoc(size * zoom, size * zoom, String(raw.name || "sprite"));
    doc.grid = zoom;
    doc.fps = Math.min(24, Math.max(1, Number(raw.fps) || 8));
    doc.palette = (Array.isArray(raw.palette) ? raw.palette : []).filter((c) => !!parseHex(c));
    doc.frames = frames.length;
    const layer = doc.layers[0];
    layer.name = "pixels";
    layer.cels = new Array(frames.length).fill(null);
    frames.forEach((frame, index) => {
      const surface = createSurface(doc.w, doc.h);
      layer.cels[index] = surface;
      for (let cy = 0; cy < size; cy += 1) {
        for (let cx = 0; cx < size; cx += 1) {
          const rgba = parseHex(String((frame || [])[cy * size + cx] || ""));
          if (!rgba) continue;
          for (let y = 0; y < zoom; y += 1) {
            for (let x = 0; x < zoom; x += 1) {
              const i = ((cy * zoom + y) * surface.w + cx * zoom + x) * 4;
              surface.data[i] = rgba[0];
              surface.data[i + 1] = rgba[1];
              surface.data[i + 2] = rgba[2];
              surface.data[i + 3] = rgba[3];
            }
          }
        }
      }
    });
    return doc;
  }
  function ditherdeckFromDoc(doc, composite2) {
    const zoom = Math.max(1, doc.grid || 1);
    const size = Math.max(1, Math.round(doc.w / zoom));
    const frames = [];
    for (let f = 0; f < doc.frames; f += 1) {
      const flat = composite2(doc, f);
      const cells = [];
      for (let cy = 0; cy < size; cy += 1) {
        for (let cx = 0; cx < size; cx += 1) {
          const i = (cy * zoom * flat.w + cx * zoom) * 4;
          cells.push(flat.data[i + 3] < 8 ? "" : toHex(flat.data[i], flat.data[i + 1], flat.data[i + 2]));
        }
      }
      frames.push(cells);
    }
    return {
      name: doc.name,
      size,
      fps: Math.min(24, Math.max(1, doc.fps)),
      frames,
      palette: doc.palette.slice(0, 16)
    };
  }
  function createPixelDoc(cells = 32, cell = 16, name = "sprite") {
    const doc = createDoc(cells * cell, cells * cell, name);
    doc.grid = cell;
    doc.palette = ["#18222d", "#f4e8cf", "#ff4f88", "#ffc857", "#4cc9a4", "#4f7cff"];
    return doc;
  }
  function extractPalette(surface, max = 16) {
    const tally = /* @__PURE__ */ new Map();
    for (let i = 0; i < surface.data.length; i += 4) {
      if (surface.data[i + 3] < 8) continue;
      const key = toHex(surface.data[i], surface.data[i + 1], surface.data[i + 2]);
      tally.set(key, (tally.get(key) || 0) + 1);
    }
    return [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map((entry) => entry[0]);
  }

  // src/widgets/meok/selection.ts
  var createSelection = (w, h) => ({
    w,
    h,
    mask: new Uint8Array(w * h),
    bounds: null
  });
  var isEmpty = (selection) => !selection || selection.bounds === null;
  function recomputeBounds(selection) {
    let minX = selection.w;
    let minY = selection.h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < selection.h; y += 1) {
      const row = y * selection.w;
      for (let x = 0; x < selection.w; x += 1) {
        if (selection.mask[row + x]) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    selection.bounds = maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }
  function combine(selection, next, mode) {
    const mask = selection.mask;
    for (let i = 0; i < mask.length; i += 1) {
      const a = mask[i];
      const b = next[i];
      mask[i] = mode === "replace" ? b : mode === "add" ? Math.max(a, b) : mode === "subtract" ? Math.max(0, a - b) : Math.min(a, b);
    }
    recomputeBounds(selection);
  }
  function selectAll(selection) {
    selection.mask.fill(255);
    selection.bounds = { x: 0, y: 0, w: selection.w, h: selection.h };
  }
  function selectNone(selection) {
    selection.mask.fill(0);
    selection.bounds = null;
  }
  function invert(selection) {
    for (let i = 0; i < selection.mask.length; i += 1) selection.mask[i] = 255 - selection.mask[i];
    recomputeBounds(selection);
  }
  function selectRect(selection, rect, mode = "replace") {
    const next = new Uint8Array(selection.mask.length);
    const x0 = Math.max(0, Math.round(rect.x));
    const y0 = Math.max(0, Math.round(rect.y));
    const x1 = Math.min(selection.w, Math.round(rect.x + rect.w));
    const y1 = Math.min(selection.h, Math.round(rect.y + rect.h));
    for (let y = y0; y < y1; y += 1) next.fill(255, y * selection.w + x0, y * selection.w + x1);
    combine(selection, next, mode);
  }
  function selectPolygon(selection, points, mode = "replace") {
    if (points.length < 3) return;
    const next = new Uint8Array(selection.mask.length);
    let minY = selection.h;
    let maxY = 0;
    points.forEach((point) => {
      minY = Math.min(minY, Math.floor(point.y));
      maxY = Math.max(maxY, Math.ceil(point.y));
    });
    for (let y = Math.max(0, minY); y <= Math.min(selection.h - 1, maxY); y += 1) {
      const crossings = [];
      for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
        const a = points[j];
        const b = points[i];
        if (a.y > y + 0.5 !== b.y > y + 0.5) {
          crossings.push(a.x + (y + 0.5 - a.y) / (b.y - a.y) * (b.x - a.x));
        }
      }
      crossings.sort((p, q) => p - q);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const from = Math.max(0, Math.ceil(crossings[i] - 0.5));
        const to = Math.min(selection.w, Math.ceil(crossings[i + 1] - 0.5));
        for (let x = from; x < to; x += 1) next[y * selection.w + x] = 255;
      }
    }
    combine(selection, next, mode);
  }
  function magicWand(selection, surface, x, y, tolerance = 0.12, contiguous = true, mode = "replace") {
    const px = Math.floor(x);
    const py = Math.floor(y);
    if (px < 0 || py < 0 || px >= surface.w || py >= surface.h) return;
    const next = new Uint8Array(selection.mask.length);
    const data = surface.data;
    const seed = (py * surface.w + px) * 4;
    const near = (index) => {
      const i = index * 4;
      const dr = data[seed] - data[i];
      const dg = data[seed + 1] - data[i + 1];
      const db = data[seed + 2] - data[i + 2];
      const da = data[seed + 3] - data[i + 3];
      return Math.sqrt(dr * dr + dg * dg + db * db + da * da) / 510 <= tolerance;
    };
    if (!contiguous) {
      for (let p = 0; p < next.length; p += 1) if (near(p)) next[p] = 255;
    } else {
      const stack = [py * surface.w + px];
      while (stack.length) {
        const p = stack.pop();
        if (next[p]) continue;
        if (!near(p)) continue;
        next[p] = 255;
        const cx = p % surface.w;
        if (cx > 0) stack.push(p - 1);
        if (cx < surface.w - 1) stack.push(p + 1);
        if (p >= surface.w) stack.push(p - surface.w);
        if (p < next.length - surface.w) stack.push(p + surface.w);
      }
    }
    combine(selection, next, mode);
  }
  function feather(selection, radius) {
    const r = Math.max(0, Math.round(radius));
    if (!r) return;
    const { w, h, mask } = selection;
    const temp = new Uint8Array(mask.length);
    const blurOnce = (from, to) => {
      const line = new Uint8Array(Math.max(w, h));
      for (let y = 0; y < h; y += 1) {
        let sum = 0;
        for (let x = -r; x <= r; x += 1) sum += from[y * w + Math.min(w - 1, Math.max(0, x))];
        for (let x = 0; x < w; x += 1) {
          line[x] = Math.round(sum / (r * 2 + 1));
          sum -= from[y * w + Math.min(w - 1, Math.max(0, x - r))];
          sum += from[y * w + Math.min(w - 1, Math.max(0, x + r + 1))];
        }
        for (let x = 0; x < w; x += 1) to[y * w + x] = line[x];
      }
      for (let x = 0; x < w; x += 1) {
        let sum = 0;
        for (let y = -r; y <= r; y += 1) sum += to[Math.min(h - 1, Math.max(0, y)) * w + x];
        for (let y = 0; y < h; y += 1) {
          line[y] = Math.round(sum / (r * 2 + 1));
          sum -= to[Math.min(h - 1, Math.max(0, y - r)) * w + x];
          sum += to[Math.min(h - 1, Math.max(0, y + r + 1)) * w + x];
        }
        for (let y = 0; y < h; y += 1) to[y * w + x] = line[y];
      }
    };
    blurOnce(mask, temp);
    blurOnce(temp, mask);
    recomputeBounds(selection);
  }
  function clearInside(surface, selection) {
    if (isEmpty(selection)) {
      surface.data.fill(0);
      return;
    }
    for (let p = 0; p < selection.mask.length; p += 1) {
      const cut = selection.mask[p] / 255;
      if (cut > 0) surface.data[p * 4 + 3] = surface.data[p * 4 + 3] * (1 - cut);
    }
  }
  function edgePixels(selection) {
    const edges = [];
    if (isEmpty(selection)) return edges;
    const { w, h, mask } = selection;
    const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] >= 128;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (!on(x, y)) continue;
        if (!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1)) edges.push([x, y]);
      }
    }
    return edges;
  }

  // src/widgets/meok/rembg.ts
  var CDN = "https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm";
  function workerCode() {
    return [
      "self.onmessage = async (event) => {",
      "  try {",
      "    const { blob, model } = event.data;",
      '    const mod = await import("' + CDN + '");',
      "    const run = mod.removeBackground || mod.default;",
      '    const progress = (key, current, total) => self.postMessage({ t: "p", key, current, total });',
      '    const options = (device) => ({ model, device, output: { format: "image/png", type: "foreground" }, progress });',
      "    let result;",
      '    try { result = await run(blob, options("gpu")); }',
      '    catch (_) { result = await run(blob, options("cpu")); }',
      '    self.postMessage({ t: "d", blob: result });',
      "  } catch (error) {",
      '    self.postMessage({ t: "e", message: (error && error.message) || String(error) });',
      "  }",
      "};"
    ].join("\n");
  }
  function removeBackgroundInWorker(blob, model, onProgress) {
    const url = URL.createObjectURL(new Blob([workerCode()], { type: "text/javascript" }));
    const worker = new Worker(url, { type: "module" });
    let settled = false;
    const cleanup = () => {
      if (settled) return;
      settled = true;
      try {
        worker.terminate();
      } catch {
      }
      try {
        URL.revokeObjectURL(url);
      } catch {
      }
    };
    const promise = new Promise((resolve, reject) => {
      worker.onmessage = (event) => {
        const data = event.data;
        if (data.t === "p") {
          onProgress({ key: data.key || "", ratio: data.total ? (data.current || 0) / data.total : -1 });
        } else if (data.t === "d" && data.blob) {
          cleanup();
          resolve(data.blob);
        } else if (data.t === "e") {
          cleanup();
          reject(new Error(data.message || "rembg failed"));
        }
      };
      worker.onerror = (event) => {
        cleanup();
        reject(new Error(event.message || "worker failed"));
      };
      worker.postMessage({ blob, model });
    });
    return { promise, cancel: cleanup };
  }
  async function removeBackgroundHere(blob, model, onProgress) {
    const mod = await import(
      /* @vite-ignore */
      CDN
    );
    const run = mod.removeBackground || mod.default;
    if (!run) throw new Error("rembg module missing");
    const options = (device) => ({
      model,
      device,
      output: { format: "image/png", type: "foreground" },
      progress: (key, current2, total) => onProgress({ key, ratio: total ? current2 / total : -1 })
    });
    try {
      return await run(blob, options("gpu"));
    } catch {
      return await run(blob, options("cpu"));
    }
  }
  function removeBackground(blob, model, onProgress) {
    try {
      return removeBackgroundInWorker(blob, model, onProgress);
    } catch {
      let cancelled = false;
      return {
        promise: removeBackgroundHere(blob, model, onProgress).then((result) => {
          if (cancelled) throw new Error("cancelled");
          return result;
        }),
        cancel: () => {
          cancelled = true;
        }
      };
    }
  }

  // src/widgets/meok/storage.ts
  function packSurface(surface) {
    const src = surface.data;
    const count = surface.w * surface.h;
    const out = new Uint8Array(count * 4 + Math.ceil(count / 127) + 8);
    let at = 0;
    let p = 0;
    const same = (a, b) => src[a * 4] === src[b * 4] && src[a * 4 + 1] === src[b * 4 + 1] && src[a * 4 + 2] === src[b * 4 + 2] && src[a * 4 + 3] === src[b * 4 + 3];
    while (p < count) {
      let run = 1;
      while (run < 127 && p + run < count && same(p, p + run)) run += 1;
      if (run > 1) {
        out[at++] = run;
        out.set(src.subarray(p * 4, p * 4 + 4), at);
        at += 4;
        p += run;
        continue;
      }
      let literal = 1;
      while (literal < 127 && p + literal < count && !same(p + literal, p + literal - 1)) literal += 1;
      out[at++] = 128 + literal;
      out.set(src.subarray(p * 4, (p + literal) * 4), at);
      at += literal * 4;
      p += literal;
    }
    return out.slice(0, at);
  }
  function unpackSurface(packed, w, h) {
    const out = createSurface(w, h);
    const count = w * h;
    let at = 0;
    let p = 0;
    while (at < packed.length && p < count) {
      const head = packed[at++];
      if (head === 0) break;
      if (head < 128) {
        const pixel = packed.subarray(at, at + 4);
        at += 4;
        for (let i = 0; i < head && p < count; i += 1, p += 1) out.data.set(pixel, p * 4);
      } else {
        const literal = head - 128;
        for (let i = 0; i < literal && p < count; i += 1, p += 1) {
          out.data.set(packed.subarray(at + i * 4, at + i * 4 + 4), p * 4);
        }
        at += literal * 4;
      }
    }
    return out;
  }
  function packDoc(doc, now = Date.now()) {
    return {
      version: 1,
      w: doc.w,
      h: doc.h,
      frames: doc.frames,
      fps: doc.fps,
      grid: doc.grid,
      palette: doc.palette.slice(),
      name: doc.name,
      activeLayer: doc.activeLayer,
      activeFrame: doc.activeFrame,
      savedAt: now,
      layers: doc.layers.map((layer) => ({
        id: layer.id,
        name: layer.name,
        visible: layer.visible,
        locked: layer.locked,
        opacity: layer.opacity,
        blend: layer.blend,
        clip: layer.clip,
        cels: layer.cels.map((cel) => cel ? packSurface(cel) : null),
        /* 마스크는 알파만 있는 판으로 접는다. 접는 길을 하나로 둔다. */
        mask: layer.mask ? packSurface(maskToSurface(layer.mask, doc.w, doc.h)) : null
      }))
    };
  }
  var maskToSurface = (mask, w, h) => {
    const surface = createSurface(w, h);
    for (let p = 0; p < mask.length; p += 1) surface.data[p * 4 + 3] = mask[p];
    return surface;
  };
  var isStoredDoc = (raw) => {
    const value = raw;
    return !!value && value.version === 1 && Array.isArray(value.layers) && typeof value.w === "number";
  };
  function unpackDoc(stored) {
    const w = Math.max(1, stored.w | 0);
    const h = Math.max(1, stored.h | 0);
    const frames = Math.max(1, stored.frames | 0);
    const layers = stored.layers.map((layer) => {
      const cels = new Array(frames).fill(null);
      layer.cels.slice(0, frames).forEach((cel, index) => {
        cels[index] = cel ? unpackSurface(toBytes(cel), w, h) : null;
      });
      let mask = null;
      if (layer.mask) {
        const surface = unpackSurface(toBytes(layer.mask), w, h);
        mask = new Uint8ClampedArray(w * h);
        for (let p = 0; p < mask.length; p += 1) mask[p] = surface.data[p * 4 + 3];
      }
      return {
        id: layer.id,
        name: layer.name,
        visible: layer.visible !== false,
        locked: !!layer.locked,
        opacity: typeof layer.opacity === "number" ? layer.opacity : 1,
        blend: layer.blend || "normal",
        clip: !!layer.clip,
        mask,
        cels
      };
    });
    if (!layers.length) throw new Error("\uB808\uC774\uC5B4\uAC00 \uC5C6\uB294 \uC800\uC7A5\uBCF8");
    const activeLayer2 = layers.some((l) => l.id === stored.activeLayer) ? stored.activeLayer : layers[0].id;
    return {
      w,
      h,
      frames,
      fps: Math.max(1, Math.min(60, stored.fps || 12)),
      grid: Math.max(0, stored.grid | 0),
      palette: Array.isArray(stored.palette) ? stored.palette.slice(0, 32) : [],
      name: String(stored.name || "untitled"),
      activeLayer: activeLayer2,
      activeFrame: Math.max(0, Math.min(frames - 1, stored.activeFrame | 0)),
      layers
    };
  }
  function toBytes(value) {
    if (value instanceof Uint8Array) return value;
    if (Array.isArray(value)) return Uint8Array.from(value);
    if (value && typeof value === "object") {
      const record = value;
      const keys = Object.keys(record);
      const out = new Uint8Array(keys.length);
      keys.forEach((key) => {
        out[Number(key)] = record[key];
      });
      return out;
    }
    return new Uint8Array(0);
  }

  // src/widgets/meok/view.ts
  var CanvasView = class {
    constructor(canvas, w, h) {
      /** 확대율 (1 = 원본 크기) */
      this.scale = 1;
      /** 그림 왼쪽 위가 화면 어디에 오나(CSS px) */
      this.offsetX = 0;
      this.offsetY = 0;
      /** 픽셀 격자를 그릴 칸 크기. 0 = 안 그림. */
      this.grid = 0;
      this.dpr = 1;
      this.frame = 0;
      /** 고른 자리의 경계 픽셀. 달리는 개미 테두리를 그린다. */
      this.selectionEdges = [];
      /** 개미가 흐르는 위치. 올릴 때마다 점선이 한 칸씩 움직인다. */
      this.antPhase = 0;
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.buffer = document.createElement("canvas");
      this.buffer.width = w;
      this.buffer.height = h;
      this.bufferCtx = this.buffer.getContext("2d");
      this.image = this.bufferCtx.createImageData(w, h);
    }
    setSelectionEdges(edges) {
      this.selectionEdges = edges;
    }
    get hasSelectionEdges() {
      return this.selectionEdges.length > 0;
    }
    get docW() {
      return this.buffer.width;
    }
    get docH() {
      return this.buffer.height;
    }
    /** 문서 크기가 바뀌면 속판도 새로 뜬다. */
    resizeDoc(w, h) {
      if (this.buffer.width === w && this.buffer.height === h) return;
      this.buffer.width = w;
      this.buffer.height = h;
      this.image = this.bufferCtx.createImageData(w, h);
    }
    /** 화면 크기(CSS px)를 캔버스에 맞춘다. 고해상도 화면에서 흐려지지 않게 dpr 을 곱한다. */
    resizeViewport(width, height, dpr = 1) {
      this.dpr = Math.max(1, dpr);
      this.canvas.width = Math.max(1, Math.round(width * this.dpr));
      this.canvas.height = Math.max(1, Math.round(height * this.dpr));
      this.canvas.style.width = width + "px";
      this.canvas.style.height = height + "px";
    }
    get viewW() {
      return this.canvas.width / this.dpr;
    }
    get viewH() {
      return this.canvas.height / this.dpr;
    }
    /** 그림 전체가 보이게 맞춘다. */
    fit(padding = 24) {
      const scale = Math.min(
        (this.viewW - padding * 2) / this.docW,
        (this.viewH - padding * 2) / this.docH
      );
      this.scale = Math.max(0.02, Math.min(64, scale));
      this.center();
    }
    center() {
      this.offsetX = (this.viewW - this.docW * this.scale) / 2;
      this.offsetY = (this.viewH - this.docH * this.scale) / 2;
    }
    /** 화면의 한 점을 붙잡은 채 확대한다. 커서 밑 그림이 안 미끄러진다. */
    zoomAt(viewX, viewY, factor) {
      const before = this.toDoc(viewX, viewY);
      this.scale = Math.max(0.02, Math.min(64, this.scale * factor));
      const after = this.toDoc(viewX, viewY);
      this.offsetX += (after.x - before.x) * this.scale;
      this.offsetY += (after.y - before.y) * this.scale;
    }
    pan(dx, dy) {
      this.offsetX += dx;
      this.offsetY += dy;
    }
    /** 화면 좌표(CSS px, 캔버스 기준) → 그림 좌표. */
    toDoc(viewX, viewY) {
      return { x: (viewX - this.offsetX) / this.scale, y: (viewY - this.offsetY) / this.scale };
    }
    /**
     * 합성 결과를 속판에 얹는다. `rect` 를 주면 그 자리만.
     *
     * 옮기는 것도 그 자리만. 예전에는 `rect` 를 받고도 `data.set(flat.data)` 로 판 전체를
     * 베꼈다 (4096^2 이면 붓질 한 번에 64MB). 줄 단위로 자르면 붓 자리만 지나감.
     */
    blit(flat, rect) {
      if (!rect) {
        this.image.data.set(flat.data);
        this.bufferCtx.putImageData(this.image, 0, 0);
        return;
      }
      const stride = this.image.width * 4;
      for (let y = rect.y; y < rect.y + rect.h; y += 1) {
        const from = y * stride + rect.x * 4;
        this.image.data.set(flat.data.subarray(from, from + rect.w * 4), from);
      }
      this.bufferCtx.putImageData(this.image, 0, 0, rect.x, rect.y, rect.w, rect.h);
    }
    /** 다음 화면 새로고침 때 한 번만 다시 그린다(붓질 중 그리기 요청이 몰려도 한 번). */
    invalidate() {
      if (this.frame) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.paint();
      });
    }
    dispose() {
      if (this.frame) cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
    paint() {
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.viewW, this.viewH);
      const w = this.docW * this.scale;
      const h = this.docH * this.scale;
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.offsetX, this.offsetY, w, h);
      ctx.clip();
      const cell = 14;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(this.offsetX, this.offsetY, w, h);
      ctx.fillStyle = "#e8ebf0";
      const startX = Math.floor(this.offsetX / cell) * cell;
      const startY = Math.floor(this.offsetY / cell) * cell;
      for (let y = startY; y < this.offsetY + h; y += cell) {
        for (let x = startX; x < this.offsetX + w; x += cell) {
          if ((x / cell + y / cell) % 2 === 0) ctx.fillRect(x, y, cell, cell);
        }
      }
      ctx.restore();
      ctx.imageSmoothingEnabled = this.scale < 1;
      ctx.drawImage(this.buffer, this.offsetX, this.offsetY, w, h);
      if (this.grid > 0 && this.grid * this.scale >= 8) {
        ctx.save();
        ctx.strokeStyle = "rgba(120,140,170,.28)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x <= this.docW; x += this.grid) {
          const sx = Math.round(this.offsetX + x * this.scale) + 0.5;
          ctx.moveTo(sx, this.offsetY);
          ctx.lineTo(sx, this.offsetY + h);
        }
        for (let y = 0; y <= this.docH; y += this.grid) {
          const sy = Math.round(this.offsetY + y * this.scale) + 0.5;
          ctx.moveTo(this.offsetX, sy);
          ctx.lineTo(this.offsetX + w, sy);
        }
        ctx.stroke();
        ctx.restore();
      }
      if (this.selectionEdges.length) {
        const step = Math.max(1, Math.ceil(this.selectionEdges.length / 3e4));
        const size = Math.max(1, this.scale);
        for (let i = 0; i < this.selectionEdges.length; i += step) {
          const point = this.selectionEdges[i];
          const sx = this.offsetX + point[0] * this.scale;
          const sy = this.offsetY + point[1] * this.scale;
          ctx.fillStyle = (point[0] + point[1] + this.antPhase) % 8 < 4 ? "#101418" : "#f4f7ff";
          ctx.fillRect(sx, sy, size, size);
        }
      }
      ctx.strokeStyle = "rgba(90,110,140,.55)";
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(this.offsetX) + 0.5, Math.round(this.offsetY) + 0.5, Math.round(w), Math.round(h));
    }
  };

  // ../karmolab/src/lib/foundry.ts
  var TOKEN_KEY = "karmolab_foundry_token";
  var BASE_KEY = "karmolab_foundry_base";
  var DEFAULT_BASE = "https://laptop.mascari4615.com";
  var foundryBase = () => {
    try {
      return localStorage.getItem(BASE_KEY) || DEFAULT_BASE;
    } catch {
      return DEFAULT_BASE;
    }
  };
  var foundryToken = () => {
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  };
  var setFoundryToken = (token) => {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
    }
  };
  var canUpload = () => foundryToken().length > 0;
  function toBase64(bytes) {
    let out = "";
    const step = 32768;
    for (let i = 0; i < bytes.length; i += step) {
      out += String.fromCharCode(...bytes.subarray(i, i + step));
    }
    return btoa(out);
  }
  async function uploadToFoundry(input) {
    const token = foundryToken();
    if (!token) throw new Error("\uC120\uBC18 \uC5F4\uC1E0\uAC00 \uC5C6\uB2E4. \uC124\uC815\uC5D0\uC11C \uB123\uC5B4\uB77C");
    const response = await fetch(`${foundryBase()}/foundry`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        tool: input.tool,
        title: input.title,
        mime: input.mime,
        data: toBase64(input.bytes),
        recipe: input.recipe
      })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.ok || !body.item) {
      throw new Error(body.error || `\uC120\uBC18\uC774 \uC548 \uBC1B\uC558\uB2E4 (${response.status})`);
    }
    return { ...body.item, url: `${foundryBase()}${body.item.url ?? "/foundry/" + body.item.id}` };
  }

  // src/widgets/meok/meok.ts
  var esc2 = (value) => String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  var T2 = (key, fallback) => t("meok." + key, void 0, fallback);
  function surfaceToCanvas(surface) {
    const canvas = document.createElement("canvas");
    canvas.width = surface.w;
    canvas.height = surface.h;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(surface.w, surface.h);
    image.data.set(surface.data);
    ctx.putImageData(image, 0, 0);
    return canvas;
  }
  function imageToSurface(source, w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(source, 0, 0, w, h);
    const image = ctx.getImageData(0, 0, w, h);
    const surface = createSurface(w, h);
    surface.data.set(image.data);
    return surface;
  }
  var safeName = (name) => name.trim().replace(/[^a-z0-9가-힣_-]+/gi, "-") || "artwork";
  function textSurface(text, size, color, w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = color;
    ctx.textBaseline = "top";
    ctx.font = "600 " + size + 'px "Pretendard Variable", Pretendard, system-ui, sans-serif';
    const lines = text.split(String.fromCharCode(10));
    const lineHeight = size * 1.28;
    let top = Math.max(0, (h - lines.length * lineHeight) / 2);
    lines.forEach((line) => {
      const width = ctx.measureText(line).width;
      ctx.fillText(line, Math.max(0, (w - width) / 2), top);
      top += lineHeight;
    });
    const image = ctx.getImageData(0, 0, w, h);
    const surface = createSurface(w, h);
    surface.data.set(image.data);
    return surface;
  }
  var DB_NAME = "meok";
  var STORE = "docs";
  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function saveLast(stored) {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(stored, "last");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }
  async function loadLast() {
    const db = await openDb();
    const value = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get("last");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return isStoredDoc(value) ? value : null;
  }
  function buildMeok(container) {
    let doc = createDoc(1024, 1024, T2("untitled", "\uC0C8 \uADF8\uB9BC"));
    const history = new History(300, 900, 512 * 1024 * 1024);
    let brush = defaultBrush();
    let tool = "brush";
    let onionBefore = 0;
    let onionAfter = 0;
    let stopPlaying = null;
    let stroke = null;
    let panning = null;
    let spaceDown = false;
    let selection = createSelection(doc.w, doc.h);
    let picking = null;
    let stopAnts = null;
    container.classList.add("meok-host");
    const page = container.closest(".tool-page");
    page?.classList.add("meok-page");
    if (Toolbox.isDesktopApp?.()) page?.classList.add("meok-app");
    Toolbox.onDispose?.(() => {
      page?.classList.remove("meok-page", "meok-app");
    });
    container.innerHTML = meokMarkup();
    injectStyles();
    const root = container.querySelector(".meok");
    const pick = (selector) => root.querySelector(selector);
    const canvas = pick("[data-canvas]");
    const wrap = pick("[data-canvas-wrap]");
    const status = pick("[data-status]");
    const view = new CanvasView(canvas, doc.w, doc.h);
    let flat = createSurface(doc.w, doc.h);
    const say = (message) => {
      status.textContent = message;
    };
    const syncZoom = () => {
      pick("[data-zoom]").textContent = Math.round(view.scale * 100) + "%";
    };
    function repaint(rect) {
      composite(doc, doc.activeFrame, void 0, {
        into: flat,
        rect,
        onionBefore,
        onionAfter
      });
      view.blit(flat, rect);
      view.invalidate();
    }
    function selectionChanged() {
      view.setSelectionEdges(edgePixels(selection));
      if (stopAnts) {
        stopAnts();
        stopAnts = null;
      }
      if (view.hasSelectionEdges) {
        stopAnts = intervalWhileVisible(() => {
          view.antPhase += 1;
          view.invalidate();
        }, 120);
      }
      const empty = isEmpty(selection);
      root.querySelectorAll("[data-needs-selection]").forEach((button) => {
        button.disabled = empty;
      });
      syncMaskButtons();
      view.invalidate();
    }
    let emotePreset = EMOTE_PRESETS[0];
    let shotTimer = 0;
    function renderEmotePicks() {
      const box = pick("[data-emote-picks]");
      box.innerHTML = EMOTE_PRESETS.map(
        (preset) => '<button data-emote-pick="' + preset.id + '"' + (preset.id === emotePreset.id ? ' class="active"' : "") + ">" + esc2(T2("emote." + preset.id, preset.label)) + "</button>"
      ).join("");
      box.querySelectorAll("[data-emote-pick]").forEach((button) => {
        button.onclick = () => {
          emotePreset = findPreset(button.dataset.emotePick || "");
          renderEmotePicks();
          renderEmoteShots();
        };
      });
    }
    function renderEmoteShots() {
      const box = pick("[data-emote-shots]");
      const note = pick("[data-emote-note]");
      box.innerHTML = "";
      const baked = composite(doc, doc.activeFrame);
      const source = surfaceToCanvas(baked);
      emotePreset.sizes.forEach((size) => {
        const fit = fitBox(doc.w, doc.h, size);
        const shot = document.createElement("canvas");
        shot.width = fit.w;
        shot.height = fit.h;
        const ctx = shot.getContext("2d");
        if (ctx) {
          ctx.imageSmoothingEnabled = doc.grid === 0;
          ctx.drawImage(source, 0, 0, fit.w, fit.h);
        }
        const cell = document.createElement("div");
        cell.className = "meok-emote-shot";
        shot.style.width = fit.w + "px";
        shot.style.height = fit.h + "px";
        cell.appendChild(shot);
        const caption = document.createElement("small");
        caption.textContent = fit.w + "x" + fit.h;
        cell.appendChild(caption);
        box.appendChild(cell);
      });
      note.textContent = T2("emote." + emotePreset.id + ".note", emotePreset.note);
    }
    function syncMaskButtons() {
      const layer = activeLayer(doc);
      const has = !!(layer && layer.mask);
      root.querySelectorAll("[data-needs-mask]").forEach((button) => {
        button.disabled = !has;
      });
    }
    const selectionMask = () => isEmpty(selection) ? null : selection.mask;
    function reflowDoc() {
      view.resizeDoc(doc.w, doc.h);
      view.grid = doc.grid;
      selection = createSelection(doc.w, doc.h);
      selectionChanged();
      flat = createSurface(doc.w, doc.h);
      pick("[data-name]").value = doc.name;
      pick("[data-fps]").value = String(doc.fps);
      view.fit();
      syncZoom();
      renderLayers();
      renderFrames();
      renderPalette();
      renderEmotePicks();
      renderEmoteShots();
      repaint();
    }
    function renderLayers() {
      const list = pick("[data-layers]");
      list.innerHTML = "";
      [...doc.layers].reverse().forEach((layer) => {
        const row = document.createElement("div");
        row.className = "meok-layer" + (layer.id === doc.activeLayer ? " active" : "");
        row.innerHTML = '<button class="meok-eye' + (layer.visible ? " is-on" : "") + '" title="' + esc2(T2("toggleVisible", "\uBCF4\uC774\uAE30/\uC228\uAE30\uAE30")) + '"></button><canvas class="meok-thumb" width="40" height="40"></canvas><span class="meok-layer-name" title="' + esc2(T2("renameHelp", "\uB450 \uBC88 \uB204\uB974\uBA74 \uC774\uB984 \uACE0\uCE58\uAE30")) + '">' + esc2(layer.name) + (layer.mask ? ' <b class="meok-maskmark" title="' + esc2(T2("hasMask", "\uAC00\uB9BC\uB9C9\uC774 \uAC78\uB824 \uC788\uB2E4")) + '">\u25D0</b>' : "") + '</span><button class="meok-lock' + (layer.locked ? " is-on" : "") + '" title="' + esc2(T2("toggleLock", "\uC7A0\uADF8\uAE30")) + '"></button>';
        const thumb = row.querySelector("canvas");
        const cel = celAt(layer, doc.activeFrame);
        if (cel) {
          const ctx = thumb.getContext("2d");
          ctx.drawImage(surfaceToCanvas(cel), 0, 0, 40, 40);
        }
        row.querySelector(".meok-eye").onclick = (event) => {
          event.stopPropagation();
          history.run(fieldChange(layer, "visible", !layer.visible, T2("toggleVisible", "\uBCF4\uC774\uAE30/\uC228\uAE30\uAE30")));
          renderLayers();
          repaint();
        };
        row.querySelector(".meok-lock").onclick = (event) => {
          event.stopPropagation();
          layer.locked = !layer.locked;
          renderLayers();
        };
        const nameEl = row.querySelector(".meok-layer-name");
        nameEl.ondblclick = (event) => {
          event.stopPropagation();
          const next = prompt(T2("renamePrompt", "\uB808\uC774\uC5B4 \uC774\uB984"), layer.name);
          if (next != null && next.trim()) {
            history.run(fieldChange(layer, "name", next.trim(), T2("rename", "\uC774\uB984 \uBC14\uAFB8\uAE30")));
            renderLayers();
          }
        };
        row.onclick = () => {
          doc.activeLayer = layer.id;
          renderLayers();
          syncLayerProps();
        };
        row.draggable = true;
        row.ondragstart = (event) => {
          event.dataTransfer?.setData("text/plain", layer.id);
        };
        row.ondragover = (event) => event.preventDefault();
        row.ondrop = (event) => {
          event.preventDefault();
          const moved = event.dataTransfer?.getData("text/plain");
          if (!moved || moved === layer.id) return;
          const to = doc.layers.findIndex((l) => l.id === layer.id);
          if (moveLayer(doc, moved, to)) {
            renderLayers();
            repaint();
          }
        };
        row.tabIndex = 0;
        row.onkeydown = (event) => {
          const step = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
          if (step === 0) return;
          event.preventDefault();
          const at = doc.layers.findIndex((l) => l.id === layer.id);
          const to = at + step;
          if (to < 0 || to >= doc.layers.length) return;
          if (moveLayer(doc, layer.id, to)) {
            doc.activeLayer = layer.id;
            renderLayers();
            repaint();
            const again = list.querySelector(`[data-layer="${layer.id}"]`);
            if (again instanceof HTMLElement) again.focus();
          }
        };
        row.dataset.layer = layer.id;
        row.title = `${row.title || ""}, \uC704/\uC544\uB798 \uD654\uC0B4\uD45C\uB85C \uC21C\uC11C \uBC14\uAFB8\uAE30`.trim();
        list.append(row);
      });
      syncLayerProps();
      syncMaskButtons();
    }
    function syncLayerProps() {
      const layer = activeLayer(doc);
      const opacity = pick('[data-layer="opacity"]');
      const blend = pick('[data-layer="blend"]');
      const clip = pick('[data-layer="clip"]');
      if (!blend.options.length) {
        BLEND_MODES.forEach((mode) => {
          const option = document.createElement("option");
          option.value = mode;
          option.textContent = T2("blend." + mode, mode);
          blend.append(option);
        });
      }
      if (!layer) return;
      opacity.value = String(layer.opacity);
      blend.value = layer.blend;
      clip.checked = layer.clip;
    }
    function renderFrames() {
      const strip = pick("[data-frames]");
      strip.innerHTML = "";
      for (let f = 0; f < doc.frames; f += 1) {
        const button = document.createElement("button");
        button.className = "meok-frame" + (f === doc.activeFrame ? " active" : "");
        const held = doc.layers.every((layer) => isHold(layer, f));
        button.innerHTML = '<canvas width="34" height="34"></canvas><small>' + (f + 1) + (held && f > 0 ? ", " : "") + "</small>";
        const thumb = button.querySelector("canvas");
        const ctx = thumb.getContext("2d");
        ctx.drawImage(surfaceToCanvas(composite(doc, f)), 0, 0, 34, 34);
        button.onclick = () => {
          doc.activeFrame = f;
          renderFrames();
          renderLayers();
          repaint();
        };
        strip.append(button);
      }
    }
    function renderPalette() {
      const box = pick("[data-palette]");
      box.innerHTML = "";
      doc.palette.forEach((color) => {
        const swatch = document.createElement("button");
        swatch.className = "meok-swatch";
        swatch.style.background = color;
        swatch.title = color;
        swatch.onclick = () => {
          const rgba = parseHex(color);
          if (!rgba) return;
          brush.color = [rgba[0], rgba[1], rgba[2]];
          pick("[data-color]").value = toHex(rgba[0], rgba[1], rgba[2]);
        };
        box.append(swatch);
      });
    }
    const canDraw = () => {
      const layer = activeLayer(doc);
      if (!layer) return null;
      if (layer.locked) {
        say(T2("lockedLayer", "\uC7A0\uAE34 \uB808\uC774\uC5B4\uB2E4"));
        return null;
      }
      if (!layer.visible) {
        say(T2("hiddenLayer", "\uC228\uAE34 \uB808\uC774\uC5B4\uC5D0\uB294 \uC548 \uADF8\uB824\uC9C4\uB2E4"));
        return null;
      }
      return layer;
    };
    const toView = (event) => {
      const rect = canvas.getBoundingClientRect();
      const z = uiZoom(canvas);
      return { x: (event.clientX - rect.left) / z, y: (event.clientY - rect.top) / z };
    };
    const toDoc = (event) => {
      const at = toView(event);
      return view.toDoc(at.x, at.y);
    };
    canvas.addEventListener("pointerdown", (event) => {
      canvas.setPointerCapture(event.pointerId);
      const point = toDoc(event);
      if (tool === "pan" || spaceDown || event.button === 1) {
        panning = { x: event.clientX, y: event.clientY };
        return;
      }
      if (tool === "marquee" || tool === "lasso") {
        picking = { from: point, points: [point] };
        return;
      }
      if (tool === "wand") {
        magicWand(selection, flat, point.x, point.y, 0.14, !event.altKey, pickMode(event));
        selectionChanged();
        say(isEmpty(selection) ? T2("selectedNone", "\uACE0\uB978 \uAC83\uC774 \uC5C6\uB2E4") : T2("selected", "\uACE8\uB790\uB2E4"));
        return;
      }
      if (tool === "pick") {
        const color = pickColor(flat, point.x, point.y);
        if (color) {
          brush.color = [color[0], color[1], color[2]];
          pick("[data-color]").value = toHex(color[0], color[1], color[2]);
          say(T2("picked", "\uC0C9\uC744 \uC9D1\uC5C8\uB2E4"));
        }
        return;
      }
      const layer = canDraw();
      if (!layer) return;
      const cel = ensureCel(doc, layer, doc.activeFrame);
      if (tool === "fill") {
        const before = cloneSurface(cel);
        const changed = floodFill(cel, point.x, point.y, [brush.color[0], brush.color[1], brush.color[2], 255], {
          tolerance: 0.06,
          grid: doc.grid || 1,
          selection: selectionMask()
        });
        if (changed) {
          const patch = pixelPatch(cel, before, T2("toolFill", "\uCC44\uC6B0\uAE30"));
          if (patch) history.push(patch);
          renderLayers();
          repaint();
          touched();
        }
        return;
      }
      stroke = new Stroke(cel, {
        ...brush,
        mode: tool === "eraser" ? "erase" : "paint",
        pixel: doc.grid > 0,
        grid: doc.grid || 1
      }, selectionMask());
      stroke.begin({ x: point.x, y: point.y, pressure: event.pressure || 0.5 });
      repaint(stroke.dirty || void 0);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (panning) {
        const z = uiZoom(canvas);
        view.pan((event.clientX - panning.x) / z, (event.clientY - panning.y) / z);
        panning = { x: event.clientX, y: event.clientY };
        view.invalidate();
        return;
      }
      if (picking) {
        const point2 = toDoc(event);
        if (tool === "lasso") picking.points.push(point2);
        else picking.points = [point2];
        previewSelection(event);
        return;
      }
      if (!stroke) return;
      const point = toDoc(event);
      const previous = stroke.dirty;
      stroke.move({ x: point.x, y: point.y, pressure: event.pressure || 0.5 });
      const now = stroke.dirty;
      if (now) repaint(previous ? union(previous, now) : now);
    });
    const pickMode = (event) => event.shiftKey && event.altKey ? "intersect" : event.shiftKey ? "add" : event.altKey ? "subtract" : "replace";
    function previewSelection(event) {
      if (!picking) return;
      const backup = selection;
      selection = createSelection(doc.w, doc.h);
      selection.mask.set(backup.mask);
      selection.bounds = backup.bounds;
      applyPicking(event);
      view.setSelectionEdges(edgePixels(selection));
      view.invalidate();
      selection = backup;
    }
    function applyPicking(event) {
      if (!picking) return;
      const mode = pickMode(event);
      if (tool === "lasso") {
        selectPolygon(selection, picking.points, mode);
        return;
      }
      const to = picking.points[picking.points.length - 1];
      const rect = {
        x: Math.min(picking.from.x, to.x),
        y: Math.min(picking.from.y, to.y),
        w: Math.abs(to.x - picking.from.x),
        h: Math.abs(to.y - picking.from.y)
      };
      if (rect.w < 1 || rect.h < 1) selectNone(selection);
      else selectRect(selection, rect, mode);
    }
    const endStroke = (event) => {
      panning = null;
      if (picking) {
        if (event) applyPicking(event);
        picking = null;
        selectionChanged();
        return;
      }
      if (!stroke) return;
      const layer = activeLayer(doc);
      const cel = layer ? layer.cels[doc.activeFrame] : null;
      const before = stroke.base;
      stroke.end();
      if (cel) {
        const patch = pixelPatch(cel, before, tool === "eraser" ? T2("toolEraser", "\uC9C0\uC6B0\uAC1C") : T2("toolBrush", "\uBD93"));
        if (patch) history.push(patch);
      }
      stroke = null;
      renderLayers();
      renderFrames();
      touched();
    };
    canvas.addEventListener("pointerup", (event) => endStroke(event));
    canvas.addEventListener("pointercancel", (event) => endStroke(event));
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      const at = toView(event);
      view.zoomAt(at.x, at.y, event.deltaY < 0 ? 1.12 : 1 / 1.12);
      syncZoom();
      view.invalidate();
    }, { passive: false });
    const union = (a, b) => {
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
    };
    root.querySelectorAll("[data-tool]").forEach((button) => {
      button.onclick = () => {
        tool = button.dataset.tool || "brush";
        root.querySelectorAll("[data-tool]").forEach((other) => other.classList.toggle("active", other === button));
        canvas.style.cursor = tool === "pan" ? "grab" : "crosshair";
      };
    });
    const brushOut = () => {
      ["size", "hardness", "opacity", "flow", "smoothing"].forEach((key) => {
        const input = pick('[data-brush="' + key + '"]');
        input.value = String(brush[key]);
        const out = root.querySelector('[data-out="' + key + '"]');
        out.textContent = key === "size" ? String(Math.round(brush.size)) : brush[key].toFixed(2);
      });
    };
    root.querySelectorAll("[data-brush]").forEach((input) => {
      input.oninput = () => {
        const key = input.dataset.brush;
        brush = { ...brush, [key]: Number(input.value) };
        brushOut();
        renderPresets();
      };
    });
    brushOut();
    pick("[data-color]").oninput = (event) => {
      const rgba = parseHex(event.target.value);
      if (rgba) brush.color = [rgba[0], rgba[1], rgba[2]];
    };
    pick("[data-name]").oninput = (event) => {
      doc.name = event.target.value;
    };
    pick("[data-fps]").onchange = (event) => {
      doc.fps = Math.max(1, Math.min(60, Number(event.target.value) || 12));
      event.target.value = String(doc.fps);
    };
    pick("[data-onion]").onchange = (event) => {
      const on = event.target.checked;
      onionBefore = on ? 2 : 0;
      onionAfter = on ? 1 : 0;
      repaint();
    };
    root.querySelectorAll("[data-layer]").forEach((input) => {
      input.onchange = () => {
        const layer = activeLayer(doc);
        if (!layer) return;
        const key = input.dataset.layer;
        if (key === "opacity") {
          history.run(fieldChange(layer, "opacity", Number(input.value), T2("layerOpacity", "\uBD88\uD22C\uBA85\uB3C4"), "opacity:" + layer.id));
        } else if (key === "blend") {
          history.run(fieldChange(layer, "blend", input.value, T2("blend", "\uC11E\uAE30")));
        } else if (key === "clip") {
          history.run(fieldChange(layer, "clip", input.checked, T2("clip", "\uC544\uB798\uC5D0 \uB07C\uC6B0\uAE30")));
        }
        repaint();
        renderLayers();
      };
      if (input instanceof HTMLInputElement && input.type === "range") {
        input.oninput = () => {
          const layer = activeLayer(doc);
          if (!layer) return;
          layer.opacity = Number(input.value);
          repaint();
        };
      }
    });
    const PRESET_KEY = "meok:brushes:v1";
    const loadPresets = () => {
      try {
        const raw = JSON.parse(localStorage.getItem(PRESET_KEY) || "[]");
        return Array.isArray(raw) ? raw.filter((item2) => item2 && item2.name && item2.brush).slice(0, 12) : [];
      } catch {
        return [];
      }
    };
    const savePresets = (presets) => {
      try {
        localStorage.setItem(PRESET_KEY, JSON.stringify(presets));
      } catch {
      }
    };
    function renderPresets() {
      const box = pick("[data-presets]");
      box.innerHTML = "";
      loadPresets().forEach((preset) => {
        const button = document.createElement("button");
        button.textContent = preset.name;
        button.title = T2("brushApply", "\uC774 \uBD93\uC73C\uB85C \uBC14\uAFB8\uAE30. \uC624\uB798 \uB204\uB974\uBA74 \uC9C0\uC6B4\uB2E4");
        button.onclick = () => {
          brush = { ...brush, ...preset.brush, color: brush.color };
          brushOut();
          say(preset.name);
        };
        button.oncontextmenu = (event) => {
          event.preventDefault();
          savePresets(loadPresets().filter((item2) => item2.name !== preset.name));
          renderPresets();
        };
        box.append(button);
      });
    }
    let saveTimer = 0;
    let saving = false;
    let dirtyAgain = false;
    function writeNow() {
      if (saving) {
        dirtyAgain = true;
        return;
      }
      saving = true;
      dirtyAgain = false;
      void saveLast(packDoc(doc)).then(() => {
        savedMark();
      }).catch(() => {
        say(T2("saveFailed", "\uC790\uB3D9 \uC800\uC7A5\uC774 \uB9C9\uD614\uB2E4. \uD30C\uC77C\uB85C \uB0B4\uBCF4\uB0B4 \uB450\uB294 \uAC8C \uC88B\uB2E4"));
      }).then(() => {
        saving = false;
        if (dirtyAgain) writeNow();
      });
    }
    function touched() {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        saveTimer = 0;
        writeNow();
      }, 1200);
      if (shotTimer) clearTimeout(shotTimer);
      const panel = root.querySelector(".meok-emote");
      if (panel && panel.open) shotTimer = window.setTimeout(() => {
        shotTimer = 0;
        renderEmoteShots();
      }, 400);
    }
    const savedMark = () => {
      const now = /* @__PURE__ */ new Date();
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      say(t("meok.savedAt", { time: hh + ":" + mm }, "{time} \uC5D0 \uC800\uC7A5\uB428"));
    };
    function transformDoc(label, fn, size) {
      const oldW = doc.w;
      const oldH = doc.h;
      const [nextW, nextH] = size(oldW, oldH);
      const before = doc.layers.map((layer) => layer.cels.slice());
      const beforeMasks = doc.layers.map((layer) => layer.mask);
      const after = doc.layers.map((layer) => layer.cels.map((cel) => cel ? fn(cel) : null));
      const afterMasks = doc.layers.map((layer, index) => {
        if (!layer.mask) return null;
        const wrapped = createSurface(oldW, oldH);
        for (let p = 0; p < layer.mask.length; p += 1) wrapped.data[p * 4 + 3] = layer.mask[p];
        const moved = fn(wrapped);
        const out = new Uint8ClampedArray(moved.w * moved.h);
        for (let p = 0; p < out.length; p += 1) out[p] = moved.data[p * 4 + 3];
        return index >= 0 ? out : null;
      });
      const put = (cels, masks, w, h) => {
        doc.w = w;
        doc.h = h;
        doc.layers.forEach((layer, index) => {
          layer.cels = cels[index].slice();
          layer.mask = masks[index];
        });
        selection = createSelection(doc.w, doc.h);
        flat = createSurface(doc.w, doc.h);
        view.resizeDoc(doc.w, doc.h);
        selectionChanged();
        view.fit();
        syncZoom();
        renderLayers();
        renderFrames();
        repaint();
        touched();
      };
      history.run({
        label,
        redo: () => put(after, afterMasks, nextW, nextH),
        undo: () => put(before, beforeMasks, oldW, oldH)
      });
    }
    function paintOp(label, fn) {
      const layer = canDraw();
      if (!layer) return;
      const cel = ensureCel(doc, layer, doc.activeFrame);
      const before = cloneSurface(cel);
      const next = fn(cel);
      cel.data.set(next.data);
      const patch = pixelPatch(cel, before, label);
      if (patch) history.push(patch);
      renderLayers();
      renderFrames();
      repaint();
      touched();
    }
    const adjustValues = () => ({
      brightness: Number(pick('[data-adjust="brightness"]').value),
      contrast: Number(pick('[data-adjust="contrast"]').value),
      saturation: Number(pick('[data-adjust="saturation"]').value),
      hue: Number(pick('[data-adjust="hue"]').value)
    });
    const noAdjust = (values) => !values.brightness && !values.contrast && !values.saturation && !values.hue;
    let adjustBase = null;
    function previewAdjust() {
      const layer = activeLayer(doc);
      if (!layer) return;
      const cel = ensureCel(doc, layer, doc.activeFrame);
      if (!adjustBase || adjustBase.layerId !== layer.id || adjustBase.frame !== doc.activeFrame) {
        adjustBase = { layerId: layer.id, frame: doc.activeFrame, surface: cloneSurface(cel) };
      }
      const values = adjustValues();
      const next = noAdjust(values) ? adjustBase.surface : adjust(adjustBase.surface, values, selectionMask());
      cel.data.set(next.data);
      repaint();
    }
    function resetAdjustSliders() {
      root.querySelectorAll("[data-adjust]").forEach((input) => {
        input.value = "0";
      });
    }
    const actions = {
      "new": () => {
        if (!confirm(T2("confirmNew", "\uC9C0\uAE08 \uADF8\uB9BC\uC744 \uBC84\uB9AC\uACE0 \uC0C8\uB85C \uC2DC\uC791\uD560\uAE4C?"))) return;
        doc = createDoc(1024, 1024, T2("untitled", "\uC0C8 \uADF8\uB9BC"));
        history.clear();
        reflowDoc();
      },
      "new-pixel": () => {
        if (!confirm(T2("confirmNew", "\uC9C0\uAE08 \uADF8\uB9BC\uC744 \uBC84\uB9AC\uACE0 \uC0C8\uB85C \uC2DC\uC791\uD560\uAE4C?"))) return;
        doc = createPixelDoc(32, 16, T2("untitledSprite", "\uC0C8 \uB3C4\uD2B8"));
        history.clear();
        reflowDoc();
      },
      "undo": () => {
        if (history.undo()) {
          renderLayers();
          renderFrames();
          repaint();
          touched();
        }
      },
      "redo": () => {
        if (history.redo()) {
          renderLayers();
          renderFrames();
          repaint();
          touched();
        }
      },
      "fit": () => {
        view.fit();
        syncZoom();
        view.invalidate();
      },
      /* 전체화면. 그림판 한 겹만 던진다 (arcade 가 무대만 던지는 손). 도구 화면째 던지면 그 안 여백이
         같이 올라왔다 (2026-09-25 사용자). 나올 때 화면 맞춤은 ResizeObserver 가 한다. */
      "fullscreen": () => {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void root.requestFullscreen?.();
      },
      "add-layer": () => {
        addLayer(doc);
        renderLayers();
        repaint();
        touched();
      },
      "del-layer": () => {
        if (doc.activeLayer && removeLayer(doc, doc.activeLayer)) {
          renderLayers();
          repaint();
        } else say(T2("lastLayer", "\uB9C8\uC9C0\uB9C9 \uD55C \uC7A5\uC740 \uBABB \uC9C0\uC6B4\uB2E4"));
      },
      "merge-layer": () => {
        if (doc.activeLayer && mergeDown(doc, doc.activeLayer, (d, f, only) => composite(d, f, only))) {
          renderLayers();
          renderFrames();
          repaint();
        } else say(T2("noLayerBelow", "\uC544\uB798\uC5D0 \uBD99\uC77C \uB808\uC774\uC5B4\uAC00 \uC5C6\uB2E4"));
      },
      "add-frame": () => {
        insertFrame(doc, doc.activeFrame + 1, true);
        setFrameCount(doc, doc.frames);
        renderFrames();
        renderLayers();
        repaint();
        touched();
      },
      "del-frame": () => {
        if (removeFrame(doc, doc.activeFrame)) {
          renderFrames();
          renderLayers();
          repaint();
        } else say(T2("lastFrame", "\uB9C8\uC9C0\uB9C9 \uD55C \uC7A5\uC740 \uBABB \uC9C0\uC6B4\uB2E4"));
      },
      "play": () => {
        if (stopPlaying) {
          stopPlaying();
          stopPlaying = null;
          pick('[data-act="play"]').classList.remove("is-playing");
          return;
        }
        if (doc.frames < 2) {
          say(T2("needFrames", "\uD504\uB808\uC784\uC774 \uB450 \uC7A5 \uC774\uC0C1\uC774\uC5B4\uC57C \uB17C\uB2E4"));
          return;
        }
        pick('[data-act="play"]').classList.add("is-playing");
        stopPlaying = intervalWhileVisible(() => {
          doc.activeFrame = (doc.activeFrame + 1) % doc.frames;
          renderFrames();
          repaint();
        }, 1e3 / doc.fps);
      },
      "clear-selection": () => {
        const layer = canDraw();
        if (!layer) return;
        const cel = ensureCel(doc, layer, doc.activeFrame);
        const before = cloneSurface(cel);
        clearInside(cel, selection);
        const patch = pixelPatch(cel, before, T2("clearSelection", "\uACE0\uB978 \uC790\uB9AC \uC9C0\uC6B0\uAE30"));
        if (patch) history.push(patch);
        renderLayers();
        renderFrames();
        repaint();
      },
      "feather-selection": () => {
        if (isEmpty(selection)) return;
        feather(selection, 3);
        selectionChanged();
        say(T2("feathered", "\uAC00\uC7A5\uC790\uB9AC\uB97C \uBD80\uB4DC\uB7FD\uAC8C \uD588\uB2E4"));
      },
      "deselect": () => {
        selectNone(selection);
        selectionChanged();
      },
      "mask-from-selection": () => {
        const layer = activeLayer(doc);
        if (!layer) return;
        if (isEmpty(selection)) {
          say(T2("needSelectionMask", "\uBA3C\uC800 \uBCF4\uC77C \uC790\uB9AC\uB97C \uACE8\uB77C\uB77C"));
          return;
        }
        const next = new Uint8ClampedArray(doc.w * doc.h);
        next.set(selection.mask);
        history.run(fieldChange(layer, "mask", next, T2("maskFromSelection", "\uAC00\uB9BC\uB9C9")));
        selectNone(selection);
        selectionChanged();
        renderLayers();
        repaint();
        touched();
      },
      "mask-invert": () => {
        const layer = activeLayer(doc);
        if (!layer || !layer.mask) return;
        const next = new Uint8ClampedArray(layer.mask.length);
        for (let p = 0; p < next.length; p += 1) next[p] = 255 - layer.mask[p];
        history.run(fieldChange(layer, "mask", next, T2("maskInvert", "\uB4A4\uC9D1\uAE30")));
        renderLayers();
        repaint();
        touched();
      },
      "mask-clear": () => {
        const layer = activeLayer(doc);
        if (!layer || !layer.mask) return;
        history.run(fieldChange(layer, "mask", null, T2("maskClear", "\uC5C6\uC560\uAE30")));
        renderLayers();
        repaint();
        touched();
      },
      "mask-apply": () => {
        const layer = canDraw();
        if (!layer || !layer.mask) return;
        const mask = layer.mask;
        paintOp(T2("maskApply", "\uAD73\uD788\uAE30"), (surface) => {
          const out = cloneSurface(surface);
          for (let p = 0; p < mask.length; p += 1) out.data[p * 4 + 3] = surface.data[p * 4 + 3] * (mask[p] / 255);
          return out;
        });
        layer.mask = null;
        renderLayers();
        repaint();
        touched();
      },
      "add-text": () => {
        const text = prompt(T2("textPrompt", "\uB123\uC744 \uAE00 (\uC904\uBC14\uAFC8 \uAC00\uB2A5)"), "");
        if (!text || !text.trim()) return;
        const size = Math.max(8, Math.round(doc.h / 10));
        const color = pick("[data-color]").value;
        const layer = addLayer(doc, text.trim().slice(0, 18));
        layer.cels[doc.activeFrame] = textSurface(text, size, color, doc.w, doc.h);
        renderLayers();
        renderFrames();
        repaint();
        touched();
        say(T2("textAdded", "\uAE00\uC790\uB97C \uC0C8 \uB808\uC774\uC5B4\uB85C \uC5B9\uC5C8\uB2E4"));
      },
      "add-image": () => {
        pick("[data-place]").click();
      },
      "rotate-free": () => {
        const answer = prompt(T2("rotateFreePrompt", "\uBA87 \uB3C4 \uB3CC\uB9B4\uAE4C? (-180 ~ 180)"), "15");
        const degrees = Number(answer);
        if (!answer || !isFinite(degrees) || !degrees) return;
        const smooth = doc.grid <= 0;
        const rad = degrees * Math.PI / 180;
        const nextW = Math.ceil(Math.abs(doc.w * Math.cos(rad)) + Math.abs(doc.h * Math.sin(rad)));
        const nextH = Math.ceil(Math.abs(doc.w * Math.sin(rad)) + Math.abs(doc.h * Math.cos(rad)));
        transformDoc(T2("rotateFreeLabel", "\uAE30\uC6B8\uC5EC \uB3CC\uB9AC\uAE30"), (surface) => rotateFree(surface, degrees, smooth), () => [nextW, nextH]);
      },
      "brush-save": () => {
        const name = prompt(T2("brushSavePrompt", "\uC774 \uBD93 \uC124\uC815\uC744 \uBB34\uC2A8 \uC774\uB984\uC73C\uB85C \uB458\uAE4C?"), T2("brushDefaultName", "\uB0B4 \uBD93"));
        if (!name || !name.trim()) return;
        const presets = loadPresets().filter((preset) => preset.name !== name.trim()).slice(0, 11);
        presets.unshift({ name: name.trim(), brush: { ...brush } });
        savePresets(presets);
        renderPresets();
        say(T2("brushSaved", "\uBD93\uC744 \uB2F4\uC544 \uB480\uB2E4"));
      },
      "rembg": () => {
        const layer = canDraw();
        if (!layer) return;
        const cel = ensureCel(doc, layer, doc.activeFrame);
        const before = cloneSurface(cel);
        const button = pick('[data-act="rembg"]');
        if (button.disabled) return;
        button.disabled = true;
        say(T2("rembgStart", "\uBC30\uACBD\uC744 \uC9C0\uC6B0\uB294 \uC911. \uCC98\uC74C \uD55C \uBC88\uC740 \uBAA8\uB378\uC744 \uBC1B\uB290\uB77C \uC624\uB798 \uAC78\uB9B0\uB2E4"));
        void encode(surfaceToCanvas(before), "png").then((blob) => {
          const run = removeBackground(blob, "isnet_fp16", (progress) => {
            if (progress.ratio >= 0) {
              say(t("meok.rembgProgress", { percent: String(Math.round(progress.ratio * 100)) }, "\uBC30\uACBD \uC9C0\uC6B0\uB294 \uC911 {percent}%"));
            }
          });
          void run.promise.then((result) => createImageBitmap(result)).then((bitmap) => {
            const cut = imageToSurface(bitmap, doc.w, doc.h);
            cel.data.set(cut.data);
            const patch = pixelPatch(cel, before, T2("rembg", "\uBC30\uACBD \uC9C0\uC6B0\uAE30"));
            if (patch) history.push(patch);
            renderLayers();
            renderFrames();
            repaint();
            touched();
            say(T2("rembgDone", "\uBC30\uACBD\uC744 \uC9C0\uC6E0\uB2E4"));
          }).catch(() => {
            say(T2("rembgFailed", "\uBC30\uACBD\uC744 \uBABB \uC9C0\uC6E0\uB2E4. \uC7A0\uC2DC \uB4A4 \uB2E4\uC2DC"));
          }).then(() => {
            button.disabled = false;
          });
        }).catch(() => {
          button.disabled = false;
          say(T2("rembgFailed", "\uBC30\uACBD\uC744 \uBABB \uC9C0\uC6E0\uB2E4. \uC7A0\uC2DC \uB4A4 \uB2E4\uC2DC"));
        });
      },
      "crop-selection": () => {
        const bounds = selection.bounds;
        if (!bounds) {
          say(T2("needSelection", "\uBA3C\uC800 \uC790\uB97C \uC790\uB9AC\uB97C \uACE8\uB77C\uB77C"));
          return;
        }
        transformDoc(T2("cropToSelection", "\uACE0\uB978 \uC790\uB9AC\uB85C \uC790\uB974\uAE30"), (surface) => crop(surface, bounds), () => [bounds.w, bounds.h]);
      },
      "trim": () => {
        const bounds = contentBounds(flat);
        if (!bounds) {
          say(T2("nothingToTrim", "\uC790\uB97C \uC5EC\uBC31\uC774 \uC5C6\uB2E4. \uD310\uC774 \uBE44\uC5C8\uB2E4"));
          return;
        }
        if (bounds.w === doc.w && bounds.h === doc.h) {
          say(T2("noMargin", "\uC5EC\uBC31\uC774 \uC5C6\uB2E4"));
          return;
        }
        transformDoc(T2("trim", "\uC5EC\uBC31 \uC790\uB974\uAE30"), (surface) => crop(surface, bounds), () => [bounds.w, bounds.h]);
      },
      "resize": () => {
        const answer = prompt(T2("resizePrompt", "\uC0C8 \uAC00\uB85C \uD06C\uAE30(px). \uC138\uB85C\uB294 \uBE44\uC728\uB300\uB85C \uB530\uB77C\uAC04\uB2E4"), String(doc.w));
        const nextW = Math.round(Number(answer));
        if (!answer || !isFinite(nextW) || nextW < 1 || nextW > 8e3) return;
        const nextH = Math.max(1, Math.round(doc.h * (nextW / doc.w)));
        const smooth = doc.grid <= 0;
        transformDoc(T2("resizeDoc", "\uD06C\uAE30..."), (surface) => resize(surface, nextW, nextH, smooth), () => [nextW, nextH]);
      },
      "rot-left": () => transformDoc(T2("rotLeft", "\uC67C\uCABD\uC73C\uB85C 90\uB3C4"), (surface) => rotateQuarter(surface, 3), (w, h) => [h, w]),
      "rot-right": () => transformDoc(T2("rotRight", "\uC624\uB978\uCABD\uC73C\uB85C 90\uB3C4"), (surface) => rotateQuarter(surface, 1), (w, h) => [h, w]),
      "flip-x": () => transformDoc(T2("flipX", "\uC88C\uC6B0 \uB4A4\uC9D1\uAE30"), (surface) => flip(surface, "x"), (w, h) => [w, h]),
      "flip-y": () => transformDoc(T2("flipY", "\uC0C1\uD558 \uB4A4\uC9D1\uAE30"), (surface) => flip(surface, "y"), (w, h) => [w, h]),
      "adjust-apply": () => {
        const values = adjustValues();
        if (noAdjust(values)) {
          say(T2("nothingToAdjust", "\uC6C0\uC9C1\uC778 \uC190\uC7A1\uC774\uAC00 \uC5C6\uB2E4"));
          return;
        }
        const base = adjustBase;
        const layer = activeLayer(doc);
        if (base && layer) {
          const cel = ensureCel(doc, layer, doc.activeFrame);
          cel.data.set(base.surface.data);
        }
        adjustBase = null;
        paintOp(T2("adjustLabel", "\uC0C9 \uBCF4\uC815"), (surface) => adjust(surface, values, selectionMask()));
        resetAdjustSliders();
      },
      "adjust-reset": () => {
        const layer = activeLayer(doc);
        if (adjustBase && layer) {
          const cel = ensureCel(doc, layer, doc.activeFrame);
          cel.data.set(adjustBase.surface.data);
        }
        adjustBase = null;
        resetAdjustSliders();
        renderLayers();
        repaint();
      },
      "pick-palette": () => {
        doc.palette = extractPalette(flat, 16);
        renderPalette();
        say(t("meok.paletteTaken", { n: String(doc.palette.length) }, "\uADF8\uB9BC\uC5D0\uC11C \uC0C9 {n}\uAC1C\uB97C \uBF51\uC558\uB2E4"));
      },
      "save-png": () => {
        void encode(surfaceToCanvas(composite(doc, doc.activeFrame)), "png").then((blob) => download(blob, safeName(doc.name) + ".png"));
      },
      "to-shelf": () => {
        if (!canUpload()) {
          const key = window.prompt(T2("shelfKeyAsk", "\uC120\uBC18 \uC5F4\uC1E0 (\uC774 \uBE0C\uB77C\uC6B0\uC800\uC5D0\uB9CC \uB0A8\uB294\uB2E4)"), "") ?? "";
          if (!key.trim()) return;
          setFoundryToken(key.trim());
        }
        void encode(surfaceToCanvas(composite(doc, doc.activeFrame)), "png").then((blob) => {
          say(T2("shelfSending", "\uC120\uBC18\uC5D0 \uC62C\uB9AC\uB294 \uC911..."));
          void blob.arrayBuffer().then((buffer) => uploadToFoundry({
            tool: "meok",
            title: doc.name || T2("untitled", "\uC0C8 \uADF8\uB9BC"),
            mime: "image/png",
            bytes: new Uint8Array(buffer)
          })).then((item2) => say(T2("shelfDone", "\uC120\uBC18\uC5D0 \uC62C\uB838\uB2E4") + ". " + item2.title)).catch((error) => say(String(error instanceof Error ? error.message : error)));
        });
      },
      "save-sheet": () => {
        const scale = doc.grid > 0 ? 1 : 1;
        void encode(surfaceToCanvas(spriteSheet(doc, void 0, scale)), "png").then((blob) => download(blob, safeName(doc.name) + "-" + doc.frames + "f.png"));
      },
      /**
       * 프레임을 움직이는 GIF 한 장으로. 굽는 재료는 `compositeAll` 이 내놓는 그림 그대로,
       * 즉 화면과 저장물이 어긋날 자리 없음. 속도는 타임라인의 초당 값.
       *
       * 인코더는 `window.KarmoGif` 로 늦게 옴. 못 받았으면 그 사실을 말한다. 몰래 기다리면
       * 누른 뒤 몇 초 있다 반응하는 버튼이 됨.
       */
      "save-gif": () => {
        const gif = getKarmoGif();
        if (!gif) {
          say(T2("gifNoEncoder", "GIF \uB9CC\uB4DC\uB294 \uAC83\uC744 \uC544\uC9C1 \uBABB \uBC1B\uC558\uB2E4. \uC7A0\uC2DC \uB4A4 \uB2E4\uC2DC"));
          return;
        }
        if (doc.frames < 2) {
          say(T2("gifNeedsFrames", "\uD504\uB808\uC784\uC774 \uB450 \uC7A5\uC740 \uC788\uC5B4\uC57C \uC6C0\uC9C1\uC778\uB2E4"));
          return;
        }
        const button = root.querySelector('[data-act="save-gif"]');
        if (button) button.disabled = true;
        const delayMs = Math.max(20, Math.round(1e3 / Math.max(1, doc.fps)));
        const LONG_EDGE = 512;
        const long = Math.max(doc.w, doc.h);
        const scale = long > LONG_EDGE ? LONG_EDGE / long : 1;
        const outW = Math.max(1, Math.round(doc.w * scale));
        const outH = Math.max(1, Math.round(doc.h * scale));
        say(scale < 1 ? T2("gifShrunk", "\uAD7D\uB294 \uC911") + " " + outW + "x" + outH : T2("gifBaking", "\uAD7D\uB294 \uC911"));
        setTimeout(() => {
          const frames = compositeAll(doc).map((surface) => ({
            data: (scale < 1 ? resize(surface, outW, outH, doc.grid === 0) : surface).data,
            delayMs
          }));
          void gif.encodeAsync({
            width: outW,
            height: outH,
            frames,
            onProgress: (ratio) => say(T2("gifBaking", "\uAD7D\uB294 \uC911") + " " + Math.round(ratio * 100) + "%")
          }).then((blob) => {
            download(blob, safeName(doc.name) + ".gif");
            say(T2("gifDone", "GIF \uB098\uC654\uB2E4") + " " + Math.round(blob.size / 1024) + "KB");
          }).catch(() => {
            say(T2("gifFailed", "GIF \uB97C \uBABB \uAD6C\uC6E0\uB2E4"));
          }).finally(() => {
            if (button) button.disabled = false;
          });
        }, 0);
      },
      /**
       * 움직이는 PNG. GIF 와 재료도 상한도 같고 형식만 다름.
       * GIF 는 색 256개에 투명이 켜짐과 꺼짐 둘뿐이라 반투명 가장자리가 계단.
       * APNG 는 그 가장자리를 그대로 들고 감. 대신 파일이 큼.
       */
      "save-apng": () => {
        if (doc.frames < 2) {
          say(T2("gifNeedsFrames", "\uD504\uB808\uC784\uC774 \uB450 \uC7A5\uC740 \uC788\uC5B4\uC57C \uC6C0\uC9C1\uC778\uB2E4"));
          return;
        }
        const button = root.querySelector('[data-act="save-apng"]');
        if (button) button.disabled = true;
        const delayMs = Math.max(20, Math.round(1e3 / Math.max(1, doc.fps)));
        const long = Math.max(doc.w, doc.h);
        const scale = long > 512 ? 512 / long : 1;
        const outW = Math.max(1, Math.round(doc.w * scale));
        const outH = Math.max(1, Math.round(doc.h * scale));
        say(T2("gifBaking", "\uAD7D\uB294 \uC911") + (scale < 1 ? " " + outW + "x" + outH : ""));
        setTimeout(() => {
          const frames = compositeAll(doc).map((surface) => ({
            data: (scale < 1 ? resize(surface, outW, outH, doc.grid === 0) : surface).data,
            delayMs
          }));
          void encodeApng({
            width: outW,
            height: outH,
            frames,
            onProgress: (ratio) => say(T2("gifBaking", "\uAD7D\uB294 \uC911") + " " + Math.round(ratio * 100) + "%")
          }).then((blob) => {
            download(blob, safeName(doc.name) + ".png");
            say(T2("apngDone", "APNG \uB098\uC654\uB2E4") + " " + Math.round(blob.size / 1024) + "KB");
          }).catch(() => {
            say(T2("apngFailed", "APNG \uB97C \uBABB \uAD6C\uC6E0\uB2E4"));
          }).finally(() => {
            if (button) button.disabled = false;
          });
        }, 0);
      },
      /**
       * 고른 규격대로 한 벌 뽑는다. 장이 하나면 멈춘 PNG, 둘 이상이면 규격이 정한 움직이는 형식.
       * 크기마다 파일 하나씩, 사이는 조금 띄움 (한꺼번에 내리면 브라우저가 뒤엣것을 막는다).
       * 뽑은 뒤에는 **실제 용량**을 한도와 나란히 적는다. 어림이 아니라 올라갈 그 파일의 크기.
       */
      "emote-save": () => {
        const button = root.querySelector('[data-act="emote-save"]');
        if (button) button.disabled = true;
        const preset = emotePreset;
        const animated = doc.frames > 1;
        const format = animated ? preset.animated : "png";
        const delayMs = Math.max(20, Math.round(1e3 / Math.max(1, doc.fps)));
        const base = safeName(doc.name);
        const report = [];
        say(T2("emoteBaking", "\uBF51\uB294 \uC911"));
        const baked = animated ? compositeAll(doc) : [composite(doc, doc.activeFrame)];
        const bakeOne = async (size) => {
          const fit = fitBox(doc.w, doc.h, size);
          const smooth = doc.grid === 0;
          if (!animated) {
            const one = resize(baked[0], fit.w, fit.h, smooth);
            const blob2 = await encode(surfaceToCanvas(one), "png");
            report.push(size + ": " + Math.round(blob2.size / 1024) + "KB");
            download(blob2, emoteName(base, size, "png", preset.sizes.length));
            return;
          }
          const frames = baked.map((surface) => ({
            data: resize(surface, fit.w, fit.h, smooth).data,
            delayMs
          }));
          let blob;
          if (format === "apng") {
            blob = await encodeApng({ width: fit.w, height: fit.h, frames });
          } else {
            const gif = getKarmoGif();
            if (!gif) throw new Error("no gif encoder");
            blob = await gif.encodeAsync({ width: fit.w, height: fit.h, frames });
          }
          const over = overBudgetHint(blob.size, doc.frames, preset, true);
          report.push(size + ": " + Math.round(blob.size / 1024) + "KB" + (limitRatio(blob.size, preset, true) > 1 ? " " + T2("emoteOver", "\uD55C\uB3C4 \uB118\uC74C") : ""));
          if (over) say(over);
          download(blob, emoteName(base, size, format, preset.sizes.length));
        };
        void (async () => {
          try {
            for (const size of preset.sizes) {
              say(T2("emoteBaking", "\uBF51\uB294 \uC911") + " " + size);
              await bakeOne(size);
              await new Promise((resolve) => {
                setTimeout(resolve, 350);
              });
            }
            const limit = Math.round((animated ? preset.limitAnimated : preset.limitStill) / 1024);
            say(report.join(", ") + " (" + T2("emoteLimit", "\uD55C\uB3C4") + " " + limit + "KB)");
          } catch {
            say(T2("emoteFailed", "\uC774\uBAA8\uD2B8\uB97C \uBABB \uBF51\uC558\uB2E4"));
          } finally {
            if (button) button.disabled = false;
          }
        })();
      },
      "save-meok": () => {
        const stored = packDoc(doc);
        download(new Blob([JSON.stringify(stored)], { type: "application/json" }), safeName(doc.name) + ".meok");
        say(T2("savedFile", "\uD30C\uC77C\uB85C \uB0B4\uBCF4\uB0C8\uB2E4"));
      },
      "save-project": () => {
        if (doc.grid > 0) {
          const project = ditherdeckFromDoc(doc, (d, f) => composite(d, f));
          download(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }), safeName(doc.name) + ".ditherdeck.json");
          say(T2("savedProject", "\uD504\uB85C\uC81D\uD2B8\uB97C \uC800\uC7A5\uD588\uB2E4"));
          return;
        }
        say(T2("projectPixelOnly", "\uC9C0\uAE08\uC740 \uD53D\uC140 \uADF8\uB9BC\uB9CC \uD504\uB85C\uC81D\uD2B8\uB85C \uC800\uC7A5\uB41C\uB2E4. \uADF8\uB9BC\uC740 PNG \uB85C"));
      }
    };
    const FILTERS = [
      ["grayscale", "\uD751\uBC31", "1"],
      ["sepia", "\uC138\uD53C\uC544", "1"],
      ["invert", "\uBC18\uC804", "1"],
      ["blur", "\uD750\uB9AC\uAC8C", "1"],
      ["sharpen", "\uC120\uBA85\uD558\uAC8C", "1"],
      ["edge", "\uC724\uACFD", "1"],
      ["emboss", "\uB3CB\uC744\uC0C8\uAE40", "1"],
      ["posterize", "\uD3EC\uC2A4\uD130", "0.5"]
    ];
    const filterBox = pick("[data-filters]");
    FILTERS.forEach((entry) => {
      const button = document.createElement("button");
      button.textContent = T2("filter." + entry[0], entry[1]);
      button.onclick = () => paintOp(
        T2("filter." + entry[0], entry[1]),
        (surface) => filter(surface, entry[0], Number(entry[2]), selectionMask())
      );
      filterBox.append(button);
    });
    root.querySelectorAll("[data-adjust]").forEach((input) => {
      input.oninput = previewAdjust;
    });
    root.querySelectorAll("[data-act]").forEach((button) => {
      button.onclick = () => actions[button.dataset.act || ""]?.();
    });
    const menus = [...root.querySelectorAll(".meok-menu")];
    let openMenu = null;
    const partsOf = (m) => ({
      title: m.querySelector(".meok-menu-title"),
      list: m.querySelector(".meok-menu-list")
    });
    const itemsOf = (m) => [...m.querySelectorAll(".meok-menu-item:not(:disabled)")];
    const closeMenus = () => {
      for (const m of menus) {
        const p = partsOf(m);
        p.list.hidden = true;
        p.title.setAttribute("aria-expanded", "false");
      }
      openMenu = null;
    };
    const openOne = (m, focusFirst = false) => {
      closeMenus();
      const p = partsOf(m);
      p.list.hidden = false;
      p.title.setAttribute("aria-expanded", "true");
      openMenu = m;
      if (focusFirst) itemsOf(m)[0]?.focus();
    };
    for (const m of menus) {
      const p = partsOf(m);
      p.title.onclick = () => {
        if (openMenu === m) closeMenus();
        else openOne(m);
      };
      p.title.onpointerenter = () => {
        if (openMenu && openMenu !== m) openOne(m);
      };
      p.title.onkeydown = (event) => {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          openOne(m, true);
        }
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          const next = menus[(menus.indexOf(m) + (event.key === "ArrowRight" ? 1 : menus.length - 1)) % menus.length];
          partsOf(next).title.focus();
          if (openMenu) openOne(next);
        }
      };
      p.list.onkeydown = (event) => {
        const items = itemsOf(m);
        const at = items.indexOf(document.activeElement);
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const step = event.key === "ArrowDown" ? 1 : items.length - 1;
          items[(at + step) % items.length]?.focus();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          closeMenus();
          p.title.focus();
        }
      };
    }
    root.querySelectorAll("[data-menu-act]").forEach((button) => {
      button.onclick = () => actions[button.dataset.menuAct || ""]?.();
    });
    pick("[data-menu-open]").onclick = () => pick("[data-open]").click();
    pick(".meok-menubar").addEventListener("click", (event) => {
      if (event.target.closest(".meok-menu-item")) closeMenus();
    });
    const dock = setupDock(root, () => {
    });
    const syncWindowMenu = () => {
      root.querySelectorAll("[data-panel-toggle]").forEach((b) => {
        b.setAttribute("role", "menuitemcheckbox");
        b.setAttribute("aria-checked", String(dock.isShown(b.dataset.panelToggle || "")));
      });
    };
    root.querySelectorAll("[data-panel-toggle]").forEach((b) => {
      b.onclick = () => {
        dock.toggle(b.dataset.panelToggle || "");
        syncWindowMenu();
      };
    });
    pick("[data-dock-reset]").onclick = () => {
      dock.reset();
      syncWindowMenu();
    };
    syncWindowMenu();
    const outsideMenu = (event) => {
      if (openMenu && !event.target.closest?.(".meok-menubar")) closeMenus();
    };
    document.addEventListener("pointerdown", outsideMenu);
    renderEmotePicks();
    const emotePanel = root.querySelector(".meok-emote");
    if (emotePanel) {
      emotePanel.ontoggle = () => {
        if (emotePanel.open) renderEmoteShots();
      };
    }
    pick("[data-open]").onchange = async (event) => {
      const input = event.target;
      const file = input.files && input.files[0];
      input.value = "";
      if (!file) return;
      try {
        if (/json$/i.test(file.name)) {
          const raw = JSON.parse(await file.text());
          if (isStoredDoc(raw)) {
            doc = unpackDoc(raw);
            history.clear();
            reflowDoc();
            say(T2("openedMeok", "\uADF8\uB9AC\uB358 \uADF8\uB9BC\uC744 \uC5F4\uC5C8\uB2E4"));
            return;
          }
          if (!isDitherdeckProject(raw)) {
            say(T2("badProject", "\uC77D\uC744 \uC218 \uC5C6\uB294 \uD30C\uC77C\uC774\uB2E4"));
            return;
          }
          doc = docFromDitherdeck(raw, 24);
          history.clear();
          reflowDoc();
          say(T2("openedProject", "\uC61B Ditherdeck \uADF8\uB9BC\uC744 \uC5F4\uC5C8\uB2E4"));
          return;
        }
        const bitmap = await createImageBitmap(file);
        doc = createDoc(bitmap.width, bitmap.height, file.name.replace(/\.[^.]+$/, ""));
        const layer = doc.layers[0];
        layer.cels[0] = imageToSurface(bitmap, bitmap.width, bitmap.height);
        layer.name = T2("layerPhoto", "\uC0AC\uC9C4");
        history.clear();
        reflowDoc();
        say(T2("openedImage", "\uADF8\uB9BC\uC744 \uC5F4\uC5C8\uB2E4"));
      } catch {
        say(T2("openFailed", "\uC5F4\uC9C0 \uBABB\uD588\uB2E4"));
      }
    };
    const placeImageFile = async (file) => {
      try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, doc.w / bitmap.width, doc.h / bitmap.height);
        const w = Math.max(1, Math.round(bitmap.width * scale));
        const h = Math.max(1, Math.round(bitmap.height * scale));
        const placed = createSurface(doc.w, doc.h);
        const piece = imageToSurface(bitmap, w, h);
        const ox = Math.floor((doc.w - w) / 2);
        const oy = Math.floor((doc.h - h) / 2);
        for (let y = 0; y < h; y += 1) {
          placed.data.set(piece.data.subarray(y * w * 4, (y + 1) * w * 4), ((oy + y) * doc.w + ox) * 4);
        }
        const layer = addLayer(doc, file.name.replace(/\.[^.]+$/, "").slice(0, 18));
        layer.cels[doc.activeFrame] = placed;
        renderLayers();
        renderFrames();
        repaint();
        touched();
        say(T2("imagePlaced", "\uADF8\uB9BC\uC744 \uC0C8 \uB808\uC774\uC5B4\uB85C \uC5B9\uC5C8\uB2E4"));
      } catch {
        say(T2("openFailed", "\uC5F4\uC9C0 \uBABB\uD588\uB2E4"));
      }
    };
    pick("[data-place]").onchange = async (event) => {
      const input = event.target;
      const file = input.files && input.files[0];
      input.value = "";
      if (!file) return;
      await placeImageFile(file);
    };
    Toolbox.onHandoff?.("meok", (file) => {
      if (file.type.startsWith("image/")) void placeImageFile(file);
    });
    const keydown = (event) => {
      const target = event.target;
      if (target && ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)) return;
      if (!root.isConnected) return;
      if (event.code === "Space") {
        spaceDown = true;
        canvas.style.cursor = "grab";
        return;
      }
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === "z") {
        event.preventDefault();
        actions[event.shiftKey ? "redo" : "undo"]();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === "a") {
        event.preventDefault();
        selectAll(selection);
        selectionChanged();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === "d") {
        event.preventDefault();
        selectNone(selection);
        selectionChanged();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === "i") {
        event.preventDefault();
        invert(selection);
        selectionChanged();
        return;
      }
      if (key === "delete" || key === "backspace") {
        event.preventDefault();
        actions["clear-selection"]();
        return;
      }
      const map = { b: "brush", e: "eraser", f: "fill", i: "pick", m: "marquee", l: "lasso", w: "wand" };
      if (map[key]) {
        tool = map[key];
        root.querySelectorAll("[data-tool]").forEach((button) => button.classList.toggle("active", button.dataset.tool === tool));
      }
      if (key === "[") {
        brush = { ...brush, size: Math.max(1, brush.size - 2) };
        brushOut();
      }
      if (key === "]") {
        brush = { ...brush, size: Math.min(200, brush.size + 2) };
        brushOut();
      }
    };
    const keyup = (event) => {
      if (event.code === "Space") {
        spaceDown = false;
        canvas.style.cursor = tool === "pan" ? "grab" : "crosshair";
      }
    };
    document.addEventListener("keydown", keydown);
    document.addEventListener("keyup", keyup);
    const fitViewport = () => {
      const rect = wrap.getBoundingClientRect();
      const z = uiZoom(wrap);
      const was = { w: view.viewW, h: view.viewH };
      view.resizeViewport(Math.max(120, rect.width / z), Math.max(120, rect.height / z), (window.devicePixelRatio || 1) * z);
      if (was.w > 1 && was.h > 1) view.pan((view.viewW - was.w) / 2, (view.viewH - was.h) / 2);
      view.paint();
    };
    const observer = new ResizeObserver(fitViewport);
    observer.observe(wrap);
    canvas.style.cursor = "crosshair";
    requestAnimationFrame(() => {
      fitViewport();
      reflowDoc();
      syncZoom();
      void loadLast().then((stored) => {
        if (!stored || !root.isConnected) return;
        try {
          doc = unpackDoc(stored);
          history.clear();
          reflowDoc();
          syncZoom();
          say(T2("restored", "\uC9C0\uB09C\uBC88\uC5D0 \uADF8\uB9AC\uB358 \uADF8\uB9BC\uC744 \uB418\uC0B4\uB838\uB2E4"));
        } catch {
          say(T2("restoreFailed", "\uC9C0\uB09C \uADF8\uB9BC\uC744 \uB418\uC0B4\uB9AC\uC9C0 \uBABB\uD588\uB2E4. \uC0C8 \uD310\uC73C\uB85C \uC2DC\uC791\uD55C\uB2E4"));
        }
      }).catch(() => void 0);
    });
    Toolbox.onDispose?.(() => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = 0;
        writeNow();
      }
      if (stopPlaying) stopPlaying();
      if (stopAnts) stopAnts();
      observer.disconnect();
      view.dispose();
      document.removeEventListener("keydown", keydown);
      document.removeEventListener("keyup", keyup);
      document.removeEventListener("pointerdown", outsideMenu);
      dock.dispose();
    });
  }
  (function register() {
    if (typeof Toolbox === "undefined") return;
    const icon = '<rect x="3" y="3" width="18" height="18" rx="2.5" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M7 15l3.2-4.2 2.4 3 2-2.4L18 15" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><circle cx="9" cy="8" r="1.4" fill="currentColor"/>';
    Toolbox.register({
      ...Toolbox.getLazyWidgetPublicMeta?.("meok") || {},
      id: "meok",
      category: "image",
      layout: "full",
      icon,
      tabs: [{
        id: "meok-main",
        label: t("meok.tab.meok", void 0, "\uBA39"),
        build(container) {
          void loadNamespace("meok").then(() => buildMeok(container));
        }
      }]
    });
  })();
})();
