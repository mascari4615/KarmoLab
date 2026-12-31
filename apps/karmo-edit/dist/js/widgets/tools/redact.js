"use strict";
(() => {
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
  function fileSize(n) {
    if (n >= 1048576) return `${(n / 1048576).toFixed(2)}MB`;
    if (n >= 1024) return `${(n / 1024).toFixed(0)}KB`;
    return `${n}B`;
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

  // src/widgets/tools/redact.ts
  function setup({ $, say, publish }) {
    const canvas = $("#rdCanvas");
    const stats = $("#rdStats");
    const undoBtn = $("#rdUndo");
    const resetBtn = $("#rdReset");
    let img = null;
    let boxes = [];
    let mode = "fill";
    let dragStart = null;
    let dragNow = null;
    let caret = null;
    let sourceName = t("redact.file.fallback");
    function applyBox(ctx, b) {
      if (b.w < 1 || b.h < 1) return;
      if (mode === "fill") {
        ctx.fillStyle = "#000000";
        ctx.fillRect(b.x, b.y, b.w, b.h);
        return;
      }
      const block = parseInt($("#rdBlock").value, 10);
      const data = ctx.getImageData(b.x, b.y, b.w, b.h);
      const d = data.data;
      for (let by = 0; by < b.h; by += block) {
        for (let bx = 0; bx < b.w; bx += block) {
          let r = 0, g = 0, bl = 0, n = 0;
          const maxY = Math.min(by + block, b.h);
          const maxX = Math.min(bx + block, b.w);
          for (let y = by; y < maxY; y++) {
            for (let x = bx; x < maxX; x++) {
              const i = (y * b.w + x) * 4;
              r += d[i];
              g += d[i + 1];
              bl += d[i + 2];
              n++;
            }
          }
          r = Math.round(r / n);
          g = Math.round(g / n);
          bl = Math.round(bl / n);
          for (let y = by; y < maxY; y++) {
            for (let x = bx; x < maxX; x++) {
              const i = (y * b.w + x) * 4;
              d[i] = r;
              d[i + 1] = g;
              d[i + 2] = bl;
            }
          }
        }
      }
      ctx.putImageData(data, b.x, b.y);
    }
    function redraw() {
      if (!img) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      for (const b of boxes) applyBox(ctx, b);
      if (dragStart && dragNow) {
        ctx.save();
        ctx.strokeStyle = "#f8f5ec";
        ctx.lineWidth = Math.max(2, canvas.width / 400);
        ctx.setLineDash([canvas.width / 80, canvas.width / 80]);
        ctx.strokeRect(
          Math.min(dragStart.x, dragNow.x),
          Math.min(dragStart.y, dragNow.y),
          Math.abs(dragNow.x - dragStart.x),
          Math.abs(dragNow.y - dragStart.y)
        );
        ctx.restore();
      }
      if (caret) {
        ctx.save();
        ctx.strokeStyle = "#f8f5ec";
        ctx.lineWidth = Math.max(2, canvas.width / 400);
        ctx.setLineDash([canvas.width / 60, canvas.width / 120]);
        ctx.strokeRect(caret.x, caret.y, caret.w, caret.h);
        ctx.restore();
      }
      const covered = boxes.reduce((s, b) => s + b.w * b.h, 0);
      const pct = canvas.width * canvas.height ? covered / (canvas.width * canvas.height) * 100 : 0;
      stats.innerHTML = statCell(t("redact.stat.boxes"), t("redact.value.boxes", { n: boxes.length }), true) + statCell(t("redact.stat.size"), `${canvas.width}\xD7${canvas.height}`) + statCell(
        t("redact.stat.area"),
        `${pct < 0.1 && covered > 0 ? t("redact.value.tiny") : pct.toFixed(1)}%`
      );
      undoBtn.disabled = boxes.length === 0;
      resetBtn.disabled = boxes.length === 0;
      publish(null);
    }
    function toImage(e) {
      const r = canvas.getBoundingClientRect();
      const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(v)));
      return {
        x: clamp((e.clientX - r.left) / r.width * canvas.width, canvas.width),
        y: clamp((e.clientY - r.top) / r.height * canvas.height, canvas.height)
      };
    }
    async function load(files) {
      const file = files[0];
      let im;
      try {
        im = await loadImage(file);
      } catch {
        say(t("redact.err.open"), "error");
        return false;
      }
      img = im;
      boxes = [];
      canvas.width = im.naturalWidth;
      canvas.height = im.naturalHeight;
      sourceName = (file.name || t("redact.file.fallback")).replace(/\.[^.]+$/, "");
      redraw();
      say(t("redact.say.loaded"), "ok");
      return true;
    }
    canvas.addEventListener("pointerdown", (e) => {
      if (!img) return;
      canvas.setPointerCapture(e.pointerId);
      dragStart = toImage(e);
      dragNow = dragStart;
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!dragStart) return;
      dragNow = toImage(e);
      redraw();
    });
    canvas.addEventListener("pointerup", () => {
      if (!dragStart || !dragNow) return;
      const b = {
        x: Math.min(dragStart.x, dragNow.x),
        y: Math.min(dragStart.y, dragNow.y),
        w: Math.abs(dragNow.x - dragStart.x),
        h: Math.abs(dragNow.y - dragStart.y)
      };
      dragStart = null;
      dragNow = null;
      if (b.w < 3 || b.h < 3) {
        redraw();
        say(t("redact.err.tooSmall"), "error");
        return;
      }
      boxes.push(b);
      redraw();
      say(t("redact.say.added", { n: boxes.length }), "ok");
    });
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", t("redact.kb.label"));
    canvas.addEventListener("keydown", (e) => {
      if (!img) return;
      const step = e.shiftKey ? 1 : 1;
      const unit = Math.max(4, Math.round(canvas.width / 50)) * step;
      if (!caret && /^(Arrow|Enter)/.test(e.key)) {
        caret = { x: Math.round(canvas.width / 4), y: Math.round(canvas.height / 4), w: unit * 3, h: unit * 2 };
        e.preventDefault();
        redraw();
        say(t("redact.kb.moved", { x: caret.x, y: caret.y, w: caret.w, h: caret.h }));
        return;
      }
      if (!caret) return;
      const clampBox = () => {
        if (!caret) return;
        caret.w = Math.max(4, Math.min(caret.w, canvas.width));
        caret.h = Math.max(4, Math.min(caret.h, canvas.height));
        caret.x = Math.max(0, Math.min(caret.x, canvas.width - caret.w));
        caret.y = Math.max(0, Math.min(caret.y, canvas.height - caret.h));
      };
      switch (e.key) {
        case "ArrowLeft":
          if (e.shiftKey) caret.w -= unit;
          else caret.x -= unit;
          break;
        case "ArrowRight":
          if (e.shiftKey) caret.w += unit;
          else caret.x += unit;
          break;
        case "ArrowUp":
          if (e.shiftKey) caret.h -= unit;
          else caret.y -= unit;
          break;
        case "ArrowDown":
          if (e.shiftKey) caret.h += unit;
          else caret.y += unit;
          break;
        case "Enter": {
          boxes.push({ ...caret });
          caret = null;
          e.preventDefault();
          redraw();
          say(t("redact.say.added", { n: boxes.length }), "ok");
          return;
        }
        case "Backspace": {
          if (boxes.length > 0) boxes.pop();
          e.preventDefault();
          redraw();
          say(boxes.length ? t("redact.say.left", { n: boxes.length }) : t("redact.say.empty"), "ok");
          return;
        }
        case "Escape": {
          caret = null;
          e.preventDefault();
          redraw();
          return;
        }
        default:
          return;
      }
      clampBox();
      e.preventDefault();
      redraw();
      say(t("redact.kb.moved", { x: caret.x, y: caret.y, w: caret.w, h: caret.h }));
    });
    const setMode = (next) => {
      mode = next;
      $("#rdModeFill").classList.toggle("active", next === "fill");
      $("#rdModePixel").classList.toggle("active", next === "pixel");
      $("#rdPixelWrap").style.display = next === "pixel" ? "" : "none";
      redraw();
      if (next === "pixel") {
        say(t("redact.say.pixel"), "error");
      } else say(t("redact.say.fill"), "ok");
    };
    $("#rdModeFill").onclick = () => setMode("fill");
    $("#rdModePixel").onclick = () => setMode("pixel");
    $("#rdBlock").addEventListener("input", () => {
      $("#rdBlockVal").textContent = $("#rdBlock").value + "px";
      redraw();
    });
    undoBtn.onclick = () => {
      boxes.pop();
      redraw();
      say(boxes.length ? t("redact.say.left", { n: boxes.length }) : t("redact.say.empty"), "ok");
    };
    resetBtn.onclick = () => {
      boxes = [];
      redraw();
      say(t("redact.say.reset"), "ok");
    };
    return {
      load,
      async run() {
        caret = null;
        dragStart = null;
        dragNow = null;
        redraw();
        try {
          const blob = await encode(canvas, "png");
          attachImage($("#rdResult"), blob);
          say(t("redact.say.done", { size: fileSize(blob.size) }), "ok");
          Toolbox.trackUse?.("save");
          return { blob, name: sourceName + t("redact.file.suffix") + ".png", savedMessage: t("redact.say.saved", { size: fileSize(blob.size) }) };
        } catch {
          say(t("redact.err.render"), "error");
          return null;
        }
      }
    };
  }
  defineTool({
    id: "redact",
    namespace: "redact",
    tabLabel: () => t("redact.tab", void 0, "\uAC00\uB9AC\uAE30"),
    ids: { drop: "rdDrop", file: "rdFile", status: "rdStatus", run: "rdRun", save: "rdSave" },
    accept: "image/*",
    dropLabel: () => t("redact.drop"),
    dropHint: () => t("redact.status.idle"),
    runLabel: () => t("redact.btn.run"),
    saveLabel: () => t("redact.btn.save"),
    actions: () => `
  <button class="btn btn-ghost" id="rdUndo" disabled>${escapeHtml(t("redact.btn.undo"))}</button>
  <button class="btn btn-ghost" id="rdReset" disabled>${escapeHtml(t("redact.btn.reset"))}</button>`,
    body: () => `
    <div class="field-group" id="rdControls">
  <div class="tool-chips">
    <button type="button" class="tool-chip active" id="rdModeFill">${escapeHtml(t("redact.mode.fill"))}</button>
    <button type="button" class="tool-chip" id="rdModePixel">${escapeHtml(t("redact.mode.pixel"))}</button>
  </div>
  <div id="rdPixelWrap" style="display:none;">
    <div class="tool-sublabel">${escapeHtml(t("redact.label.block"))} <span id="rdBlockVal" class="range-value">16px</span></div>
    <input type="range" id="rdBlock" aria-label="${escapeHtml(t("redact.label.block"))}" min="6" max="48" value="16">
  </div>
    </div>
    <div id="rdStage">
  <div class="tool-sublabel">${escapeHtml(t("redact.label.stage"))}</div>
  <canvas id="rdCanvas" style="max-width:100%; border-radius:var(--radius-xl); display:block; cursor:crosshair; border:1px solid var(--border); touch-action:none;"></canvas>
    </div>
    <div class="cc-stats" id="rdStats"></div>`,
    result: () => `<img id="rdResult" alt="" style="max-width:100%; border-radius:var(--radius-lg);">`,
    setup
  });
})();
