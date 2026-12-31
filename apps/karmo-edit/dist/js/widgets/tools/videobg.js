"use strict";
(() => {
  // ../karmolab/src/widgets/tools/shared/video.ts
  function seekTo(video, time, timeoutMs = 3e3) {
    return new Promise((resolve) => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      const target = Math.min(Math.max(0, time), Math.max(0, dur - 0.02));
      if (Math.abs(video.currentTime - target) < 0.01) return resolve();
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
  function pickRecordType() {
    const wanted = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
    for (const t2 of wanted) if (MediaRecorder.isTypeSupported(t2)) return t2;
    return "";
  }
  function metaOf(v) {
    return {
      duration: Number.isFinite(v.duration) ? v.duration : 0,
      width: v.videoWidth,
      height: v.videoHeight
    };
  }
  var pendingVideoLoads = /* @__PURE__ */ new WeakMap();
  var videoDisposalOwners = /* @__PURE__ */ new WeakSet();
  function releaseVideoSource(el) {
    const url = el.dataset.karmoObjectUrl;
    if (!url) return;
    el.pause();
    el.removeAttribute("src");
    el.load();
    URL.revokeObjectURL(url);
    delete el.dataset.karmoObjectUrl;
  }
  function attachVideo(el, file, timeoutMs = 8e3) {
    return new Promise((resolve, reject) => {
      pendingVideoLoads.get(el)?.();
      releaseVideoSource(el);
      const url = URL.createObjectURL(file);
      el.dataset.karmoObjectUrl = url;
      let done = false;
      let timer = 0;
      const validDuration = () => Number.isFinite(el.duration) && el.duration > 0;
      const finish = (ok, error) => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        if (el.onerror === onError) el.onerror = null;
        if (el.onloadedmetadata === onMetadata) el.onloadedmetadata = null;
        if (el.ontimeupdate === onDuration) el.ontimeupdate = null;
        if (pendingVideoLoads.get(el) === cancel) pendingVideoLoads.delete(el);
        if (ok) resolve(metaOf(el));
        else {
          if (el.dataset.karmoObjectUrl === url) releaseVideoSource(el);
          else URL.revokeObjectURL(url);
          reject(error ?? new Error("\uC774 \uC601\uC0C1\uC740 \uBABB \uC77D\uC2B5\uB2C8\uB2E4"));
        }
      };
      const onError = () => finish(false);
      const onDuration = () => {
        if (!validDuration()) return;
        el.currentTime = 0;
        finish(true);
      };
      const onMetadata = () => {
        if (validDuration()) return finish(true);
        el.ontimeupdate = onDuration;
        try {
          el.currentTime = 1e101;
        } catch {
          finish(false);
        }
      };
      const cancel = () => finish(false, new DOMException("\uC0C8 \uC601\uC0C1\uC73C\uB85C \uAD50\uCCB4\uB428", "AbortError"));
      pendingVideoLoads.set(el, cancel);
      if (typeof Toolbox !== "undefined" && Toolbox.onDispose && !videoDisposalOwners.has(el)) {
        videoDisposalOwners.add(el);
        Toolbox.onDispose(() => {
          videoDisposalOwners.delete(el);
          pendingVideoLoads.get(el)?.();
          releaseVideoSource(el);
        });
      }
      timer = window.setTimeout(() => finish(validDuration()), timeoutMs);
      el.onerror = onError;
      el.onloadedmetadata = onMetadata;
      el.src = url;
    });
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
  function planFrames(secondsLeft, wantSeconds, fps, max = 150) {
    const left = Math.max(0, secondsLeft);
    const want = Math.max(0, Math.min(wantSeconds, left));
    const rate = Math.max(1, fps);
    const count = Math.max(1, Math.min(max, Math.round(want * rate)));
    return { count, seconds: count / rate };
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

  // src/widgets/tools/videobg.ts
  var MAX_FRAMES = 150;
  var MAX_W = 480;
  function setup({ root: container, $, say }) {
    const video = $("#vbVideo");
    const canvas = $("#vbCanvas");
    let duration = 0;
    let outW = 0;
    let outH = 0;
    let frames = [];
    let cancelled = false;
    let working = false;
    let gate = null;
    let pendingJob = null;
    const num = (id) => Number($(id).value);
    const startSec = () => num("#vbStart") / 1e3 * Math.max(0, duration);
    const kind = () => "person";
    function plan() {
      const fps = num("#vbFps");
      const got = planFrames(duration - startSec(), num("#vbLen"), fps, MAX_FRAMES);
      return { count: got.count, fps, len: got.seconds };
    }
    function showCost() {
      $("#vbStartVal").textContent = `${startSec().toFixed(1)}s`;
      $("#vbLenVal").textContent = `${num("#vbLen")}s`;
      $("#vbFpsVal").textContent = String(num("#vbFps"));
      if (duration <= 0) return;
      const p = plan();
      const capped = p.count >= MAX_FRAMES;
      $("#vbCost").textContent = capped ? t("videobg.cost.capped", { n: p.count, sec: p.len.toFixed(1) }) : t("videobg.cost.plain", { n: p.count });
    }
    container.querySelectorAll('input[type="range"]').forEach((el) => el.addEventListener("input", showCost));
    function load(files) {
      say(t("videobg.status.reading"));
      return attachVideo(video, files[0]).then(() => {
        const meta = metaOf(video);
        duration = meta.duration;
        const k = Math.min(1, MAX_W / Math.max(1, meta.width));
        outW = Math.max(2, Math.round(meta.width * k));
        outH = Math.max(2, Math.round(meta.height * k));
        canvas.width = outW;
        canvas.height = outH;
        frames = [];
        showCost();
        say(t("videobg.status.ready", { sec: duration.toFixed(1) }), "ok");
        return true;
      }).catch((error) => {
        if (error.name === "AbortError") return false;
        say(t("videobg.status.badVideo"), "error");
        return false;
      });
    }
    async function plateAt(time) {
      await seekTo(video, time);
      const c = document.createElement("canvas");
      c.width = outW;
      c.height = outH;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (ctx === null) throw new Error(t("videobg.err.canvas"));
      ctx.drawImage(video, 0, 0, outW, outH);
      return c;
    }
    async function cutFrame(engine, time) {
      const plate = await plateAt(time);
      const got = await cutout(engine, plate.toDataURL("image/png"), kind(), { webgpu: webgpuAvailable() });
      const alpha = resampleAlpha(alphaOf(got.rgba), got.width, got.height, outW, outH);
      const ctx = plate.getContext("2d", { willReadFrequently: true });
      if (ctx === null) throw new Error(t("videobg.err.canvas"));
      const src = ctx.getImageData(0, 0, outW, outH);
      const out = applyAlpha(src.data, alpha);
      const shown = ctx.createImageData(outW, outH);
      shown.data.set(out);
      ctx.putImageData(shown, 0, 0);
      return await encode(plate, "png");
    }
    async function paint(blob, transparent) {
      const bmp = await createImageBitmap(blob);
      const ctx = canvas.getContext("2d");
      if (ctx === null) return;
      ctx.clearRect(0, 0, outW, outH);
      if (!transparent) {
        ctx.fillStyle = $("#vbColor").value;
        ctx.fillRect(0, 0, outW, outH);
      }
      ctx.drawImage(bmp, 0, 0);
      bmp.close();
    }
    async function withEngine(work) {
      let ran = false;
      const job = async (engine) => {
        ran = true;
        await work(engine);
      };
      pendingJob = job;
      gate ?? (gate = new AiGate({
        sizeMb: sizeMbFor(CUTOUT_MODELS[kind()], webgpuAvailable()),
        fetch: async (_onProgress) => {
          await pendingJob?.(await loadEngine());
        },
        onChange: (v) => {
          if (v.state !== "ready") say(v.say);
        }
      }));
      const ok = await gate.accept();
      if (ok && !ran) await job(await loadEngine());
      return ok;
    }
    $("#vbTry").onclick = () => {
      if (duration <= 0 || working) return;
      working = true;
      say(t("videobg.status.trying"));
      void withEngine(async (engine) => {
        const blob = await cutFrame(engine, startSec());
        await paint(blob, $("#vbKeep").checked);
        say(t("videobg.status.tried"));
      }).catch((err) => say(err.message, "error")).finally(() => {
        working = false;
      });
    };
    async function run() {
      if (duration <= 0 || working) return null;
      working = true;
      cancelled = false;
      frames = [];
      const p = plan();
      try {
        await withEngine(async (engine) => {
          for (let i = 0; i < p.count; i++) {
            if (cancelled) break;
            const at = startSec() + i / p.fps;
            const blob = await cutFrame(engine, at);
            frames.push(blob);
            await paint(blob, $("#vbKeep").checked);
            say(t("videobg.status.working", { i: i + 1, n: p.count }));
          }
          say(cancelled ? t("videobg.status.stopped", { n: frames.length }) : t("videobg.status.done", { n: frames.length }));
        });
      } catch (err) {
        say(err.message, "error");
      } finally {
        working = false;
      }
      if (!frames.length) return null;
      const fps = p.fps;
      return {
        name: () => $("#vbKeep").checked ? "no-background-frames.zip" : "no-background.webm",
        blob: () => $("#vbKeep").checked ? makeZip() : makeVideo(fps)
      };
    }
    async function makeZip() {
      working = true;
      say(t("videobg.status.zipping"));
      try {
        await Toolbox.ensureScript?.("vendor/jszip.min");
        const Z = window.JSZip;
        if (!Z) throw new Error(t("videobg.err.zip"));
        const zip = new Z();
        frames.forEach((b, i) => zip.file(`frame-${String(i).padStart(4, "0")}.png`, b));
        const blob = await zip.generateAsync({ type: "blob" });
        say(t("videobg.status.savedZip", { n: frames.length }), "ok");
        return blob;
      } catch (_) {
        throw new Error(t("videobg.err.zip"));
      } finally {
        working = false;
      }
    }
    async function makeVideo(fps) {
      working = true;
      say(t("videobg.status.recording"));
      try {
        const ctx = canvas.getContext("2d");
        if (ctx === null) throw new Error(t("videobg.err.canvas"));
        const stream = canvas.captureStream(0);
        const track = stream.getVideoTracks()[0];
        const type = pickRecordType();
        const rec = new MediaRecorder(stream, type ? { mimeType: type } : void 0);
        const chunks = [];
        rec.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        const stopped = new Promise((res) => {
          rec.onstop = () => res();
        });
        rec.start();
        const gap = 1e3 / fps;
        for (let i = 0; i < frames.length; i++) {
          const t0 = performance.now();
          await paint(frames[i], false);
          track.requestFrame?.();
          const rest = gap - (performance.now() - t0);
          if (rest > 0) await new Promise((r) => setTimeout(r, rest));
        }
        rec.stop();
        await stopped;
        const blob = new Blob(chunks, { type: type || "video/webm" });
        say(t("videobg.status.savedVideo", { sec: (frames.length / fps).toFixed(1) }), "ok");
        return blob;
      } catch (_) {
        throw new Error(t("videobg.err.record"));
      } finally {
        working = false;
      }
    }
    return {
      load,
      run,
      stop() {
        cancelled = true;
        say(t("videobg.status.stopping"));
      }
    };
  }
  defineTool({
    id: "videobg",
    namespace: "videobg",
    tabLabel: () => t("videobg.tab", void 0, "\uBC30\uACBD"),
    ids: { drop: "vbDrop", file: "vbFile", status: "vbStatus", run: "vbRun", save: "vbSave", stop: "vbStop" },
    accept: "video/*",
    dropLabel: () => t("videobg.label.file"),
    dropHint: () => t("videobg.status.idle"),
    runLabel: () => t("videobg.btn.run"),
    saveLabel: () => t("videobg.btn.save"),
    stopLabel: () => t("videobg.btn.stop"),
    actions: () => `<button class="btn btn-ghost" id="vbTry">${escapeHtml(t("videobg.btn.try"))}</button>`,
    body: () => `
    <video id="vbVideo" playsinline muted style="display:none"></video>
    <div class="tool-grid-2">
      <div>
        <div class="tool-sublabel">${escapeHtml(t("videobg.label.start"))} <span id="vbStartVal" class="range-value">0.0s</span></div>
        <input type="range" id="vbStart" name="start" aria-label="${escapeHtml(t("videobg.label.start"))}" min="0" max="1000" value="0">
      </div>
      <div>
        <div class="tool-sublabel">${escapeHtml(t("videobg.label.len"))} <span id="vbLenVal" class="range-value">6s</span></div>
        <input type="range" id="vbLen" name="length" aria-label="${escapeHtml(t("videobg.label.len"))}" min="1" max="20" value="6">
      </div>
    </div>
    <div class="tool-grid-2">
      <div>
        <div class="tool-sublabel">${escapeHtml(t("videobg.label.fps"))} <span id="vbFpsVal" class="range-value">12</span></div>
        <input type="range" id="vbFps" name="fps" aria-label="${escapeHtml(t("videobg.label.fps"))}" min="4" max="24" step="2" value="12">
      </div>
      <div>
        <div class="tool-sublabel">${escapeHtml(t("videobg.label.bg"))}</div>
        <div style="display:flex; gap:8px; align-items:center;">
          <input type="color" id="vbColor" name="background" value="#12b886" aria-label="${escapeHtml(t("videobg.label.bg"))}"
                 style="width:56px; height:38px; padding:2px; background:var(--bg-secondary); border:1px solid var(--border);">
          <label class="tool-checkline"><input type="checkbox" id="vbKeep" name="keepAlpha"> ${escapeHtml(t("videobg.opt.keepAlpha"))}</label>
        </div>
      </div>
    </div>
    <div style="background:repeating-conic-gradient(#2b2e34 0 25%,#1c1e22 0 50%) 0 0/16px 16px; border-radius:var(--radius-xl); padding:8px; overflow:auto;">
      <canvas id="vbCanvas" style="max-width:100%; display:block; margin:0 auto;"></canvas>
    </div>
    <p class="tool-hint" id="vbCost"></p>
    <p class="tool-hint tool-note">${escapeHtml(t("videobg.note.limits"))}</p>`,
    result: () => "",
    setup
  });
})();
