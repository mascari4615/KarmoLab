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
  function attachImage(el, src) {
    const prev = el.dataset.karmoObjectUrl;
    if (prev) URL.revokeObjectURL(prev);
    const url = URL.createObjectURL(src);
    el.dataset.karmoObjectUrl = url;
    el.src = url;
    return url;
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

  // src/lib/karmogif/index.ts
  function getKarmoGif() {
    if (typeof window === "undefined") return void 0;
    return window.KarmoGif;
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

  // src/widgets/tools/video2gif.ts
  var size = (n) => n >= 1048576 ? `${(n / 1048576).toFixed(2)}MB` : n >= 1024 ? `${(n / 1024).toFixed(0)}KB` : `${n}B`;
  var mmss = (sec) => {
    const s = Math.max(0, sec);
    return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}.${Math.floor(s % 1 * 10)}`;
  };
  function setup({ $, say }) {
    const video = $("#vgVideo");
    const startEl = $("#vgStart");
    const endEl = $("#vgEnd");
    const widthEl = $("#vgWidth");
    const fpsEl = $("#vgFps");
    const colorsEl = $("#vgColors");
    const ditherEl = $("#vgDither");
    const stats = $("#vgStats");
    const preview = $("#vgPreview");
    let fileName = "";
    let duration = 0;
    let rangePlayTimer = 0;
    const startSec = () => parseInt(startEl.value, 10) / 1e3 * duration;
    const endSec = () => parseInt(endEl.value, 10) / 1e3 * duration;
    function outSize() {
      const w = parseInt(widthEl.value, 10);
      const ratio = video.videoHeight / Math.max(1, video.videoWidth);
      return { w, h: Math.max(2, Math.round(w * ratio / 2) * 2) };
    }
    function refresh() {
      if (!duration) return;
      if (parseInt(startEl.value, 10) >= parseInt(endEl.value, 10)) {
        if (document.activeElement === startEl) endEl.value = String(Math.min(1e3, parseInt(startEl.value, 10) + 10));
        else startEl.value = String(Math.max(0, parseInt(endEl.value, 10) - 10));
      }
      const s = startSec(), e = endSec();
      const span = Math.max(0, e - s);
      $("#vgRangeLabel").textContent = t("video2gif.range.value", {
        from: mmss(s),
        to: mmss(e),
        sec: span.toFixed(1)
      });
      $("#vgWidthVal").textContent = widthEl.value + "px";
      $("#vgFpsVal").textContent = fpsEl.value;
      $("#vgColorsVal").textContent = colorsEl.value;
      const { w, h } = outSize();
      const fps = parseInt(fpsEl.value, 10);
      const count = Math.max(1, Math.round(span * fps));
      const guess = w * h * count * 0.13 * (parseInt(colorsEl.value, 10) / 128);
      stats.innerHTML = statCell(t("video2gif.stat.size"), `${w}\xD7${h}`, true) + statCell(t("video2gif.stat.frames"), t("video2gif.value.frames", { n: count })) + statCell(t("video2gif.stat.guess"), t("video2gif.value.about", { v: size(guess) }));
    }
    function load(files) {
      const f = files[0];
      fileName = f.name;
      return attachVideo(video, f).then(() => {
        duration = video.duration;
        startEl.value = "0";
        endEl.value = String(Math.min(1e3, Math.round(Math.min(3, duration) / duration * 1e3)));
        video.currentTime = 0;
        refresh();
        say(t("video2gif.say.loaded", { name: f.name, len: mmss(duration) }), "ok");
        return true;
      }).catch((error) => {
        if (error.name !== "AbortError") say(t("video2gif.err.open"), "error");
        return false;
      });
    }
    async function grab(time, canvas) {
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("canvas \uC5C6\uC74C");
      await seekTo(video, time);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
    async function run() {
      const gif = getKarmoGif();
      if (!gif) {
        say(t("video2gif.err.engine"), "error");
        return null;
      }
      const s = startSec(), e = endSec();
      const span = e - s;
      if (span <= 0) {
        say(t("video2gif.err.noRange"), "error");
        return null;
      }
      const fps = parseInt(fpsEl.value, 10);
      const count = Math.max(1, Math.round(span * fps));
      if (count > 600) {
        say(t("video2gif.err.tooMany"), "error");
        return null;
      }
      video.pause();
      const { w, h } = outSize();
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const frames = [];
      for (let i = 0; i < count; i++) {
        say(t("video2gif.say.grabbing", { i: i + 1, total: count }));
        const img = await grab(s + i / fps, canvas);
        frames.push({ data: img.data, delayMs: Math.round(1e3 / fps) });
      }
      say(t("video2gif.say.encoding"));
      await new Promise((r) => setTimeout(r, 30));
      const made = await gif.encodeAsync({
        width: w,
        height: h,
        frames,
        maxColors: parseInt(colorsEl.value, 10),
        dither: ditherEl.checked,
        onProgress: (r) => say(t("video2gif.say.encodingPct", { pct: Math.round(r * 100) }))
      });
      attachImage(preview, made);
      say(t("video2gif.say.done", { n: count, w, h, size: size(made.size) }), "ok");
      Toolbox.trackUse?.("gif");
      return { blob: made, name: fileName.replace(/\.[^.]+$/, "") + ".gif", savedMessage: t("video2gif.say.saved") };
    }
    [startEl, endEl, widthEl, fpsEl, colorsEl].forEach((el) => el.addEventListener("input", refresh));
    startEl.addEventListener("input", () => {
      video.currentTime = startSec();
    });
    endEl.addEventListener("input", () => {
      video.currentTime = endSec();
    });
    $("#vgHere").onclick = () => {
      startEl.value = String(Math.round(video.currentTime / Math.max(0.01, duration) * 1e3));
      refresh();
    };
    $("#vgHereEnd").onclick = () => {
      endEl.value = String(Math.round(video.currentTime / Math.max(0.01, duration) * 1e3));
      refresh();
    };
    $("#vgPlayRange").onclick = () => {
      window.clearTimeout(rangePlayTimer);
      video.currentTime = startSec();
      void video.play();
      rangePlayTimer = window.setTimeout(() => video.pause(), Math.max(100, (endSec() - startSec()) * 1e3));
    };
    return {
      load,
      run: () => run().catch((err) => {
        say(t("video2gif.err.running", { msg: err.message }), "error");
        return null;
      })
    };
  }
  defineTool({
    id: "video2gif",
    namespace: "video2gif",
    tabLabel: () => t("video2gif.tab", void 0, "GIF \uB9CC\uB4E4\uAE30"),
    ids: { drop: "vgDrop", file: "vgFile", status: "vgStatus", run: "vgRun", save: "vgSave" },
    accept: "video/*",
    dropLabel: () => t("video2gif.drop"),
    dropHint: () => t("video2gif.status.idle"),
    runLabel: () => t("video2gif.btn.run"),
    saveLabel: () => t("video2gif.btn.save"),
    body: () => `
    <video id="vgVideo" playsinline muted style="max-width:100%; max-height:46vh;"></video>

    <div class="tool-section field-group">
      <div class="tool-sublabel">${escapeHtml(t("video2gif.label.range"))}. <span id="vgRangeLabel" class="range-value">${escapeHtml(
      t("video2gif.range.value", { from: "0:00.0", to: "0:00.0", sec: "0.0" })
    )}</span></div>
      <input type="range" id="vgStart" aria-label="\uAD6C\uAC04 \uC2DC\uC791" min="0" max="1000" value="0" step="1">
      <input type="range" id="vgEnd" aria-label="\uAD6C\uAC04 \uB05D" min="0" max="1000" value="1000" step="1" style="margin-top:6px;">
      <div style="display:flex; gap:6px; margin-top:8px; flex-wrap:wrap;">
        <button class="btn btn-ghost btn-sm" id="vgHere">${escapeHtml(t("video2gif.btn.here"))}</button>
        <button class="btn btn-ghost btn-sm" id="vgHereEnd">${escapeHtml(t("video2gif.btn.hereEnd"))}</button>
        <button class="btn btn-ghost btn-sm" id="vgPlayRange">${escapeHtml(t("video2gif.btn.playRange"))}</button>
      </div>
    </div>

    <div class="field-group">
      <div class="tool-grid-2">
        <div>
          <div class="tool-sublabel">${escapeHtml(t("video2gif.label.width"))} <span id="vgWidthVal" class="range-value">480px</span></div>
          <input type="range" id="vgWidth" aria-label="\uAC00\uB85C \uD06C\uAE30" min="120" max="960" step="20" value="480">
        </div>
        <div>
          <div class="tool-sublabel">${escapeHtml(t("video2gif.label.fps"))} <span id="vgFpsVal" class="range-value">12</span></div>
          <input type="range" id="vgFps" aria-label="\uCD08\uB2F9 \uC7A5\uC218" min="4" max="24" step="1" value="12">
        </div>
      </div>
      <div class="tool-grid-2">
        <div>
          <div class="tool-sublabel">${escapeHtml(t("video2gif.label.colors"))} <span id="vgColorsVal" class="range-value">128</span></div>
          <input type="range" id="vgColors" aria-label="\uC0C9 \uC218" min="16" max="255" step="1" value="128">
        </div>
        <div class="tool-chips" style="align-content:end;">
          <label class="tool-chip"><input type="checkbox" id="vgDither" checked> ${escapeHtml(t("video2gif.opt.dither"))}</label>
        </div>
      </div>
    </div>

    <div class="cc-stats" id="vgStats"></div>`,
    result: () => `
  <div class="tool-sublabel">${escapeHtml(t("video2gif.label.preview"))}</div>
  <img id="vgPreview" alt="\uB9CC\uB4E4\uC5B4\uC9C4 GIF" style="max-width:100%; border-radius:var(--radius-lg); background:#111;">`,
    setup
  });
})();
