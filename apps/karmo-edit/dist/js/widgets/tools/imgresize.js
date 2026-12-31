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

  // ../karmolab/src/widgets/tools/shared/media.ts
  function fileSize(n) {
    if (n >= 1048576) return `${(n / 1048576).toFixed(2)}MB`;
    if (n >= 1024) return `${(n / 1024).toFixed(0)}KB`;
    return `${n}B`;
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

  // src/widgets/tools/imgresize.ts
  function shrink(src, sw, sh, tw, th) {
    let cw = sw;
    let ch = sh;
    let cur = document.createElement("canvas");
    cur.width = cw;
    cur.height = ch;
    cur.getContext("2d")?.drawImage(src, 0, 0, cw, ch);
    while (cw > tw * 2 && ch > th * 2) {
      const next = document.createElement("canvas");
      next.width = Math.max(tw, Math.round(cw / 2));
      next.height = Math.max(th, Math.round(ch / 2));
      const nctx = next.getContext("2d");
      if (!nctx) break;
      nctx.imageSmoothingQuality = "high";
      nctx.drawImage(cur, 0, 0, next.width, next.height);
      cur = next;
      cw = next.width;
      ch = next.height;
    }
    const out = document.createElement("canvas");
    out.width = tw;
    out.height = th;
    const octx = out.getContext("2d");
    if (octx) {
      octx.imageSmoothingQuality = "high";
      octx.drawImage(cur, 0, 0, tw, th);
    }
    return out;
  }
  var toBlob = (cv, type, q) => encode(cv, type === "image/jpeg" ? "jpeg" : type === "image/webp" ? "webp" : "png", q).catch(() => null);
  function setup({ root: container, $, say }) {
    const stats = $("#irStats");
    const preview = $("#irPreview");
    let img = null;
    let originalSize = 0;
    let baseName = t("imgresize.default.name");
    let mode = "side";
    async function load(files) {
      const file = files[0];
      let im;
      try {
        im = await loadImage(file);
      } catch {
        say(t("imgresize.err.open"), "error");
        return false;
      }
      img = im;
      originalSize = file.size;
      baseName = (file.name || t("imgresize.default.name")).replace(/\.[^.]+$/, "");
      stats.innerHTML = statCell(t("imgresize.stat.srcSize"), `${im.naturalWidth}\xD7${im.naturalHeight}`, true) + statCell(t("imgresize.stat.srcBytes"), fileSize(file.size));
      say(t("imgresize.say.ready"), "ok");
      return true;
    }
    function targetSize(longSide) {
      if (!img) return { w: 1, h: 1 };
      const sw = img.naturalWidth;
      const sh = img.naturalHeight;
      const long = Math.max(sw, sh);
      const cap = $("#irNoUp").checked ? Math.min(longSide, long) : longSide;
      const k = cap / long;
      return { w: Math.max(1, Math.round(sw * k)), h: Math.max(1, Math.round(sh * k)) };
    }
    async function run() {
      if (!img) return null;
      const type = $("#irType").value;
      try {
        let blob = null;
        let dims = { w: 0, h: 0 };
        if (mode === "side") {
          dims = targetSize(parseInt($("#irSide").value, 10));
          const cv = shrink(img, img.naturalWidth, img.naturalHeight, dims.w, dims.h);
          blob = await toBlob(cv, type, 0.92);
        } else if (mode === "percent") {
          const pct2 = parseInt($("#irPercent").value, 10) / 100;
          const noUp = $("#irNoUp").checked;
          const k = noUp ? Math.min(pct2, 1) : pct2;
          dims = {
            w: Math.max(1, Math.round(img.naturalWidth * k)),
            h: Math.max(1, Math.round(img.naturalHeight * k))
          };
          const cv = shrink(img, img.naturalWidth, img.naturalHeight, dims.w, dims.h);
          blob = await toBlob(cv, type, 0.92);
        } else {
          const limit2 = parseInt($("#irBytes").value, 10) * 1024 * 1024;
          let long = Math.max(img.naturalWidth, img.naturalHeight);
          for (let round = 0; round < 6 && !blob; round++) {
            dims = targetSize(long);
            const cv = shrink(img, img.naturalWidth, img.naturalHeight, dims.w, dims.h);
            for (let q = 92; q >= 40; q -= 8) {
              say(`\uAE30\uC900\uC5D0 \uB9DE\uCD94\uB294 \uC911... \uAE34 \uBCC0 ${long}px, \uD488\uC9C8 ${q}%`);
              const b = await toBlob(cv, type === "image/png" ? "image/jpeg" : type, q / 100);
              if (b && b.size <= limit2) {
                blob = b;
                break;
              }
            }
            if (!blob) long = Math.round(long * 0.8);
          }
          if (!blob) {
            const cv = shrink(img, img.naturalWidth, img.naturalHeight, dims.w, dims.h);
            blob = await toBlob(cv, "image/jpeg", 0.4);
          }
        }
        if (!blob) throw new Error(t("imgresize.err.convert"));
        attachImage(preview, blob);
        const pct = Math.round(Math.abs(1 - blob.size / originalSize) * 100);
        const verdict = blob.size < originalSize ? t("imgresize.verdict.smaller", { pct }) : blob.size > originalSize ? t("imgresize.verdict.bigger", { pct }) : t("imgresize.verdict.same");
        stats.innerHTML = statCell(t("imgresize.stat.outSize"), `${dims.w}\xD7${dims.h}`, true) + statCell(t("imgresize.stat.outBytes"), fileSize(blob.size)) + statCell(t("imgresize.stat.vsSrc"), verdict);
        const limit = parseInt($("#irBytes").value, 10) * 1024 * 1024;
        say(
          mode === "bytes" && blob.size > limit ? t("imgresize.say.overLimit") : t("imgresize.say.done", { from: fileSize(originalSize), to: fileSize(blob.size), verdict }),
          mode === "bytes" && blob.size > limit ? "error" : "ok"
        );
        Toolbox.trackUse?.("resize");
        const ext = blob.type.includes("webp") ? "webp" : blob.type.includes("png") ? "png" : "jpg";
        return { blob, name: `${baseName}-\uB9DE\uCDA4.${ext}`, savedMessage: t("imgresize.say.saved", { size: fileSize(blob.size) }) };
      } catch (e) {
        say(e.message || t("imgresize.err.generic"), "error");
        return null;
      }
    }
    container.querySelectorAll("#irMode .tool-chip").forEach((chip) => {
      chip.onclick = () => {
        container.querySelectorAll("#irMode .tool-chip").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        mode = chip.dataset.mode || "side";
        $("#irSideWrap").style.display = mode === "side" ? "" : "none";
        $("#irPercentWrap").style.display = mode === "percent" ? "" : "none";
        $("#irBytesWrap").style.display = mode === "bytes" ? "" : "none";
      };
    });
    $("#irSide").addEventListener("input", () => {
      $("#irSideVal").textContent = $("#irSide").value + "px";
    });
    container.querySelectorAll("[data-side]").forEach((chip) => {
      chip.onclick = () => {
        $("#irSide").value = chip.dataset.side;
        $("#irSide").dispatchEvent(new Event("input"));
      };
    });
    $("#irPercent").addEventListener("input", () => {
      $("#irPercentVal").textContent = $("#irPercent").value + "%";
    });
    container.querySelectorAll("[data-pct]").forEach((chip) => {
      chip.onclick = () => {
        $("#irPercent").value = chip.dataset.pct;
        $("#irPercent").dispatchEvent(new Event("input"));
      };
    });
    $("#irBytes").addEventListener("input", () => {
      $("#irBytesVal").textContent = $("#irBytes").value + "MB";
    });
    return { load, run };
  }
  defineTool({
    id: "imgresize",
    namespace: "imgresize",
    tabLabel: () => t("imgresize.tab", void 0, "\uD06C\uAE30 \uB9DE\uCD94\uAE30"),
    ids: { drop: "irDrop", file: "irFile", status: "irStatus", run: "irRun", save: "irSave" },
    accept: "image/*",
    dropLabel: () => t("imgresize.drop"),
    dropHint: () => t("imgresize.status.idle"),
    runLabel: () => t("imgresize.btn.run"),
    saveLabel: () => t("imgresize.btn.save"),
    body: () => `
    <div class="field-group" id="irControls">
  <div class="tool-chips" id="irMode">
    <button type="button" class="tool-chip active" data-mode="side">${escapeHtml(t("imgresize.mode.side"))}</button>
    <button type="button" class="tool-chip" data-mode="percent">${escapeHtml(t("imgresize.mode.percent"))}</button>
    <button type="button" class="tool-chip" data-mode="bytes">${escapeHtml(t("imgresize.mode.bytes"))}</button>
  </div>

  <div id="irSideWrap">
    <div class="tool-sublabel">${escapeHtml(t("imgresize.label.side"))} <span id="irSideVal" class="range-value">1024px</span></div>
    <input type="range" id="irSide" aria-label="\uAE34 \uBCC0 \uD06C\uAE30" min="200" max="4000" step="20" value="1024">
    <div class="tool-chips" style="margin-top:var(--space-sm);">
      <button type="button" class="tool-chip" data-side="640">640</button>
      <button type="button" class="tool-chip" data-side="1024">1024</button>
      <button type="button" class="tool-chip" data-side="1920">1920</button>
    </div>
  </div>

  <!-- iLoveIMG \uB4F1 \uC0C1\uC704 \uB3C4\uAD6C\uB294 \uD53D\uC140 \uB610\uB294 \uBC31\uBD84\uC728 \uB458 \uB2E4 \uBC1B\uB294\uB2E4. \uC6D0\uBCF8 \uD06C\uAE30\uB97C \uBAA8\uB974\uACE0
       \uBC18\uC73C\uB85C\uB9CC \uC904\uC774\uACE0 \uC2F6\uB2E4\uB294 \uC0AC\uB78C\uC5D0\uAC8C\uB294 \uD53D\uC140 \uCE78\uC774 \uC624\uD788\uB824 \uAC78\uB9BC\uB3CC\uC774\uB2E4. -->
  <div id="irPercentWrap" style="display:none;">
    <div class="tool-sublabel">${escapeHtml(t("imgresize.label.percent"))} <span id="irPercentVal" class="range-value">50%</span></div>
    <input type="range" id="irPercent" aria-label="\uC6D0\uBCF8 \uB300\uBE44 \uBE44\uC728 (%)" min="5" max="200" step="5" value="50">
    <div class="tool-chips" style="margin-top:var(--space-sm);">
      <button type="button" class="tool-chip" data-pct="25">25%</button>
      <button type="button" class="tool-chip" data-pct="50">50%</button>
      <button type="button" class="tool-chip" data-pct="75">75%</button>
    </div>
  </div>

  <div id="irBytesWrap" style="display:none;">
    <div class="tool-sublabel">${escapeHtml(t("imgresize.label.bytes"))} <span id="irBytesVal" class="range-value">1MB</span></div>
    <input type="range" id="irBytes" aria-label="\uBAA9\uD45C \uC6A9\uB7C9" min="1" max="20" value="4">
    <div class="tool-status" style="margin-top:var(--space-sm);">${escapeHtml(t("imgresize.hint.bytes"))}</div>
  </div>

  <div class="tool-grid-2">
    <div>
      <div class="tool-sublabel">${escapeHtml(t("imgresize.label.format"))}</div>
      <select id="irType" aria-label="\uC800\uC7A5 \uD615\uC2DD">
        <option value="image/jpeg">${escapeHtml(t("imgresize.format.jpeg"))}</option>
        <option value="image/webp">${escapeHtml(t("imgresize.format.webp"))}</option>
        <option value="image/png">${escapeHtml(t("imgresize.format.png"))}</option>
      </select>
    </div>
    <div class="tool-chips" style="align-content:end;">
      <label class="tool-chip"><input type="checkbox" id="irNoUp" checked> ${escapeHtml(t("imgresize.opt.noUp"))}</label>
    </div>
  </div>
    </div>
    <div class="cc-stats" id="irStats"></div>`,
    result: () => `<img id="irPreview" alt="\uBC14\uB010 \uC0AC\uC9C4 \uBBF8\uB9AC\uBCF4\uAE30" style="max-width:100%; border-radius:var(--radius-xl);">`,
    setup
  });
})();
