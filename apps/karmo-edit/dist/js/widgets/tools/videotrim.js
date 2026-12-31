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

  // ../karmolab/src/widgets/tools/shared/text.ts
  function escapeHtml(v) {
    return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // ../karmolab/src/widgets/tools/shared/stats.ts
  function statCell(label, value, primary = false) {
    return `<div class="cc-stat${primary ? " cc-stat-primary" : ""}"><div class="cc-stat-label">${label}</div><div class="cc-stat-value">${value}</div></div>`;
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
  function attachMedia(el, src) {
    const prev = el.dataset.karmoObjectUrl;
    if (prev) URL.revokeObjectURL(prev);
    const url = URL.createObjectURL(src);
    el.dataset.karmoObjectUrl = url;
    el.src = url;
    return url;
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

  // src/widgets/tools/videotrim.ts
  var size = (n) => n >= 1048576 ? `${(n / 1048576).toFixed(2)}MB` : n >= 1024 ? `${(n / 1024).toFixed(0)}KB` : `${n}B`;
  var mmss = (sec) => {
    const s = Math.max(0, sec);
    return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}.${Math.floor(s % 1 * 10)}`;
  };
  function setup({ $, say }) {
    const video = $("#vtVideo");
    const startEl = $("#vtStart");
    const endEl = $("#vtEnd");
    const stats = $("#vtStats");
    const preview = $("#vtPreview");
    let fileName = "";
    let duration = 0;
    let sourceVersion = 0;
    let cancelActive = null;
    let rangeTimer = 0;
    const startSec = () => parseInt(startEl.value, 10) / 1e3 * duration;
    const endSec = () => parseInt(endEl.value, 10) / 1e3 * duration;
    function refresh() {
      if (!duration) return;
      if (parseInt(startEl.value, 10) >= parseInt(endEl.value, 10)) {
        if (document.activeElement === startEl) endEl.value = String(Math.min(1e3, parseInt(startEl.value, 10) + 10));
        else startEl.value = String(Math.max(0, parseInt(endEl.value, 10) - 10));
      }
      const s = startSec(), e = endSec();
      const span = Math.max(0, e - s);
      $("#vtRangeLabel").textContent = t("videotrim.value.rangeOf", { from: mmss(s), to: mmss(e), sec: span.toFixed(1) }) + ``;
      stats.innerHTML = statCell(t("videotrim.stat.cut"), t("videotrim.value.sec", { n: span.toFixed(1) }), true) + statCell(t("videotrim.stat.total"), mmss(duration)) + // 실시간 녹화라 걸리는 시간이 구간 길이와 같다. 미리 알림 멈춘 건가 오해가 없음
      statCell(t("videotrim.stat.eta"), t("videotrim.value.about", { n: Math.ceil(span) }));
    }
    function load(files) {
      const f = files[0];
      sourceVersion++;
      cancelActive?.();
      fileName = f.name;
      duration = 0;
      say(t("videotrim.say.loading"));
      return attachVideo(video, f).then(() => {
        duration = video.duration;
        startEl.value = "0";
        endEl.value = "1000";
        video.currentTime = 0;
        refresh();
        say(t("videotrim.say.loaded", { name: f.name, len: mmss(duration) }), "ok");
        return true;
      }).catch((error) => {
        if (error.name !== "AbortError") say(t("videotrim.err.open"), "error");
        return false;
      });
    }
    async function run() {
      const version = sourceVersion;
      const s = startSec(), e = endSec();
      const span = e - s;
      if (span <= 0) {
        say(t("videotrim.err.noRange"), "error");
        return null;
      }
      const grab = video.captureStream || video.mozCaptureStream;
      if (!grab) {
        say(t("videotrim.err.unsupported"), "error");
        return null;
      }
      const stream = grab.call(video);
      const ownedTracks = stream.getTracks();
      if (!$("#vtAudio").checked) {
        stream.getAudioTracks().forEach((t2) => stream.removeTrack(t2));
      }
      const mimeType = pickRecordType();
      const chunks = [];
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : void 0);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size) chunks.push(ev.data);
      };
      let cancelBeforeStart;
      const finished = new Promise((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
        cancelBeforeStart = () => resolve(null);
      });
      let watch = 0;
      let cancelled = false;
      const stop = (cancelledByUser = false) => {
        cancelled || (cancelled = cancelledByUser);
        window.clearInterval(watch);
        if (version === sourceVersion) video.pause();
        if (recorder.state !== "inactive") recorder.stop();
        else if (cancelled) cancelBeforeStart();
        if (cancelled) ownedTracks.forEach((track) => track.stop());
      };
      const cancel = () => stop(true);
      cancelActive = cancel;
      await seekTo(video, s);
      if (cancelled || version !== sourceVersion) stop(true);
      else {
        recorder.start(200);
        void video.play();
        const t0 = performance.now();
        watch = window.setInterval(() => {
          const left = Math.max(0, span - (performance.now() - t0) / 1e3);
          say(t("videotrim.say.recording", { left: left.toFixed(1) }));
          if (video.currentTime >= e - 0.03 || left <= 0) stop();
        }, 100);
      }
      const recorded = await finished;
      ownedTracks.forEach((track) => track.stop());
      if (cancelActive === cancel) cancelActive = null;
      if (version !== sourceVersion) return null;
      if (cancelled) {
        say(t("videotrim.say.cancelled"));
        return null;
      }
      if (!recorded || recorded.size < 100) {
        say(t("videotrim.err.empty"), "error");
        return null;
      }
      attachMedia(preview, recorded);
      say(t("videotrim.say.done", { sec: span.toFixed(1), size: size(recorded.size) }), "ok");
      Toolbox.trackUse?.("trim");
      return {
        blob: recorded,
        name: fileName.replace(/\.[^.]+$/, "") + t("videotrim.file.suffix"),
        savedMessage: t("videotrim.say.saved")
      };
    }
    [startEl, endEl].forEach((el) => el.addEventListener("input", refresh));
    startEl.addEventListener("input", () => {
      video.currentTime = startSec();
    });
    endEl.addEventListener("input", () => {
      video.currentTime = endSec();
    });
    $("#vtHere").onclick = () => {
      startEl.value = String(Math.round(video.currentTime / Math.max(0.01, duration) * 1e3));
      refresh();
    };
    $("#vtHereEnd").onclick = () => {
      endEl.value = String(Math.round(video.currentTime / Math.max(0.01, duration) * 1e3));
      refresh();
    };
    $("#vtPlayRange").onclick = () => {
      window.clearTimeout(rangeTimer);
      video.currentTime = startSec();
      void video.play();
      rangeTimer = window.setTimeout(() => video.pause(), Math.max(100, (endSec() - startSec()) * 1e3));
    };
    return {
      load,
      run: () => run().catch((err) => {
        say(t("videotrim.err.run") + err.message, "error");
        return null;
      }),
      stop: () => cancelActive?.()
    };
  }
  defineTool({
    id: "videotrim",
    namespace: "videotrim",
    tabLabel: () => t("videotrim.tab", void 0, "\uC790\uB974\uAE30"),
    ids: { drop: "vtDrop", file: "vtFile", status: "vtStatus", run: "vtRun", save: "vtSave", stop: "vtStop" },
    accept: "video/*",
    dropLabel: () => t("videotrim.drop"),
    dropHint: () => t("videotrim.status.idle"),
    runLabel: () => t("videotrim.btn.run"),
    saveLabel: () => t("videotrim.btn.save"),
    stopLabel: () => t("videotrim.btn.stop"),
    body: () => `
    <video id="vtVideo" playsinline controls style="max-width:100%; max-height:46vh;"></video>

    <div class="tool-section field-group">
      <div class="tool-sublabel">${escapeHtml(t("videotrim.label.range"))} <span id="vtRangeLabel" class="range-value">${escapeHtml(t("videotrim.value.range"))}</span></div>
      <input type="range" id="vtStart" aria-label="${escapeHtml(t("videotrim.aria.start"))}" min="0" max="1000" value="0" step="1">
      <input type="range" id="vtEnd" aria-label="${escapeHtml(t("videotrim.aria.end"))}" min="0" max="1000" value="1000" step="1" style="margin-top:6px;">
      <div style="display:flex; gap:6px; margin-top:8px; flex-wrap:wrap;">
        <button class="btn btn-ghost btn-sm" id="vtHere">${escapeHtml(t("videotrim.btn.here"))}</button>
        <button class="btn btn-ghost btn-sm" id="vtHereEnd">${escapeHtml(t("videotrim.btn.hereEnd"))}</button>
        <button class="btn btn-ghost btn-sm" id="vtPlayRange">${escapeHtml(t("videotrim.btn.play"))}</button>
      </div>
    </div>

    <div class="tool-section-end tool-chips">
      <label class="tool-chip"><input type="checkbox" id="vtAudio" checked> ${escapeHtml(t("videotrim.opt.audio"))}</label>
    </div>

    <div class="cc-stats" id="vtStats"></div>`,
    result: () => `
  <div class="tool-sublabel">${escapeHtml(t("videotrim.label.result"))}</div>
  <video id="vtPreview" controls playsinline style="max-width:100%; max-height:40vh;"></video>`,
    setup
  });
})();
