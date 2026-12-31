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

  // ../karmolab/src/widgets/tools/shared/audio-rate.ts
  var ascii = (b, at, s) => {
    for (let i = 0; i < s.length; i++) if (b[at + i] !== s.charCodeAt(i)) return false;
    return true;
  };
  var u32le = (b, at) => b[at] | b[at + 1] << 8 | b[at + 2] << 16 | b[at + 3] << 24;
  function find(b, s, limit) {
    const end = Math.min(b.length - s.length, limit);
    for (let i = 0; i <= end; i++) if (ascii(b, i, s)) return i;
    return -1;
  }
  var MP3_RATES = {
    3: [44100, 48e3, 32e3],
    // MPEG-1
    2: [22050, 24e3, 16e3],
    // MPEG-2
    0: [11025, 12e3, 8e3]
    // MPEG-2.5
  };
  function sniffSampleRate(input) {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (b.length < 16) return null;
    if (ascii(b, 0, "RIFF") && ascii(b, 8, "WAVE")) {
      let at = 12;
      while (at + 8 <= b.length) {
        const size = u32le(b, at + 4);
        if (ascii(b, at, "fmt ")) return u32le(b, at + 12) || null;
        at += 8 + size + (size & 1);
      }
      return null;
    }
    if (ascii(b, 0, "fLaC") && b.length > 21) {
      const s = 8;
      return b[s + 10] << 12 | b[s + 11] << 4 | b[s + 12] >> 4 || null;
    }
    if (ascii(b, 0, "OggS")) {
      const opus = find(b, "OpusHead", 4096);
      if (opus >= 0) return u32le(b, opus + 12) || null;
      const vorbis = find(b, "vorbis", 4096);
      if (vorbis >= 0) return u32le(b, vorbis + 11) || null;
      return null;
    }
    if (ascii(b, 4, "ftyp")) {
      const at = find(b, "mp4a", 1 << 20);
      if (at >= 0 && at + 34 <= b.length) return b[at + 24] << 8 | b[at + 25] || null;
      return null;
    }
    {
      let at = 0;
      if (ascii(b, 0, "ID3") && b.length > 10) {
        at = 10 + (b[6] << 21 | b[7] << 14 | b[8] << 7 | b[9]);
      }
      const end = Math.min(b.length - 4, at + (1 << 16));
      for (let i = at; i <= end; i++) {
        if (b[i] !== 255 || (b[i + 1] & 224) !== 224) continue;
        const ver = b[i + 1] >> 3 & 3;
        const idx = b[i + 2] >> 2 & 3;
        const table = MP3_RATES[ver];
        if (table && idx < 3) return table[idx];
      }
    }
    return null;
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
  async function loadAudioInfo(file) {
    const bytes = await file.arrayBuffer();
    const buffer = await audioCtx().decodeAudioData(bytes.slice(0));
    return { buffer, rate: sniffSampleRate(bytes) ?? buffer.sampleRate };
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

  // src/widgets/tools/audiojoin.ts
  function setup({ $, say, reset }) {
    const listEl = $("#ajList");
    const stats = $("#ajStats");
    const gap = $("#ajGap");
    let items = [];
    function render() {
      listEl.innerHTML = items.map(
        (it, i) => `<div class="tool-list-row"><span class="tool-list-key">${escapeHtml(t("audiojoin.value.nth", { n: i + 1 }))}</span><span class="tool-list-val">${escapeHtml(it.name)} <span class="tool-list-dim">${mmss(it.buffer.duration)}, ${(it.rate / 1e3).toFixed(1)}kHz, ${it.buffer.numberOfChannels === 1 ? t("audiojoin.value.mono") : t("audiojoin.value.stereo")}</span></span></div>`
      ).join("");
      if (!items.length) {
        stats.innerHTML = "";
        return;
      }
      const gapSec = parseInt(gap.value, 10) / 10;
      const total = items.reduce((a, i) => a + i.buffer.duration, 0) + gapSec * Math.max(0, items.length - 1);
      const rates = [...new Set(items.map((i) => i.rate))];
      stats.innerHTML = statCell(t("audiojoin.stat.length"), mmss(total), true) + statCell(t("audiojoin.stat.count"), t("audiojoin.value.count", { n: items.length })) + statCell(
        t("audiojoin.stat.rate"),
        rates.length > 1 ? t("audiojoin.value.matched", {
          kinds: t("audiojoin.value.kinds", { n: rates.length }),
          khz: Math.max(...rates) / 1e3
        }) : `${rates[0] / 1e3}kHz`
      );
    }
    async function add(list) {
      for (const f of list) {
        if (!f.type.startsWith("audio/")) continue;
        try {
          const { buffer, rate } = await loadAudioInfo(f);
          items.push({ name: f.name, buffer, rate });
        } catch {
          say(t("audiojoin.err.one", { name: f.name }), "error");
        }
      }
      render();
      if (items.length) say(t("audiojoin.say.picked", { n: items.length }), "ok");
      Toolbox.trackUse?.("add");
      return items.length > 0;
    }
    function resample(src, rate, ch, ctx) {
      if (src.sampleRate === rate && src.numberOfChannels === ch) return src;
      const len = Math.round(src.duration * rate);
      const out = ctx.createBuffer(ch, len, rate);
      for (let c = 0; c < ch; c++) {
        const from = src.getChannelData(Math.min(c, src.numberOfChannels - 1));
        const to = out.getChannelData(c);
        const ratio = src.sampleRate / rate;
        for (let i = 0; i < len; i++) {
          const pos = i * ratio;
          const i0 = Math.floor(pos);
          const frac = pos - i0;
          to[i] = (from[i0] || 0) * (1 - frac) + (from[i0 + 1] || 0) * frac;
        }
      }
      return out;
    }
    async function join() {
      if (!items.length) return null;
      const rate = Math.max(...items.map((i) => i.buffer.sampleRate));
      const ch = Math.max(...items.map((i) => i.buffer.numberOfChannels));
      const gapLen = Math.round(parseInt(gap.value, 10) / 10 * rate);
      const ctx = audioCtx();
      const parts = [];
      for (let i = 0; i < items.length; i++) {
        say(t("audiojoin.say.matching", { i: i + 1, n: items.length }));
        await new Promise((r) => setTimeout(r, 0));
        parts.push(resample(items[i].buffer, rate, ch, ctx));
      }
      const total = parts.reduce((a, b) => a + b.length, 0) + gapLen * (parts.length - 1);
      const out = ctx.createBuffer(ch, total, rate);
      const fade = $("#ajFade").checked ? Math.floor(rate * 0.02) : 0;
      let off = 0;
      for (let pi = 0; pi < parts.length; pi++) {
        const part = parts[pi];
        say(t("audiojoin.say.joining", { i: pi + 1, n: parts.length }));
        await new Promise((r) => setTimeout(r, 0));
        for (let c = 0; c < ch; c++) {
          const from = part.getChannelData(c);
          const to = out.getChannelData(c);
          for (let i = 0; i < part.length; i++) {
            let v = from[i];
            if (fade) {
              if (i < fade) v *= i / fade;
              else if (i > part.length - fade) v *= (part.length - i) / fade;
            }
            to[off + i] = v;
          }
        }
        off += part.length + (pi < parts.length - 1 ? gapLen : 0);
      }
      return out;
    }
    gap.addEventListener("input", () => {
      $("#ajGapVal").textContent = (parseInt(gap.value, 10) / 10).toFixed(1) + t("audiojoin.unit.sec");
      render();
    });
    $("#ajClear").onclick = () => {
      items = [];
      render();
      reset();
      say(t("audiojoin.say.cleared"));
    };
    return {
      load: add,
      async run() {
        try {
          const out = await join();
          if (!out) {
            say(t("audiojoin.err.noFile"), "error");
            return null;
          }
          const format = $("#ajFormat").value;
          say(format === "mp3" ? t("audiojoin.say.encoding") : t("audiojoin.say.saving"));
          const blob = await encodeAudio(out, format);
          attachAudio($("#ajResult"), blob);
          say(t("audiojoin.say.done", { len: mmss(out.duration), size: fileSize(blob.size) }), "ok");
          Toolbox.trackUse?.("join");
          return { blob, name: t("audiojoin.file.name") + format };
        } catch (err) {
          say(t("audiojoin.err.join") + err.message, "error");
          return null;
        }
      }
    };
  }
  defineTool({
    id: "audiojoin",
    namespace: "audiojoin",
    tabLabel: () => t("audiojoin.tab", void 0, "\uC774\uC5B4\uBD99\uC774\uAE30"),
    ids: { drop: "ajDrop", file: "ajFile", status: "ajStatus", run: "ajRun", save: "ajSave" },
    accept: "audio/*",
    multiple: true,
    accumulate: true,
    dropLabel: () => t("audiojoin.drop"),
    dropHint: () => t("audiojoin.status.idle"),
    runLabel: () => t("audiojoin.btn.run"),
    saveLabel: () => t("audiojoin.btn.save"),
    actions: () => `<button class="btn btn-ghost" id="ajClear">${escapeHtml(t("audiojoin.btn.clear"))}</button>`,
    body: () => `
    <div class="tool-list" id="ajList"></div>
    <div class="field-group">
      <div class="tool-sublabel">${escapeHtml(t("audiojoin.label.gap"))} <span id="ajGapVal" class="range-value">${escapeHtml(t("audiojoin.value.gap"))}</span></div>
      <input type="range" id="ajGap" aria-label="${escapeHtml(t("audiojoin.label.gap"))}" min="0" max="30" value="0">
      <div class="tool-chips">
        <label class="tool-chip"><input type="checkbox" id="ajFade" checked> ${escapeHtml(t("audiojoin.opt.fade"))}</label>
        <select id="ajFormat" aria-label="${escapeHtml(t("audiojoin.label.format"))}"><option value="mp3">${escapeHtml(t("audiojoin.format.mp3"))}</option><option value="wav">${escapeHtml(t("audiojoin.format.wav"))}</option></select>
      </div>
    </div>
    <div class="cc-stats" id="ajStats"></div>`,
    result: () => `<audio id="ajResult" controls style="width:100%"></audio>`,
    setup
  });
})();
