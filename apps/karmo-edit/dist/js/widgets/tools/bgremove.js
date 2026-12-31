"use strict";
(() => {
  // ../karmolab/src/core/bgremove.ts
  var dist = (r1, g1, b1, r2, g2, b2) => Math.sqrt((r1 - r2) * (r1 - r2) + (g1 - g2) * (g1 - g2) + (b1 - b2) * (b1 - b2));
  function guessBackground(pixels, width, height) {
    const votes = /* @__PURE__ */ new Map();
    const look = (x, y) => {
      const at = (y * width + x) * 4;
      const key = (pixels[at] >> 3) + "," + (pixels[at + 1] >> 3) + "," + (pixels[at + 2] >> 3);
      const cur = votes.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      cur.n++;
      cur.r += pixels[at];
      cur.g += pixels[at + 1];
      cur.b += pixels[at + 2];
      votes.set(key, cur);
    };
    const step = Math.max(1, Math.floor(Math.min(width, height) / 200));
    for (let x = 0; x < width; x += step) {
      look(x, 0);
      look(x, height - 1);
    }
    for (let y = 0; y < height; y += step) {
      look(0, y);
      look(width - 1, y);
    }
    let best = { n: 0, r: 255, g: 255, b: 255 };
    for (const v of votes.values()) if (v.n > best.n) best = v;
    return [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)];
  }
  function maskOf(pixels, width, height, options = {}) {
    const tolerance = options.tolerance ?? 32;
    const [br, bg, bb] = options.pick === void 0 ? guessBackground(pixels, width, height) : (() => {
      const at = (Math.floor(options.pick.y) * width + Math.floor(options.pick.x)) * 4;
      return [pixels[at], pixels[at + 1], pixels[at + 2]];
    })();
    const alpha = new Uint8ClampedArray(width * height).fill(255);
    const seen = new Uint8Array(width * height);
    const stack = [];
    const push = (index) => {
      if (seen[index] === 1) return;
      const at = index * 4;
      const d = dist(pixels[at], pixels[at + 1], pixels[at + 2], br, bg, bb);
      if (d > tolerance) return;
      seen[index] = 1;
      alpha[index] = Math.round(Math.min(255, d / Math.max(1, tolerance) * 255));
      stack.push(index);
    };
    for (let x = 0; x < width; x++) {
      push(x);
      push((height - 1) * width + x);
    }
    for (let y = 0; y < height; y++) {
      push(y * width);
      push(y * width + width - 1);
    }
    while (stack.length > 0) {
      const index = stack.pop();
      const x = index % width;
      const y = Math.floor(index / width);
      if (x > 0) push(index - 1);
      if (x < width - 1) push(index + 1);
      if (y > 0) push(index - width);
      if (y < height - 1) push(index + width);
    }
    const feather = options.feather ?? 2;
    return feather > 0 ? blur(alpha, width, height, feather) : alpha;
  }
  function blur(alpha, width, height, radius) {
    let src = new Uint8ClampedArray(alpha);
    let dst = new Uint8ClampedArray(alpha.length);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let sum = 0;
          let n = 0;
          for (let dx = -radius; dx <= radius; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            sum += src[y * width + nx];
            n++;
          }
          dst[y * width + x] = Math.round(sum / n);
        }
      }
      const swap = src;
      src = dst;
      dst = swap;
      for (let x = 0; x < width; x++) {
        for (let y = 0; y < height; y++) {
          let sum = 0;
          let n = 0;
          for (let dy = -radius; dy <= radius; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= height) continue;
            sum += src[ny * width + x];
            n++;
          }
          dst[y * width + x] = Math.round(sum / n);
        }
      }
      const swap2 = src;
      src = dst;
      dst = swap2;
    }
    return src;
  }
  function apply(pixels, alpha, options = {}, background) {
    const out = new Uint8ClampedArray(pixels);
    const bg = background;
    for (let i = 0; i < alpha.length; i++) {
      const at = i * 4;
      out[at + 3] = alpha[i];
      if (options.despill === true && bg !== void 0 && alpha[i] > 0 && alpha[i] < 255) {
        const mix = 1 - alpha[i] / 255;
        out[at] = Math.round((pixels[at] - bg[0] * mix) / Math.max(0.15, 1 - mix));
        out[at + 1] = Math.round((pixels[at + 1] - bg[1] * mix) / Math.max(0.15, 1 - mix));
        out[at + 2] = Math.round((pixels[at + 2] - bg[2] * mix) / Math.max(0.15, 1 - mix));
      }
    }
    return out;
  }
  function removedRatio(alpha) {
    let gone = 0;
    for (const a of alpha) if (a < 128) gone++;
    return alpha.length === 0 ? 0 : gone / alpha.length;
  }

  // ../karmolab/src/widgets/tools/shared/text.ts
  function escapeHtml(v) {
    return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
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

  // ../karmolab/src/lib/ai-route.ts
  if (typeof document !== "undefined") void loadNamespace("airoute");
  function explainFailure(stage, detail = "") {
    const tail = detail === "" ? "" : ` (${detail})`;
    switch (stage) {
      case "support":
        return {
          stage,
          say: t("airoute.noLocal", { tail }),
          retryable: false,
          suggestRemote: true
        };
      case "download":
        return {
          stage,
          say: t("airoute.downloadCut", { tail }),
          retryable: true,
          suggestRemote: true
        };
      case "load":
        return {
          stage,
          /* 여기서 작게 해서 다시를 권하지 않는다. 적재 실패는 입력 크기와 무관하다. */
          say: `\uBAA8\uB378\uC744 GPU \uC5D0 \uC62C\uB9AC\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4${tail}. \uC9C0\uAE08 \uBE44\uC5B4 \uC788\uB294 \uADF8\uB798\uD53D \uBA54\uBAA8\uB9AC\uAC00 \uBAA8\uC790\uB77C\uAC70\uB098,` + t("airoute.t09"),
          retryable: true,
          suggestRemote: true
        };
      case "run":
        return {
          stage,
          say: t("airoute.stalled", { tail }),
          retryable: true,
          suggestRemote: false
        };
    }
  }
  function downloadNotice(sizeMb, mbps = 20) {
    const seconds = Math.max(1, Math.round(sizeMb * 8 / mbps));
    const time = seconds < 60 ? t("airoute.sec", { n: seconds }) : t("airoute.min", { n: Math.round(seconds / 60) });
    return t("airoute.downloadNote", { mb: sizeMb, time });
  }

  // ../karmolab/src/lib/ai-gate.ts
  if (typeof document !== "undefined") void loadNamespace("aigate");
  var AiGate = class {
    constructor(opts) {
      this.opts = opts;
      this.state = "idle";
      this.percent = 0;
      this.controller = null;
    }
    view() {
      return {
        state: this.state,
        percent: this.percent,
        say: this.say(),
        failure: this.failure,
        cancellable: this.state === "loading"
      };
    }
    say() {
      switch (this.state) {
        case "idle":
          return t("aigate.t01");
        case "asking":
          return downloadNotice(this.opts.sizeMb, this.opts.mbps);
        case "loading":
          return t("aigate.downloading", { pct: this.percent });
        case "ready":
          return t("aigate.t02");
        case "failed":
          return this.failure?.say ?? t("aigate.t03");
      }
    }
    emit() {
      this.opts.onChange?.(this.view());
    }
    /** AI 켜기를 눌렀다. 아직 안 받는다. 먼저 얼마나 받는지 보여 준다. */
    ask() {
      if (this.state === "ready" || this.state === "loading") return;
      this.state = "asking";
      this.failure = void 0;
      this.emit();
    }
    /** 받겠다를 눌렀다. 여기서부터 실제로 받는다. */
    async accept() {
      if (this.state === "ready") return true;
      if (this.state === "loading") return false;
      this.state = "loading";
      this.percent = 0;
      this.failure = void 0;
      this.controller = new AbortController();
      const signal = this.controller.signal;
      this.emit();
      try {
        await this.opts.fetch((pct) => {
          if (signal.aborted || this.state !== "loading") return;
          this.percent = Math.max(0, Math.min(100, Math.round(pct)));
          this.emit();
        }, signal);
      } catch (e) {
        if (signal.aborted) return false;
        this.state = "failed";
        this.failure = e instanceof Error && "info" in e ? e.info : explainFailure("download", short(e));
        this.controller = null;
        this.emit();
        return false;
      }
      if (signal.aborted) return false;
      this.state = "ready";
      this.percent = 100;
      this.controller = null;
      this.emit();
      return true;
    }
    /**
     * 취소. **받다 만 것은 버리고 처음 상태로 돌아간다.**
     * 반쯤 켜진 상태를 남기면 다음에 무엇이 될지 아무도 모른다. 그게 도구를 망가뜨린다.
     */
    cancel() {
      if (this.state !== "loading") return;
      this.controller?.abort();
      this.controller = null;
      this.state = "idle";
      this.percent = 0;
      this.failure = void 0;
      this.emit();
    }
    /** 실패한 뒤 다시. 다시 해도 같은 것이면 부르는 쪽이 버튼을 안 보여 준다. */
    retry() {
      if (this.state === "failed" && this.failure?.retryable === false) return Promise.resolve(false);
      this.state = "asking";
      this.emit();
      return this.accept();
    }
  };
  var short = (e) => String(e?.message ?? e).slice(0, 60);

  // ../karmolab/src/lib/ai-engine.ts
  var ENGINE_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.2.0/+esm";
  function webgpuAvailable(nav = globalThis.navigator) {
    return typeof nav?.gpu === "object";
  }
  var inflight = null;
  async function loadEngine(load = (url) => import(
    /* @vite-ignore */
    url
  ), nav = globalThis.navigator) {
    if (webgpuAvailable(nav) === false) throw failure("support");
    if (inflight !== null) return inflight;
    inflight = (async () => {
      let mod;
      try {
        mod = await load(ENGINE_URL);
      } catch (e) {
        throw failure("download", short2(e));
      }
      const pipeline = mod?.pipeline;
      if (typeof pipeline !== "function") {
        throw failure("load", "\uC5D4\uC9C4 \uBAA8\uC591\uC774 \uC608\uC0C1\uACFC \uB2E4\uB985\uB2C8\uB2E4");
      }
      return mod;
    })();
    try {
      return await inflight;
    } catch (e) {
      inflight = null;
      throw e;
    }
  }
  var AiEngineError = class extends Error {
    constructor(info) {
      super(info.say);
      this.name = "AiEngineError";
      this.info = info;
    }
  };
  var failure = (stage, detail = "") => new AiEngineError(explainFailure(stage, detail));
  var short2 = (e) => String(e?.message ?? e).slice(0, 60);

  // src/lib/ai-cutout.ts
  if (typeof document !== "undefined") void loadNamespace("aicutout");
  var CUTOUT_MODELS = {
    person: {
      kind: "person",
      repo: "Xenova/modnet",
      fp16Mb: 13,
      q8Mb: 7,
      license: "Apache-2.0",
      commercial: true
    },
    anything: {
      kind: "anything",
      repo: "briaai/RMBG-1.4",
      fp16Mb: 88,
      q8Mb: 44,
      license: "BRIA RMBG-1.4 (\uBE44\uC0C1\uC5C5)",
      commercial: false
    }
  };
  function sizeMbFor(model, webgpu) {
    return webgpu ? model.fp16Mb : model.q8Mb;
  }
  function dtypeFor(webgpu) {
    return webgpu ? "fp16" : "q8";
  }
  function toRgba(data, width, height, channels) {
    const count = width * height;
    if (data.length < count * channels) throw new Error(t("aicutout.err.short"));
    const out = new Uint8ClampedArray(count * 4);
    for (let i = 0; i < count; i++) {
      const s = i * channels;
      const d = i * 4;
      if (channels === 1) {
        out[d] = out[d + 1] = out[d + 2] = 255;
        out[d + 3] = data[s];
      } else if (channels === 3) {
        out[d] = data[s];
        out[d + 1] = data[s + 1];
        out[d + 2] = data[s + 2];
        out[d + 3] = 255;
      } else {
        out[d] = data[s];
        out[d + 1] = data[s + 1];
        out[d + 2] = data[s + 2];
        out[d + 3] = data[s + 3];
      }
    }
    return out;
  }
  function applyAlpha(rgba, alpha) {
    const count = rgba.length / 4;
    if (alpha.length !== count) throw new Error(t("aicutout.err.mismatch"));
    const out = new Uint8ClampedArray(rgba.length);
    out.set(rgba);
    for (let i = 0; i < count; i++) out[i * 4 + 3] = alpha[i];
    return out;
  }
  function alphaOf(rgba) {
    const out = new Uint8ClampedArray(rgba.length / 4);
    for (let i = 0; i < out.length; i++) out[i] = rgba[i * 4 + 3];
    return out;
  }
  function resampleAlpha(alpha, fromW, fromH, toW, toH) {
    if (fromW === toW && fromH === toH) return new Uint8ClampedArray(alpha);
    if (fromW <= 0 || fromH <= 0 || toW <= 0 || toH <= 0) throw new Error(t("aicutout.err.mismatch"));
    const out = new Uint8ClampedArray(toW * toH);
    for (let y = 0; y < toH; y++) {
      const sy = Math.min(fromH - 1, Math.floor(y * fromH / toH));
      for (let x = 0; x < toW; x++) {
        const sx = Math.min(fromW - 1, Math.floor(x * fromW / toW));
        out[y * toW + x] = alpha[sy * fromW + sx];
      }
    }
    return out;
  }
  function keptRatio(alpha) {
    if (alpha.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < alpha.length; i++) sum += alpha[i];
    return sum / (alpha.length * 255);
  }
  function trimBox(alpha, width, height, threshold = 8) {
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (alpha[y * width + x] <= threshold) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) return null;
    return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
  }
  async function cutout(engine, source, kind = "person", opts = {}) {
    const model = CUTOUT_MODELS[kind];
    const webgpu = opts.webgpu === true;
    const pipe = await engine.pipeline("background-removal", model.repo, {
      device: webgpu ? "webgpu" : "wasm",
      dtype: dtypeFor(webgpu),
      progress_callback: (p) => {
        if (typeof p?.progress === "number") opts.onProgress?.(Math.round(p.progress));
      }
    });
    const raw = await pipe(source);
    return normalize(raw);
  }
  function normalize(raw) {
    const first = Array.isArray(raw) ? raw[0] : raw;
    if (first === void 0 || typeof first.width !== "number" || typeof first.height !== "number" || first.data === void 0) {
      throw new Error(t("aicutout.err.shape"));
    }
    const channels = typeof first.channels === "number" ? first.channels : first.data.length / (first.width * first.height);
    return {
      width: first.width,
      height: first.height,
      rgba: toRgba(first.data, first.width, first.height, Math.round(channels))
    };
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

  // src/widgets/tools/bgremove.ts
  function setup({ root: container, $, say, publish }) {
    const canvas = $("#brCanvas");
    function offer() {
      publish({
        name: "no-background.png",
        savedMessage: t("bgremove.status.saved"),
        blob: () => new Promise((resolve, reject) => {
          canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error(t("bgremove.status.badImage"))), "image/png");
        })
      });
    }
    let source;
    let pick;
    let aiAlpha;
    function paint(rgba, width, height, alpha) {
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx === null) return;
      const box = $("#brTrim").checked ? trimBox(alpha, width, height) : null;
      canvas.width = box === null ? width : box.width;
      canvas.height = box === null ? height : box.height;
      const shown = ctx.createImageData(canvas.width, canvas.height);
      if (box === null) {
        shown.data.set(rgba);
      } else {
        for (let y = 0; y < box.height; y++) {
          const from = ((box.y + y) * width + box.x) * 4;
          shown.data.set(rgba.subarray(from, from + box.width * 4), y * box.width * 4);
        }
      }
      ctx.putImageData(shown, 0, 0);
    }
    function render() {
      if (source === void 0) return;
      offer();
      const tolerance = Number($("#brTol").value);
      const feather = Number($("#brFeather").value);
      $("#brTolVal").textContent = String(tolerance);
      $("#brFeatherVal").textContent = String(feather);
      if (aiAlpha !== void 0) {
        const out2 = applyAlpha(source.data, aiAlpha);
        paint(out2, source.width, source.height, aiAlpha);
        const kept = Math.round(keptRatio(aiAlpha) * 100);
        say(kept === 0 ? t("bgremove.ai.empty") : kept >= 99 ? t("bgremove.ai.full") : t("bgremove.ai.done", { n: kept }));
        return;
      }
      const options = { tolerance, feather, pick, despill: $("#brDespill").checked };
      const background = pick === void 0 ? guessBackground(source.data, source.width, source.height) : void 0;
      const alpha = maskOf(source.data, source.width, source.height, options);
      const out = apply(source.data, alpha, options, background);
      paint(out, source.width, source.height, alpha);
      const gone = Math.round(removedRatio(alpha) * 100);
      say(gone === 0 ? t("bgremove.status.nothing") : gone > 95 ? t("bgremove.status.tooMuch", { n: gone }) : t("bgremove.status.ok", { n: gone }));
    }
    const aiSay = (msg, tone = "") => {
      const el = container.querySelector("#brAiSay");
      if (el === null) return;
      el.textContent = msg;
      el.className = `tool-status${tone === "" ? "" : " " + tone}`;
    };
    const gates = /* @__PURE__ */ new Map();
    const pendingWork = /* @__PURE__ */ new Map();
    function showAiPanel() {
      const panel = container.querySelector("#brAiPanel");
      if (panel === null) return;
      panel.style.display = "";
      const webgpu = webgpuAvailable();
      const person = CUTOUT_MODELS.person;
      const anything = CUTOUT_MODELS.anything;
      $("#brAiPerson").textContent = t("bgremove.ai.person", {
        mb: sizeMbFor(person, webgpu)
      });
      $("#brAiAnything").textContent = t("bgremove.ai.anything", {
        mb: sizeMbFor(anything, webgpu)
      });
      aiSay(t("bgremove.ai.hint"));
      $("#brAiLicense").textContent = `${t("bgremove.ai.license", {
        person: `${person.repo}, ${person.license}`,
        anything: `${anything.repo}, ${anything.license}`
      })} ${t("bgremove.ai.noncommercial")}`;
    }
    async function runCutout(kind) {
      if (source === void 0) return;
      const webgpu = webgpuAvailable();
      const model = CUTOUT_MODELS[kind];
      const buttons = [$("#brAiPerson"), $("#brAiAnything")];
      buttons.forEach((b) => b.disabled = true);
      const plate = document.createElement("canvas");
      plate.width = source.width;
      plate.height = source.height;
      const plateCtx = plate.getContext("2d");
      if (plateCtx === null) {
        buttons.forEach((b) => b.disabled = false);
        return;
      }
      plateCtx.putImageData(source, 0, 0);
      const png = plate.toDataURL("image/png");
      let ran = false;
      const work = async (onProgress) => {
        ran = true;
        const engine = await loadEngine();
        const got = await cutout(engine, png, kind, { onProgress, webgpu });
        const raw = alphaOf(got.rgba);
        aiAlpha = resampleAlpha(raw, got.width, got.height, source.width, source.height);
        render();
      };
      pendingWork.set(kind, work);
      let gate = gates.get(kind);
      if (gate === void 0) {
        gate = new AiGate({
          sizeMb: sizeMbFor(model, webgpu),
          fetch: (onProgress) => pendingWork.get(kind)(onProgress),
          onChange: (v) => aiSay(v.say, v.state === "failed" ? "error" : "")
        });
        gates.set(kind, gate);
      }
      try {
        const ok = await gate.accept();
        if (ok && !ran) await work(() => {
        });
      } catch (err) {
        aiSay(err.message, "error");
      }
      buttons.forEach((b) => b.disabled = false);
    }
    $("#brAiPerson").onclick = () => void runCutout("person");
    $("#brAiAnything").onclick = () => void runCutout("anything");
    function load(files) {
      say(t("bgremove.status.reading"));
      const url = URL.createObjectURL(files[0]);
      const image = new Image();
      return new Promise((resolve) => {
        image.onload = () => {
          URL.revokeObjectURL(url);
          const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
          canvas.width = Math.round(image.width * scale);
          canvas.height = Math.round(image.height * scale);
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx === null) {
            resolve(false);
            return;
          }
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
          source = ctx.getImageData(0, 0, canvas.width, canvas.height);
          pick = void 0;
          aiAlpha = void 0;
          render();
          showAiPanel();
          resolve(true);
        };
        image.onerror = () => {
          say(t("bgremove.status.badImage"), "error");
          resolve(false);
        };
        image.src = url;
      });
    }
    container.querySelectorAll('input[type="range"], #brDespill, #brPickMode').forEach(
      (el) => el.addEventListener("input", () => {
        if (aiAlpha !== void 0) {
          aiAlpha = void 0;
          aiSay(t("bgremove.ai.backToColor"));
        }
        render();
      })
    );
    $("#brTrim").addEventListener("input", render);
    canvas.addEventListener("click", (event) => {
      if (!$("#brPickMode").checked || source === void 0) return;
      const box = canvas.getBoundingClientRect();
      pick = {
        x: Math.round((event.clientX - box.left) / box.width * canvas.width),
        y: Math.round((event.clientY - box.top) / box.height * canvas.height)
      };
      render();
    });
    return { load };
  }
  defineTool({
    id: "bgremove",
    namespace: "bgremove",
    tabLabel: () => t("bgremove.tab", void 0, "\uBC30\uACBD"),
    ids: { drop: "brDrop", file: "brFile", status: "brStatus", save: "brSave" },
    accept: "image/*",
    live: true,
    dropLabel: () => t("bgremove.label.file"),
    dropHint: () => t("bgremove.status.idle"),
    saveLabel: () => t("bgremove.btn.save"),
    body: () => `
    <div class="tool-grid-2">
      <div>
        <div class="tool-sublabel">${escapeHtml(t("bgremove.label.tolerance"))} <span id="brTolVal" class="range-value">32</span></div>
        <input type="range" id="brTol" name="tolerance" aria-label="${escapeHtml(t("bgremove.label.tolerance"))}" min="4" max="120" value="32">
      </div>
      <div>
        <div class="tool-sublabel">${escapeHtml(t("bgremove.label.feather"))} <span id="brFeatherVal" class="range-value">2</span></div>
        <input type="range" id="brFeather" name="feather" aria-label="${escapeHtml(t("bgremove.label.feather"))}" min="0" max="8" value="2">
      </div>
    </div>
    <div style="display:flex; gap:14px; margin:10px 0; flex-wrap:wrap;">
      <label class="tool-checkline">
        <input type="checkbox" id="brDespill" name="despill" checked> ${escapeHtml(t("bgremove.opt.despill"))}
      </label>
      <label class="tool-checkline">
        <input type="checkbox" id="brPickMode" name="pick"> ${escapeHtml(t("bgremove.opt.pick"))}
      </label>
      <label class="tool-checkline">
        <input type="checkbox" id="brTrim" name="trim"> ${escapeHtml(t("bgremove.opt.trim"))}
      </label>
    </div>
    <div id="brAiPanel" style="display:none; background:var(--k-glass); padding:16px 20px; margin:10px 0;">
      <div class="tool-sublabel">${escapeHtml(t("bgremove.ai.title"))}</div>
      <div style="display:flex; gap:8px; margin:8px 0; flex-wrap:wrap;">
        <button class="btn btn-ghost" id="brAiPerson">${escapeHtml(t("bgremove.ai.person"))}</button>
        <button class="btn btn-ghost" id="brAiAnything">${escapeHtml(t("bgremove.ai.anything"))}</button>
      </div>
      <div class="tool-status" id="brAiSay"></div>
      <p class="tool-hint" id="brAiLicense"></p>
    </div>
    <div style="background:repeating-conic-gradient(#2b2e34 0 25%,#1c1e22 0 50%) 0 0/16px 16px; border-radius:var(--radius-xl); padding:8px; overflow:auto;">
      <canvas id="brCanvas" style="max-width:100%; display:block; margin:0 auto;"></canvas>
    </div>
    <p class="tool-hint">${escapeHtml(t("bgremove.note.limits"))}</p>`,
    result: () => "",
    setup
  });
})();
