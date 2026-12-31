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

  // ../karmolab/src/widgets/tools/shared/media.ts
  function fileSize(n) {
    if (n >= 1048576) return `${(n / 1048576).toFixed(2)}MB`;
    if (n >= 1024) return `${(n / 1024).toFixed(0)}KB`;
    return `${n}B`;
  }
  function mmss(sec) {
    const s = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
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

  // ../karmolab/src/widgets/tools/shared/stats.ts
  function statCell(label, value, primary = false) {
    return `<div class="cc-stat${primary ? " cc-stat-primary" : ""}"><div class="cc-stat-label">${label}</div><div class="cc-stat-value">${value}</div></div>`;
  }

  // ../karmolab/src/widgets/tools/shared/video.ts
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

  // src/widgets/tools/videocompress.ts
  function setup({ $, say }) {
    const video = $("#vcVideo");
    const scaleEl = $("#vcScale");
    const rateEl = $("#vcRate");
    const stats = $("#vcStats");
    const preview = $("#vcPreview");
    const SCALES = [
      [0.35, t("videocompress.scale.tiny")],
      [0.5, t("videocompress.scale.half")],
      [0.7, t("videocompress.scale.bitSmall")],
      [1, t("videocompress.scale.same")]
    ];
    const RATES = [
      [0.06, t("videocompress.rate.low")],
      [0.1, t("videocompress.rate.normal")],
      [0.16, t("videocompress.rate.good")],
      [0.25, t("videocompress.rate.best")]
    ];
    let fileName = "";
    let sourceSize = 0;
    let duration = 0;
    let sourceVersion = 0;
    let cancelActive = null;
    function outSize() {
      const s = SCALES[parseInt(scaleEl.value, 10) - 1][0];
      const w = Math.max(2, Math.round(video.videoWidth * s / 2) * 2);
      const h = Math.max(2, Math.round(video.videoHeight * s / 2) * 2);
      return { w, h };
    }
    function bitsPerSecond() {
      const { w, h } = outSize();
      return Math.round(w * h * 30 * RATES[parseInt(rateEl.value, 10) - 1][0]);
    }
    function refresh() {
      if (!duration) return;
      $("#vcScaleVal").textContent = SCALES[parseInt(scaleEl.value, 10) - 1][1];
      $("#vcRateVal").textContent = RATES[parseInt(rateEl.value, 10) - 1][1];
      const { w, h } = outSize();
      const guess = bitsPerSecond() / 8 * duration;
      stats.innerHTML = statCell(t("videocompress.stat.srcSize"), fileSize(sourceSize), true) + statCell(t("videocompress.stat.outDim"), `${w}\xD7${h}`) + statCell(t("videocompress.stat.guess"), t("videocompress.value.about", { v: fileSize(guess) })) + // 실시간으로 다시 담기 때문에 영상 길이만큼 걸린다. 미리 알려야 멈춘 건가 오해가 없음
      statCell(t("videocompress.stat.time"), t("videocompress.value.about", { v: mmss(duration) }));
    }
    function load(files) {
      const f = files[0];
      sourceVersion++;
      cancelActive?.();
      fileName = f.name;
      duration = 0;
      say(t("videocompress.say.loading"));
      sourceSize = f.size;
      return attachVideo(video, f).then(() => {
        duration = video.duration;
        refresh();
        say(t("videocompress.say.loaded", { name: f.name, size: fileSize(f.size), w: video.videoWidth, h: video.videoHeight }), "ok");
        return true;
      }).catch((error) => {
        if (error.name !== "AbortError") say(t("videocompress.err.open"), "error");
        return false;
      });
    }
    async function run() {
      const version = sourceVersion;
      const { w, h } = outSize();
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx || !canvas.captureStream) {
        say(t("videocompress.err.unsupported"), "error");
        return null;
      }
      const out = canvas.captureStream(30);
      const ownedTracks = new Set(out.getTracks());
      if ($("#vcAudio").checked) {
        const withAudio = video;
        const src = withAudio.captureStream?.();
        src?.getTracks().forEach((track) => ownedTracks.add(track));
        src?.getAudioTracks().forEach((t2) => out.addTrack(t2));
      }
      const mimeType = pickRecordType();
      const chunks = [];
      const recorder = new MediaRecorder(out, {
        ...mimeType ? { mimeType } : {},
        videoBitsPerSecond: bitsPerSecond()
      });
      recorder.ondataavailable = (ev) => {
        if (ev.data.size) chunks.push(ev.data);
      };
      const finished = new Promise((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
      });
      video.currentTime = 0;
      recorder.start(300);
      void video.play();
      let raf = 0;
      const draw = () => {
        ctx.drawImage(video, 0, 0, w, h);
        raf = requestAnimationFrame(draw);
      };
      draw();
      let leftTab = false;
      const onHide = () => {
        if (document.hidden) leftTab = true;
      };
      document.addEventListener("visibilitychange", onHide);
      let cancelled = false;
      const stop = (cancelledByUser = false) => {
        cancelled || (cancelled = cancelledByUser);
        cancelAnimationFrame(raf);
        window.clearInterval(watch);
        if (version === sourceVersion) video.pause();
        if (recorder.state !== "inactive") recorder.stop();
        if (cancelled) ownedTracks.forEach((track) => track.stop());
      };
      const cancel = () => stop(true);
      const onEnded = () => stop();
      video.onended = onEnded;
      const watch = window.setInterval(() => {
        const left = Math.max(0, duration - video.currentTime);
        say(t("videocompress.say.progress", { left: mmss(left) }));
      }, 300);
      cancelActive = cancel;
      const recorded = await finished;
      ownedTracks.forEach((track) => track.stop());
      window.clearInterval(watch);
      document.removeEventListener("visibilitychange", onHide);
      if (video.onended === onEnded) video.onended = null;
      if (cancelActive === cancel) cancelActive = null;
      if (version !== sourceVersion) return null;
      if (cancelled) {
        say(t("videocompress.say.cancelled"));
        return null;
      }
      if (!recorded || recorded.size < 100) {
        say(t("videocompress.err.empty"), "error");
        return null;
      }
      const made = recorded;
      attachMedia(preview, made);
      const pct = Math.round(Math.abs(1 - made.size / sourceSize) * 100);
      stats.innerHTML = statCell(t("videocompress.stat.srcSize"), fileSize(sourceSize)) + statCell(t("videocompress.stat.newSize"), fileSize(made.size), true) + statCell(
        t("videocompress.stat.change"),
        t(made.size < sourceSize ? "videocompress.value.smaller" : "videocompress.value.bigger", { pct })
      ) + statCell(t("videocompress.stat.dim"), `${w}\xD7${h}`);
      if (leftTab) {
        say(t("videocompress.err.hidden"), "error");
      } else if (made.size >= sourceSize) {
        say(t("videocompress.say.noGain", { from: fileSize(sourceSize), to: fileSize(made.size) }), "error");
      } else {
        say(t("videocompress.say.done", { from: fileSize(sourceSize), to: fileSize(made.size), pct }), "ok");
      }
      Toolbox.trackUse?.("compress");
      return {
        blob: made,
        name: fileName.replace(/\.[^.]+$/, "") + t("videocompress.file.suffix") + ".webm",
        savedMessage: t("videocompress.say.saved")
      };
    }
    [scaleEl, rateEl].forEach((el) => el.addEventListener("input", refresh));
    return {
      load,
      run: () => run().catch((err) => {
        say(t("videocompress.err.running", { msg: err.message }), "error");
        return null;
      }),
      stop: () => cancelActive?.()
    };
  }
  defineTool({
    id: "videocompress",
    namespace: "videocompress",
    tabLabel: () => t("videocompress.tab", void 0, "\uC6A9\uB7C9 \uC904\uC774\uAE30"),
    ids: { drop: "vcDrop", file: "vcFile", status: "vcStatus", run: "vcRun", save: "vcSave", stop: "vcStop" },
    accept: "video/*",
    dropLabel: () => t("videocompress.drop"),
    dropHint: () => t("videocompress.status.idle"),
    runLabel: () => t("videocompress.btn.run"),
    saveLabel: () => t("videocompress.btn.save"),
    stopLabel: () => t("videocompress.btn.stop"),
    body: () => `
    <video id="vcVideo" playsinline muted style="max-width:100%; max-height:40vh;"></video>

    <div class="tool-section field-group">
      <div class="tool-grid-2">
        <div>
          <div class="tool-sublabel">${escapeHtml(t("videocompress.label.scale"))} <span id="vcScaleVal" class="range-value">\uC808\uBC18</span></div>
          <input type="range" id="vcScale" aria-label="\uD654\uBA74 \uD06C\uAE30" min="1" max="4" step="1" value="2">
        </div>
        <div>
          <div class="tool-sublabel">${escapeHtml(t("videocompress.label.rate"))} <span id="vcRateVal" class="range-value">\uBCF4\uD1B5</span></div>
          <input type="range" id="vcRate" aria-label="\uD654\uC9C8" min="1" max="4" step="1" value="2">
        </div>
      </div>
      <div class="tool-chips">
        <label class="tool-chip"><input type="checkbox" id="vcAudio" checked> ${escapeHtml(t("videocompress.opt.audio"))}</label>
      </div>
    </div>

    <div class="cc-stats" id="vcStats"></div>`,
    result: () => `
  <div class="tool-sublabel">${escapeHtml(t("videocompress.label.result"))}</div>
  <video id="vcPreview" controls playsinline style="max-width:100%; max-height:40vh;"></video>`,
    setup
  });
})();
