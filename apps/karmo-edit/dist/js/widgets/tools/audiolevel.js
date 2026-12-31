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
  function toWav(buffer, extraChunks) {
    const numCh = buffer.numberOfChannels;
    const extra = extraChunks?.length ?? 0;
    const len = buffer.length * numCh * 2 + 44 + extra;
    const view = new DataView(new ArrayBuffer(len));
    const w = (off2, s) => {
      for (let i = 0; i < s.length; i++) view.setUint8(off2 + i, s.charCodeAt(i));
    };
    w(0, "RIFF");
    view.setUint32(4, len - 8, true);
    w(8, "WAVE");
    w(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numCh, true);
    view.setUint32(24, buffer.sampleRate, true);
    view.setUint32(28, buffer.sampleRate * numCh * 2, true);
    view.setUint16(32, numCh * 2, true);
    view.setUint16(34, 16, true);
    w(36, "data");
    view.setUint32(40, len - 44 - extra, true);
    const chans = [];
    for (let c = 0; c < numCh; c++) chans.push(buffer.getChannelData(c));
    let off = 44;
    for (let i = 0; i < buffer.length; i++) {
      for (let c = 0; c < numCh; c++) {
        const s = Math.max(-1, Math.min(1, chans[c][i]));
        view.setInt16(off, s < 0 ? s * 32768 : s * 32767, true);
        off += 2;
      }
    }
    if (extraChunks && extra) new Uint8Array(view.buffer).set(extraChunks, off);
    return new Blob([view], { type: "audio/wav" });
  }
  async function toMp3(buffer, kbps = 128) {
    await Toolbox.ensureScript?.("vendor/lame.min");
    const lame = window.lamejs;
    if (!lame) {
      await loadNamespace("media");
      throw new Error(t("media.err.mp3"));
    }
    const channels = Math.min(2, buffer.numberOfChannels);
    const encoder = new lame.Mp3Encoder(channels, buffer.sampleRate, kbps);
    const toInt16 = (src) => {
      const out = new Int16Array(src.length);
      for (let i = 0; i < src.length; i++) {
        const s = Math.max(-1, Math.min(1, src[i]));
        out[i] = s < 0 ? s * 32768 : s * 32767;
      }
      return out;
    };
    const left = toInt16(buffer.getChannelData(0));
    const right = channels > 1 ? toInt16(buffer.getChannelData(1)) : null;
    const parts = [];
    const block = 1152;
    for (let i = 0; i < left.length; i += block) {
      const chunk = right ? encoder.encodeBuffer(left.subarray(i, i + block), right.subarray(i, i + block)) : encoder.encodeBuffer(left.subarray(i, i + block));
      if (chunk.length) parts.push(chunk);
    }
    const tail = encoder.flush();
    if (tail.length) parts.push(tail);
    return new Blob(parts, { type: "audio/mpeg" });
  }
  async function encodeAudio(buffer, format) {
    return format === "mp3" ? toMp3(buffer) : toWav(buffer);
  }
  function fileSize(n) {
    if (n >= 1048576) return `${(n / 1048576).toFixed(2)}MB`;
    if (n >= 1024) return `${(n / 1024).toFixed(0)}KB`;
    return `${n}B`;
  }
  function mmss(sec) {
    const s = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
  function audioCtx() {
    const w = window;
    const Ctor = w.AudioContext || w.webkitAudioContext;
    if (!w.__karmoAudioCtx || w.__karmoAudioCtx.state === "closed") w.__karmoAudioCtx = new Ctor();
    return w.__karmoAudioCtx;
  }
  async function loadAudio(file) {
    const bytes = await file.arrayBuffer();
    return await audioCtx().decodeAudioData(bytes.slice(0));
  }
  function attachAudio(el, src) {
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

  // src/widgets/tools/audiolevel.ts
  function rms(data) {
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    return Math.sqrt(sum / Math.max(1, data.length));
  }
  function peakOf(data) {
    let p = 0;
    for (let i = 0; i < data.length; i++) p = Math.max(p, Math.abs(data[i]));
    return p;
  }
  var db = (v) => v <= 1e-5 ? "-\u221E" : `${(20 * Math.log10(v)).toFixed(1)}`;
  function drawWave(canvas, data, color) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width = canvas.clientWidth || 600;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(248,245,236,.1)";
    ctx.fillRect(0, h / 2 - 0.5, w, 1);
    ctx.fillStyle = color;
    const step = Math.max(1, Math.floor(data.length / w));
    for (let x = 0; x < w; x++) {
      let max = 0;
      for (let i = x * step; i < (x + 1) * step && i < data.length; i++) max = Math.max(max, Math.abs(data[i]));
      const bar = Math.max(1, max * h * 0.94);
      ctx.fillRect(x, (h - bar) / 2, 1, bar);
    }
  }
  function setup({ $, say }) {
    const stats = $("#alStats");
    const evenEl = $("#alEven");
    const targetEl = $("#alTarget");
    const EVEN = [
      [1, t("audiolevel.even.none")],
      [0.7, t("audiolevel.even.light")],
      [0.5, t("audiolevel.even.normal")],
      [0.32, t("audiolevel.even.strong")]
    ];
    let fileName = "";
    let source = null;
    function labels() {
      $("#alEvenVal").textContent = EVEN[parseInt(evenEl.value, 10)][1];
      $("#alTargetVal").textContent = `${parseFloat(targetEl.value).toFixed(1)} dB`;
    }
    function drawSource() {
      if (source) drawWave($("#alBefore"), source.getChannelData(0), "#97a0a6");
      drawWave($("#alAfter"), new Float32Array(0), "#f8f5ec");
    }
    async function process(buffer, ctx) {
      const ratio = EVEN[parseInt(evenEl.value, 10)][0];
      const target = Math.pow(10, parseFloat(targetEl.value) / 20);
      const out = ctx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
      const CHUNK = 2e6;
      const total = buffer.length * buffer.numberOfChannels * 2;
      let done = 0;
      const breathe = async () => {
        say(`\uB9DE\uCD94\uB294 \uC911... ${Math.min(99, Math.round(done / total * 100))}%`);
        await new Promise((r) => setTimeout(r, 0));
      };
      let maxAfter = 0;
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const from = buffer.getChannelData(c);
        const to = out.getChannelData(c);
        for (let i = 0; i < from.length; i++) {
          const v = from[i];
          const shaped = ratio === 1 ? v : Math.sign(v) * Math.pow(Math.abs(v), ratio);
          to[i] = shaped;
          const abs = shaped < 0 ? -shaped : shaped;
          if (abs > maxAfter) maxAfter = abs;
          if (++done % CHUNK === 0) await breathe();
        }
      }
      const gain = maxAfter > 0 ? target / maxAfter : 1;
      for (let c = 0; c < out.numberOfChannels; c++) {
        const to = out.getChannelData(c);
        for (let i = 0; i < to.length; i++) {
          to[i] = Math.max(-1, Math.min(1, to[i] * gain));
          if (++done % CHUNK === 0) await breathe();
        }
      }
      return out;
    }
    [evenEl, targetEl].forEach((el) => el.addEventListener("input", labels));
    labels();
    return {
      shown: drawSource,
      async load(files) {
        const f = files[0];
        fileName = f.name;
        say(`${f.name}, ${fileSize(f.size)} \uB97C \uC77D\uB294 \uC911...`);
        try {
          source = await loadAudio(f);
        } catch {
          say(t("audiolevel.err.decode"), "error");
          return false;
        }
        const ch0 = source.getChannelData(0);
        drawSource();
        stats.innerHTML = statCell(t("audiolevel.stat.length"), mmss(source.duration), true) + statCell(t("audiolevel.stat.peak"), `${db(peakOf(ch0))} dB`) + statCell(t("audiolevel.stat.loudness"), `${db(rms(ch0))} dB`);
        say(t("audiolevel.say.ready"), "ok");
        return true;
      },
      async run() {
        if (!source) {
          say(t("audiolevel.err.noFile"), "error");
          return null;
        }
        try {
          const held = source;
          const out = await process(held, audioCtx());
          const before = held.getChannelData(0);
          const after = out.getChannelData(0);
          drawWave($("#alAfter"), after, "#f8f5ec");
          const format = $("#alFormat").value;
          say(t(format === "mp3" ? "audiolevel.say.encoding" : "audiolevel.say.saving"));
          const blob = await encodeAudio(out, format);
          attachAudio($("#alPreview"), blob);
          const spanBefore = 20 * Math.log10(peakOf(before) / Math.max(1e-6, rms(before)));
          const spanAfter = 20 * Math.log10(peakOf(after) / Math.max(1e-6, rms(after)));
          stats.innerHTML = statCell(t("audiolevel.stat.loudness"), `${db(rms(before))} \u2192 ${db(rms(after))} dB`, true) + statCell(t("audiolevel.stat.peak"), `${db(peakOf(before))} \u2192 ${db(peakOf(after))} dB`) + statCell(t("audiolevel.stat.span"), `${spanBefore.toFixed(1)} \u2192 ${spanAfter.toFixed(1)} dB`) + statCell(t("audiolevel.stat.size"), fileSize(blob.size));
          say(t("audiolevel.say.done", { before: spanBefore.toFixed(1), after: spanAfter.toFixed(1) }), "ok");
          Toolbox.trackUse?.("level");
          return {
            blob,
            name: fileName.replace(/\.[^.]+$/, "") + t("audiolevel.file.suffix") + "." + format,
            savedMessage: `${fileSize(blob.size)} \uB85C \uB0B4\uB824\uBC1B\uC558\uC5B4\uC694.`
          };
        } catch (err) {
          say(t("audiolevel.err.leveling", { msg: err.message }), "error");
          return null;
        }
      }
    };
  }
  defineTool({
    id: "audiolevel",
    namespace: "audiolevel",
    tabLabel: () => t("audiolevel.tab", void 0, "\uD06C\uAE30 \uB9DE\uCD94\uAE30"),
    ids: { drop: "alDrop", file: "alFile", status: "alStatus", run: "alRun", save: "alSave" },
    accept: "audio/*,video/*",
    dropLabel: () => t("audiolevel.drop"),
    dropHint: () => t("audiolevel.status.idle"),
    runLabel: () => t("audiolevel.btn.run"),
    saveLabel: () => t("audiolevel.btn.save"),
    body: () => `
    <div class="tool-sublabel">${escapeHtml(t("audiolevel.label.before"))}</div>
    <canvas id="alBefore" height="70" style="width:100%; height:70px; border-radius:var(--radius-lg); background:var(--bg-secondary); display:block;"></canvas>
    <div class="tool-sublabel">${escapeHtml(t("audiolevel.label.after"))}</div>
    <canvas id="alAfter" height="70" style="width:100%; height:70px; border-radius:var(--radius-lg); background:var(--bg-secondary); display:block;"></canvas>
    <div class="field-group">
      <div class="tool-grid-2">
        <div>
          <div class="tool-sublabel">${escapeHtml(t("audiolevel.label.even"))} <span id="alEvenVal" class="range-value">\uBCF4\uD1B5</span></div>
          <input type="range" id="alEven" aria-label="\uACE0\uB974\uAC8C \uD558\uB294 \uC815\uB3C4" min="0" max="3" step="1" value="2">
        </div>
        <div>
          <div class="tool-sublabel">${escapeHtml(t("audiolevel.label.target"))} <span id="alTargetVal" class="range-value">-1.0 dB</span></div>
          <input type="range" id="alTarget" aria-label="\uBAA9\uD45C \uD06C\uAE30" min="-12" max="-1" step="1" value="-1">
        </div>
      </div>
      <div class="tool-chips">
        <select id="alFormat" aria-label="\uC800\uC7A5 \uD615\uC2DD">
          <option value="mp3">${escapeHtml(t("audiolevel.format.mp3"))}</option>
          <option value="wav">${escapeHtml(t("audiolevel.format.wav"))}</option>
        </select>
      </div>
    </div>
    <div class="cc-stats" id="alStats"></div>`,
    result: () => `
    <div class="tool-sublabel">${escapeHtml(t("audiolevel.label.preview"))}</div>
    <audio class="full" id="alPreview" controls></audio>`,
    setup
  });
})();
