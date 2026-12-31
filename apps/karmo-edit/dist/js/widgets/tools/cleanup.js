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

  // src/lib/inpaint.ts
  if (typeof document !== "undefined") void loadNamespace("aicutout");
  function inpaint(rgba, hole, width, height, rounds = 64) {
    const out = new Uint8ClampedArray(rgba.length);
    out.set(rgba);
    const todo = new Uint8Array(hole.length);
    todo.set(hole);
    for (let round = 0; round < rounds; round++) {
      const filled = [];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x;
          if (todo[i] === 0) continue;
          let r = 0;
          let g = 0;
          let b = 0;
          let n = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
              const j = ny * width + nx;
              if (todo[j] !== 0) continue;
              r += out[j * 4];
              g += out[j * 4 + 1];
              b += out[j * 4 + 2];
              n++;
            }
          }
          if (n === 0) continue;
          filled.push({ i, r: r / n, g: g / n, b: b / n });
        }
      }
      if (filled.length === 0) break;
      for (const f of filled) {
        out[f.i * 4] = f.r;
        out[f.i * 4 + 1] = f.g;
        out[f.i * 4 + 2] = f.b;
        out[f.i * 4 + 3] = 255;
        todo[f.i] = 0;
      }
    }
    return out;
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

  // src/widgets/tools/cleanup.ts
  function setup({ $, say }) {
    const canvas = $("#cuCanvas");
    let image;
    let previous;
    let painted;
    const caret = { x: 0, y: 0, shown: false };
    let drawing = false;
    const brush = () => Number($("#cuBrush").value);
    function repaint() {
      if (image === void 0 || painted === void 0) return;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx === null) return;
      ctx.putImageData(image, 0, 0);
      const overlay = ctx.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < painted.length; i++) {
        if (painted[i] === 0) continue;
        overlay.data[i * 4] = Math.min(255, overlay.data[i * 4] * 0.4 + 255 * 0.6);
        overlay.data[i * 4 + 1] *= 0.4;
        overlay.data[i * 4 + 2] *= 0.4;
      }
      ctx.putImageData(overlay, 0, 0);
      if (caret.shown) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(caret.x, caret.y, brush() / 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "#000000";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(caret.x, caret.y, brush() / 2 + 1, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    function paintAt(cx, cy) {
      if (painted === void 0 || image === void 0) return;
      const r = brush() / 2;
      const x0 = Math.max(0, Math.floor(cx - r));
      const x1 = Math.min(image.width - 1, Math.ceil(cx + r));
      const y0 = Math.max(0, Math.floor(cy - r));
      const y1 = Math.min(image.height - 1, Math.ceil(cy + r));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          const dy = y - cy;
          if (dx * dx + dy * dy <= r * r) painted[y * image.width + x] = 1;
        }
      }
    }
    function toImage(event) {
      const box = canvas.getBoundingClientRect();
      return {
        x: (event.clientX - box.left) / box.width * canvas.width,
        y: (event.clientY - box.top) / box.height * canvas.height
      };
    }
    function paintedCount() {
      if (painted === void 0) return 0;
      let n = 0;
      for (let i = 0; i < painted.length; i++) n += painted[i];
      return n;
    }
    canvas.addEventListener("pointerdown", (event) => {
      if (image === void 0) return;
      drawing = true;
      canvas.setPointerCapture(event.pointerId);
      const p = toImage(event);
      caret.x = p.x;
      caret.y = p.y;
      paintAt(p.x, p.y);
      repaint();
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!drawing || image === void 0) return;
      const p = toImage(event);
      caret.x = p.x;
      caret.y = p.y;
      paintAt(p.x, p.y);
      repaint();
    });
    const stop = (event) => {
      if (!drawing) return;
      drawing = false;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      say(t("cleanup.status.painted", { n: paintedCount() }));
    };
    canvas.addEventListener("pointerup", stop);
    canvas.addEventListener("pointercancel", stop);
    canvas.addEventListener("focus", () => {
      if (image === void 0) return;
      caret.shown = true;
      repaint();
      say(t("cleanup.status.keys"));
    });
    canvas.addEventListener("blur", () => {
      caret.shown = false;
      repaint();
    });
    canvas.addEventListener("keydown", (event) => {
      if (image === void 0) return;
      const step = event.shiftKey ? Math.max(8, Math.round(brush())) : Math.max(1, Math.round(brush() / 4));
      let handled = true;
      switch (event.key) {
        case "ArrowLeft":
          caret.x = Math.max(0, caret.x - step);
          break;
        case "ArrowRight":
          caret.x = Math.min(canvas.width, caret.x + step);
          break;
        case "ArrowUp":
          caret.y = Math.max(0, caret.y - step);
          break;
        case "ArrowDown":
          caret.y = Math.min(canvas.height, caret.y + step);
          break;
        case "Home":
          caret.x = 0;
          break;
        case "End":
          caret.x = canvas.width;
          break;
        case " ":
        case "Enter":
          paintAt(caret.x, caret.y);
          say(t("cleanup.status.painted", { n: paintedCount() }));
          break;
        case "+":
        case "=":
          $("#cuBrush").value = String(Math.min(120, brush() + 4));
          $("#cuBrushVal").textContent = String(brush());
          break;
        case "-":
          $("#cuBrush").value = String(Math.max(4, brush() - 4));
          $("#cuBrushVal").textContent = String(brush());
          break;
        default:
          handled = false;
      }
      if (handled) {
        event.preventDefault();
        repaint();
      }
    });
    $("#cuBrush").addEventListener("input", () => {
      $("#cuBrushVal").textContent = String(brush());
      repaint();
    });
    $("#cuRounds").addEventListener("input", () => {
      $("#cuRoundsVal").textContent = $("#cuRounds").value;
    });
    function result() {
      return {
        name: "cleaned.png",
        savedMessage: t("cleanup.status.saved"),
        blob: () => {
          const plate = document.createElement("canvas");
          plate.width = canvas.width;
          plate.height = canvas.height;
          plate.getContext("2d")?.putImageData(image, 0, 0);
          return encode(plate, "png");
        }
      };
    }
    function load(files) {
      say(t("cleanup.status.reading"));
      return loadImage(files[0]).then((img) => {
        const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx === null) return false;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        painted = new Uint8Array(canvas.width * canvas.height);
        previous = void 0;
        caret.x = canvas.width / 2;
        caret.y = canvas.height / 2;
        repaint();
        say(t("cleanup.status.ready"), "ok");
        return true;
      }).catch(() => {
        say(t("cleanup.status.badImage"), "error");
        return false;
      });
    }
    async function run() {
      if (image === void 0 || painted === void 0) return null;
      const n = paintedCount();
      if (n === 0) {
        say(t("cleanup.status.nothingPainted"), "error");
        return previous ? result() : null;
      }
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx === null) return null;
      previous = ctx.createImageData(image.width, image.height);
      previous.data.set(image.data);
      const rounds = Number($("#cuRounds").value);
      const out = inpaint(image.data, painted, image.width, image.height, rounds);
      const next = ctx.createImageData(image.width, image.height);
      next.data.set(out);
      image = next;
      painted = new Uint8Array(canvas.width * canvas.height);
      repaint();
      say(t("cleanup.status.done", { n }), "ok");
      return result();
    }
    $("#cuClear").onclick = () => {
      if (image === void 0) return;
      painted = new Uint8Array(canvas.width * canvas.height);
      repaint();
      say(t("cleanup.status.cleared"));
    };
    $("#cuUndo").onclick = () => {
      if (previous === void 0) {
        say(t("cleanup.status.nothingToUndo"));
        return;
      }
      image = previous;
      previous = void 0;
      painted = new Uint8Array(canvas.width * canvas.height);
      repaint();
      say(t("cleanup.status.undone"));
    };
    return { load, run };
  }
  defineTool({
    id: "cleanup",
    namespace: "cleanup",
    tabLabel: () => t("cleanup.tab", void 0, "\uC9C0\uC6B0\uAC1C"),
    ids: { drop: "cuDrop", file: "cuFile", status: "cuStatus", run: "cuRun", save: "cuSave" },
    accept: "image/*",
    dropLabel: () => t("cleanup.label.file"),
    dropHint: () => t("cleanup.status.idle"),
    runLabel: () => t("cleanup.btn.run"),
    saveLabel: () => t("cleanup.btn.save"),
    actions: () => `
    <button class="btn btn-ghost" id="cuClear">${escapeHtml(t("cleanup.btn.clear"))}</button>
    <button class="btn btn-ghost" id="cuUndo">${escapeHtml(t("cleanup.btn.undo"))}</button>`,
    body: () => `
    <div class="tool-grid-2">
      <div>
        <div class="tool-sublabel">${escapeHtml(t("cleanup.label.brush"))} <span id="cuBrushVal" class="range-value">24</span></div>
        <input type="range" id="cuBrush" name="brush" aria-label="${escapeHtml(t("cleanup.label.brush"))}" min="4" max="120" value="24">
      </div>
      <div>
        <div class="tool-sublabel">${escapeHtml(t("cleanup.label.rounds"))} <span id="cuRoundsVal" class="range-value">64</span></div>
        <input type="range" id="cuRounds" name="rounds" aria-label="${escapeHtml(t("cleanup.label.rounds"))}" min="8" max="256" value="64">
      </div>
    </div>
    <div style="border-radius:var(--radius-xl); padding:8px; overflow:auto; background:var(--bg-tertiary);">
      <canvas id="cuCanvas" tabindex="0" role="application"
              aria-label="${escapeHtml(t("cleanup.aria.canvas"))}"
              style="max-width:100%; display:block; margin:0 auto; touch-action:none; cursor:crosshair;"></canvas>
    </div>
    <p class="tool-hint">${escapeHtml(t("cleanup.note.keys"))}</p>
    <p class="tool-hint tool-note">${escapeHtml(t("cleanup.note.limits"))}</p>`,
    result: () => "",
    setup
  });
})();
