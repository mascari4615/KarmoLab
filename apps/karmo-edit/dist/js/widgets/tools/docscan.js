"use strict";
(() => {
  // ../karmolab/src/core/docscan.ts
  function solve(matrix, rhs) {
    const n = rhs.length;
    const a = matrix.map((row, i) => [...row, rhs[i]]);
    for (let col = 0; col < n; col++) {
      let pivot = col;
      for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
      if (Math.abs(a[pivot][col]) < 1e-9) throw new Error("\uB124 \uC810\uC774 \uD55C \uC904\uC5D0 \uAC00\uAE5D\uC2B5\uB2C8\uB2E4 (\uBAA8\uC11C\uB9AC\uB97C \uB2E4\uC2DC \uC7A1\uC73C\uC138\uC694)");
      const swap = a[col];
      a[col] = a[pivot];
      a[pivot] = swap;
      for (let row = 0; row < n; row++) {
        if (row === col) continue;
        const factor = a[row][col] / a[col][col];
        for (let k = col; k <= n; k++) a[row][k] -= factor * a[col][k];
      }
    }
    return a.map((row, i) => row[n] / row[i]);
  }
  function homography(corners, width, height) {
    const dst = [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height }
    ];
    const rows = [];
    const rhs = [];
    for (let i = 0; i < 4; i++) {
      const s = dst[i];
      const d = corners[i];
      rows.push([s.x, s.y, 1, 0, 0, 0, -s.x * d.x, -s.y * d.x]);
      rhs.push(d.x);
      rows.push([0, 0, 0, s.x, s.y, 1, -s.x * d.y, -s.y * d.y]);
      rhs.push(d.y);
    }
    const h = solve(rows, rhs);
    return [...h, 1];
  }
  function guessSize(corners) {
    const len = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const width = Math.round(Math.max(len(corners[0], corners[1]), len(corners[3], corners[2])));
    const height = Math.round(Math.max(len(corners[0], corners[3]), len(corners[1], corners[2])));
    return { width: Math.max(16, width), height: Math.max(16, height) };
  }
  function warp(pixels, srcW, srcH, corners, outW, outH) {
    const h = homography(corners, outW, outH);
    const out = new Uint8ClampedArray(outW * outH * 4);
    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        const denominator = h[6] * x + h[7] * y + h[8];
        const sx = (h[0] * x + h[1] * y + h[2]) / denominator;
        const sy = (h[3] * x + h[4] * y + h[5]) / denominator;
        const at = (y * outW + x) * 4;
        if (sx < 0 || sy < 0 || sx >= srcW - 1 || sy >= srcH - 1) {
          out[at] = 255;
          out[at + 1] = 255;
          out[at + 2] = 255;
          out[at + 3] = 255;
          continue;
        }
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const fx = sx - x0;
        const fy = sy - y0;
        for (let c = 0; c < 3; c++) {
          const p00 = pixels[(y0 * srcW + x0) * 4 + c];
          const p10 = pixels[(y0 * srcW + x0 + 1) * 4 + c];
          const p01 = pixels[((y0 + 1) * srcW + x0) * 4 + c];
          const p11 = pixels[((y0 + 1) * srcW + x0 + 1) * 4 + c];
          out[at + c] = Math.round(p00 * (1 - fx) * (1 - fy) + p10 * fx * (1 - fy) + p01 * (1 - fx) * fy + p11 * fx * fy);
        }
        out[at + 3] = 255;
      }
    }
    return out;
  }
  function enhance(pixels, width, height, look, strength = 12) {
    const out = new Uint8ClampedArray(pixels);
    if (look === "color") return out;
    const gray = new Float32Array(width * height);
    for (let i = 0; i < gray.length; i++) {
      const at = i * 4;
      gray[i] = 0.299 * pixels[at] + 0.587 * pixels[at + 1] + 0.114 * pixels[at + 2];
    }
    if (look === "gray") {
      for (let i = 0; i < gray.length; i++) {
        const at = i * 4;
        const v = Math.round(gray[i]);
        out[at] = v;
        out[at + 1] = v;
        out[at + 2] = v;
      }
      return out;
    }
    const radius = Math.max(4, Math.round(Math.min(width, height) / 40));
    const sums = new Float64Array((width + 1) * (height + 1));
    for (let y = 0; y < height; y++) {
      let rowSum = 0;
      for (let x = 0; x < width; x++) {
        rowSum += gray[y * width + x];
        sums[(y + 1) * (width + 1) + (x + 1)] = sums[y * (width + 1) + (x + 1)] + rowSum;
      }
    }
    const areaMean = (x0, y0, x1, y1) => {
      const a = sums[y0 * (width + 1) + x0];
      const b = sums[y0 * (width + 1) + x1];
      const c = sums[y1 * (width + 1) + x0];
      const d = sums[y1 * (width + 1) + x1];
      const n = Math.max(1, (x1 - x0) * (y1 - y0));
      return (d - b - c + a) / n;
    };
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const x0 = Math.max(0, x - radius);
        const y0 = Math.max(0, y - radius);
        const x1 = Math.min(width, x + radius);
        const y1 = Math.min(height, y + radius);
        const mean = areaMean(x0, y0, x1, y1);
        const value = gray[y * width + x] < mean - strength ? 0 : 255;
        const at = (y * width + x) * 4;
        out[at] = value;
        out[at + 1] = value;
        out[at + 2] = value;
      }
    }
    return out;
  }
  function fitA4(width, height) {
    const landscape = width > height;
    const pageW = landscape ? 297 : 210;
    const pageH = landscape ? 210 : 297;
    const margin = 10;
    const scale = Math.min((pageW - margin * 2) / width, (pageH - margin * 2) / height);
    return { widthMm: Math.round(width * scale), heightMm: Math.round(height * scale), landscape };
  }

  // ../karmolab/src/widgets/tools/shared/text.ts
  function escapeHtml(v) {
    return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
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

  // ../karmolab/src/widgets/tools/shared/pdf.ts
  var pdflibCache = null;
  async function loadPdfLib() {
    if (pdflibCache) return pdflibCache;
    await Toolbox.ensureScript?.("vendor/pdf-lib.min");
    const lib = window.PDFLib;
    if (!lib) throw new Error("pdf-lib-missing");
    pdflibCache = lib;
    return lib;
  }
  function pdfBlob(bytes) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return new Blob([copy], { type: "application/pdf" });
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

  // src/widgets/tools/docscan.ts
  function setup({ $, say, publish }) {
    const pick = $("#dsPick");
    const out = $("#dsOut");
    let photo;
    let source;
    let corners;
    let dragging = -1;
    function defaultCorners(w, h) {
      const inset = 0.08;
      return [
        { x: w * inset, y: h * inset },
        { x: w * (1 - inset), y: h * inset },
        { x: w * (1 - inset), y: h * (1 - inset) },
        { x: w * inset, y: h * (1 - inset) }
      ];
    }
    function paintPick() {
      if (photo === void 0 || corners === void 0) return;
      const ctx = pick.getContext("2d");
      if (ctx === null) return;
      ctx.drawImage(photo, 0, 0, pick.width, pick.height);
      ctx.save();
      ctx.shadowColor = "rgba(13,14,17,.8)";
      ctx.shadowBlur = 5;
      ctx.strokeStyle = "#f8f5ec";
      ctx.lineWidth = 2;
      ctx.beginPath();
      corners.forEach((c, i) => i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y));
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = "#f8f5ec";
      for (const c of corners) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    function render() {
      if (source === void 0 || corners === void 0) return;
      const size = guessSize(corners);
      const scale = source.width / pick.width;
      const real = corners.map((c) => ({ x: c.x * scale, y: c.y * scale }));
      const width = Math.round(size.width * scale);
      const height = Math.round(size.height * scale);
      const flat = warp(source.data, source.width, source.height, real, width, height);
      const looked = enhance(flat, width, height, $("#dsLook").value);
      out.width = width;
      out.height = height;
      out.style.width = Math.min(360, width) + "px";
      const ctx = out.getContext("2d");
      if (ctx === null) return;
      const image = ctx.createImageData(width, height);
      image.data.set(looked);
      ctx.putImageData(image, 0, 0);
      paintPick();
      say(t("docscan.status.ready", { w: width, h: height }), "ok");
      publish({
        name: "scan.png",
        savedMessage: t("docscan.status.savedPng"),
        blob: () => new Promise((resolve, reject) => {
          out.toBlob((blob) => blob ? resolve(blob) : reject(new Error(t("docscan.err.png"))), "image/png");
        })
      });
    }
    function load(files) {
      const url = URL.createObjectURL(files[0]);
      const image = new Image();
      return new Promise((resolve) => {
        image.onload = () => {
          URL.revokeObjectURL(url);
          photo = image;
          const view = Math.min(1, 420 / Math.max(image.width, image.height));
          pick.width = Math.round(image.width * view);
          pick.height = Math.round(image.height * view);
          const tmp = document.createElement("canvas");
          tmp.width = Math.min(image.width, 2e3);
          tmp.height = Math.round(tmp.width / image.width * image.height);
          const tctx = tmp.getContext("2d", { willReadFrequently: true });
          if (tctx === null) {
            resolve(false);
            return;
          }
          tctx.drawImage(image, 0, 0, tmp.width, tmp.height);
          source = tctx.getImageData(0, 0, tmp.width, tmp.height);
          corners = defaultCorners(pick.width, pick.height);
          render();
          resolve(true);
        };
        image.onerror = () => {
          say(t("docscan.status.badImage"), "error");
          resolve(false);
        };
        image.src = url;
      });
    }
    pick.addEventListener("pointerdown", (event) => {
      if (corners === void 0) return;
      const box = pick.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width * pick.width;
      const y = (event.clientY - box.top) / box.height * pick.height;
      let best = 0;
      let bestDist = Infinity;
      corners.forEach((c, i) => {
        const d = Math.hypot(c.x - x, c.y - y);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      });
      dragging = best;
      pick.setPointerCapture(event.pointerId);
    });
    pick.addEventListener("pointermove", (event) => {
      if (dragging < 0 || corners === void 0) return;
      const box = pick.getBoundingClientRect();
      corners[dragging] = {
        x: Math.max(0, Math.min(pick.width, (event.clientX - box.left) / box.width * pick.width)),
        y: Math.max(0, Math.min(pick.height, (event.clientY - box.top) / box.height * pick.height))
      };
      paintPick();
    });
    pick.addEventListener("pointerup", (event) => {
      if (dragging < 0) return;
      dragging = -1;
      pick.releasePointerCapture(event.pointerId);
      render();
    });
    let pickedEar = 0;
    pick.tabIndex = 0;
    pick.setAttribute("role", "application");
    pick.setAttribute("aria-label", t("docscan.a11y.pick"));
    pick.addEventListener("keydown", (event) => {
      if (corners === void 0) return;
      if (event.key >= "1" && event.key <= "4") {
        pickedEar = Number(event.key) - 1;
        event.preventDefault();
        paintPick();
        return;
      }
      const step = (event.shiftKey ? 10 : 2) * (pick.width / 600);
      let dx = 0;
      let dy = 0;
      if (event.key === "ArrowLeft") dx = -step;
      else if (event.key === "ArrowRight") dx = step;
      else if (event.key === "ArrowUp") dy = -step;
      else if (event.key === "ArrowDown") dy = step;
      else return;
      event.preventDefault();
      const c = corners[pickedEar];
      corners[pickedEar] = {
        x: Math.max(0, Math.min(pick.width, c.x + dx)),
        y: Math.max(0, Math.min(pick.height, c.y + dy))
      };
      paintPick();
      render();
    });
    $("#dsLook").addEventListener("change", render);
    $("#dsReset").onclick = () => {
      if (photo === void 0) return;
      corners = defaultCorners(pick.width, pick.height);
      render();
    };
    $("#dsPdf").onclick = async () => {
      if (source === void 0) return;
      say(t("docscan.status.pdf"));
      try {
        const library = await loadPdfLib();
        if (library === null) throw new Error(t("docscan.err.pdfLib"));
        const blob = await new Promise((resolve) => out.toBlob(resolve, "image/png"));
        if (blob === null) throw new Error(t("docscan.err.png"));
        const doc = await library.PDFDocument.create();
        const png = await doc.embedPng(await blob.arrayBuffer());
        const fit = fitA4(out.width, out.height);
        const pageW = fit.landscape ? 842 : 595;
        const pageH = fit.landscape ? 595 : 842;
        const page = doc.addPage([pageW, pageH]);
        const mmToPt = (mm) => mm / 25.4 * 72;
        const w = mmToPt(fit.widthMm);
        const h = mmToPt(fit.heightMm);
        page.drawImage(png, { x: (pageW - w) / 2, y: (pageH - h) / 2, width: w, height: h });
        const pdf = pdfBlob(await doc.save());
        download(pdf, "scan.pdf");
        say(t("docscan.status.savedPdf"), "ok");
        Toolbox.offerResult?.({ blob: pdf, name: "scan.pdf", from: "docscan" });
      } catch (e) {
        say(String(e.message), "error");
      }
    };
    return { load };
  }
  defineTool({
    id: "docscan",
    namespace: "docscan",
    tabLabel: () => t("docscan.tab", void 0, "\uC2A4\uCE94"),
    ids: { drop: "dsDrop", file: "dsFile", status: "dsStatus", save: "dsPng" },
    accept: "image/*",
    live: true,
    dropLabel: () => t("docscan.label.file"),
    dropHint: () => t("docscan.status.idle"),
    saveLabel: () => t("docscan.btn.png"),
    resultActions: () => `<button class="btn btn-ghost" id="dsPdf">${escapeHtml(t("docscan.btn.pdf"))}</button>`,
    body: () => `
    <div class="tool-chips">
    <div>
      <label class="field-label" for="dsLook">${escapeHtml(t("docscan.label.look"))}</label>
      <select id="dsLook" name="look" aria-label="${escapeHtml(t("docscan.label.look"))}">
        <option value="scan">${escapeHtml(t("docscan.look.scan"))}</option>
        <option value="gray">${escapeHtml(t("docscan.look.gray"))}</option>
        <option value="color">${escapeHtml(t("docscan.look.color"))}</option>
      </select>
    </div>
    <button class="btn btn-ghost" id="dsReset">${escapeHtml(t("docscan.btn.reset"))}</button>
    </div>
    <div style="display:flex; gap:16px; flex-wrap:wrap;">
      <div>
        <div class="tool-sublabel">${escapeHtml(t("docscan.label.pick"))}</div>
        <canvas id="dsPick" style="border-radius:var(--radius-lg); border:1px solid var(--border); touch-action:none; cursor:crosshair; max-width:100%;"></canvas>
      </div>
      <div>
        <div class="tool-sublabel">${escapeHtml(t("docscan.label.result"))}</div>
        <canvas id="dsOut" style="border-radius:var(--radius-lg); border:1px solid var(--border); max-width:100%;"></canvas>
      </div>
    </div>
    <p class="tool-hint">${escapeHtml(t("docscan.note.manual"))}</p>`,
    result: () => "",
    setup
  });
})();
