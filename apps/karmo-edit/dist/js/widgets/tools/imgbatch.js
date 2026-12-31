"use strict";
(() => {
  // ../karmolab/src/widgets/tools/shared/text.ts
  function escapeHtml(v) {
    return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // ../karmolab/src/widgets/tools/shared/batch.ts
  async function runBatch(files, each, o) {
    const done = [];
    const failed = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      o.say(o.progress ? o.progress(i + 1, files.length, file) : `${i + 1}/${files.length}`);
      try {
        done.push(await each(file, i));
      } catch (e) {
        failed.push({ file, why: e instanceof Error ? e.message : String(e) });
      }
    }
    if (failed.length === 0) {
      o.say(o.done ? o.done(done.length) : `${done.length}\uAC1C \uB2E4 \uB410\uC2B5\uB2C8\uB2E4.`, "ok");
    } else {
      o.say(
        o.partly ? o.partly(done.length, failed) : `${done.length}\uAC1C \uB410\uACE0, ${failed.length}\uAC1C\uB294 \uC548 \uB429\uB2C8\uB2E4: ${failed.map((f) => f.file.name).join(", ")}`,
        failed.length === files.length ? "error" : "warn"
      );
    }
    return { done, failed };
  }
  function retryBar(host, failed, label, again) {
    host.innerHTML = "";
    if (!failed.length) {
      host.hidden = true;
      return;
    }
    host.hidden = false;
    const list = document.createElement("div");
    list.className = "kl-batch-fails";
    list.textContent = failed.map((f) => `${f.file.name}. ${f.why || label.why}`).join("\n");
    host.appendChild(list);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-ghost";
    btn.textContent = `${label.retry} (${failed.length})`;
    btn.onclick = () => again(failed.map((f) => f.file));
    host.appendChild(btn);
    once();
  }
  var styled = false;
  function once() {
    if (styled) return;
    styled = true;
    const el = document.createElement("style");
    el.textContent = ".kl-batch[hidden]{display:none;}.kl-batch{display:flex;flex-direction:column;gap:6px;margin:8px 0;}.kl-batch-fails{white-space:pre-wrap;font-size:var(--font-size-2xs);line-height:1.5;opacity:.85;}";
    document.head.appendChild(el);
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
  function toCanvas(img, fit) {
    const sw = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
    const sh = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
    let k = 1;
    if (fit?.w) k = Math.min(k, fit.w / sw);
    if (fit?.h) k = Math.min(k, fit.h / sh);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(sw * k));
    c.height = Math.max(1, Math.round(sh * k));
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("\uCE94\uBC84\uC2A4\uB97C \uBABB \uC501\uB2C8\uB2E4");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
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

  // ../karmolab/src/lib/imgpreview.ts
  function centerCrop(w, h, boxW, boxH, zoom = 2) {
    const sw = Math.min(w, Math.max(1, Math.round(boxW / zoom)));
    const sh = Math.min(h, Math.max(1, Math.round(boxH / zoom)));
    return {
      sx: Math.max(0, Math.round((w - sw) / 2)),
      sy: Math.max(0, Math.round((h - sh) / 2)),
      sw,
      sh
    };
  }
  function saving(before, after) {
    if (before <= 0 || after === before) return { kind: "same", pct: 0 };
    const pct = Math.round(Math.abs(1 - after / before) * 100);
    if (pct === 0) return { kind: "same", pct: 0 };
    return { kind: after < before ? "smaller" : "bigger", pct };
  }
  function estimateTotal(totalBefore, sampleBefore, sampleAfter) {
    if (sampleBefore <= 0 || totalBefore <= 0) return null;
    return Math.round(totalBefore * (sampleAfter / sampleBefore));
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

  // src/widgets/tools/imgbatch.ts
  var size = (n) => n >= 1048576 ? `${(n / 1048576).toFixed(2)}MB` : n >= 1024 ? `${(n / 1024).toFixed(1)}KB` : `${n}B`;
  function setup({ $, say, reset, publish }) {
    const listEl = $("#ibList");
    const status = $("#ibStatus");
    const maxEl = $("#ibMax");
    const qualityEl = $("#ibQuality");
    let files = [];
    let results = [];
    let lastFails = [];
    function render() {
      if (results.length) {
        listEl.innerHTML = results.map(
          (r) => `<div class="tool-list-row cc-copy-row" data-name="${escapeHtml(r.name)}"><span class="tool-list-key">${size(r.blob.size)}</span><span class="tool-list-val">${escapeHtml(r.name)} <span class="tool-list-dim">${escapeHtml(
            t("imgbatch.row.meta", {
              w: r.w,
              h: r.h,
              from: size(r.before),
              verdict: r.blob.size < r.before ? t("imgbatch.verdict.smaller", {
                pct: Math.round((1 - r.blob.size / r.before) * 100)
              }) : t("imgbatch.verdict.bigger")
            })
          )}</span></span></div>`
        ).join("");
        listEl.querySelectorAll("[data-name]").forEach((el, i) => {
          el.onclick = () => {
            const r = results[i];
            download(r.blob, r.name);
            Toolbox.offerNext?.(status, { blob: r.blob, name: r.name, from: "imgbatch" });
          };
        });
        return;
      }
      listEl.innerHTML = files.map((f) => `<div class="tool-list-row"><span class="tool-list-key">${size(f.size)}</span><span class="tool-list-val">${escapeHtml(f.name)}</span></div>`).join("");
    }
    const PREVIEW_BOX = 320;
    const PREVIEW_ZOOM = 2;
    let previewTimer = 0;
    let previewToken = 0;
    async function preview() {
      const box = $("#ibPreview");
      const first = files[0];
      if (first === void 0) {
        box.hidden = true;
        return;
      }
      const mine = ++previewToken;
      let img;
      let result;
      try {
        img = await loadImage(first);
        result = await convert(first);
      } catch {
        box.hidden = true;
        return;
      }
      if (mine !== previewToken) return;
      const after = await loadImage(new File([result.blob], result.name, { type: result.blob.type }));
      if (mine !== previewToken) return;
      box.hidden = false;
      paintCrop($("#ibBefore"), img);
      paintCrop($("#ibAfter"), after);
      const s = saving(first.size, result.blob.size);
      const totalBefore = files.reduce((a, f) => a + f.size, 0);
      const guess = estimateTotal(totalBefore, first.size, result.blob.size);
      $("#ibPreviewMeta").textContent = t("imgbatch.preview.meta", {
        before: size(first.size),
        after: size(result.blob.size),
        verdict: s.kind === "smaller" ? t("imgbatch.verdict.smaller", { pct: s.pct }) : s.kind === "bigger" ? t("imgbatch.verdict.biggerBy", { pct: s.pct }) : t("imgbatch.verdict.same"),
        guess: guess === null || files.length < 2 ? "" : t("imgbatch.preview.guess", { n: files.length, total: size(guess) })
      });
      $("#ibAfterCap").textContent = t("imgbatch.preview.afterMeta", {
        q: qualityEl.value,
        w: result.w,
        h: result.h
      });
    }
    function paintCrop(canvas, img) {
      const c = centerCrop(img.naturalWidth, img.naturalHeight, PREVIEW_BOX, PREVIEW_BOX, PREVIEW_ZOOM);
      canvas.width = PREVIEW_BOX;
      canvas.height = PREVIEW_BOX;
      const ctx = canvas.getContext("2d");
      if (ctx === null) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, PREVIEW_BOX, PREVIEW_BOX);
      ctx.drawImage(img, c.sx, c.sy, c.sw, c.sh, 0, 0, PREVIEW_BOX, PREVIEW_BOX);
    }
    function previewSoon() {
      clearTimeout(previewTimer);
      previewTimer = window.setTimeout(() => void preview(), 350);
    }
    async function convert(file) {
      const img = await loadImage(file);
      const max = parseInt(maxEl.value, 10);
      const cv = toCanvas(img, { w: max, h: max });
      const format = $("#ibFormat").value;
      const kind = format === "image/png" ? "png" : format === "image/webp" ? "webp" : "jpeg";
      const blob = await encode(cv, kind, parseInt(qualityEl.value, 10) / 100);
      const ext = kind === "jpeg" ? "jpg" : kind;
      return {
        name: file.name.replace(/\.[^.]+$/, "") + "." + ext,
        blob,
        before: file.size,
        w: cv.width,
        h: cv.height
      };
    }
    async function run(only) {
      const todo = only && only.length ? only : files;
      if (!todo.length) {
        say(t("imgbatch.err.noFile"), "error");
        return;
      }
      results = [];
      const batch = await runBatch(todo, (f) => convert(f), {
        say,
        progress: (i, total, f) => t("imgbatch.say.one", { i, total, name: f.name }, `${i}/${total}. ${f.name}`),
        done: () => "",
        partly: (ok, bad) => t(
          "imgbatch.say.partly",
          { ok, bad: bad.length, names: bad.map((b) => b.file.name).join(", ") },
          `${ok}\uC7A5 \uB410\uACE0, ${bad.length}\uC7A5\uC740 \uC548 \uB429\uB2C8\uB2E4: ${bad.map((b) => b.file.name).join(", ")}`
        )
      });
      results = batch.done;
      lastFails = batch.failed;
      paintFails();
      render();
      if (batch.failed.length) return;
      const before = files.reduce((a, f) => a + f.size, 0);
      const after = results.reduce((a, r) => a + r.blob.size, 0);
      const pct = Math.round(Math.abs(1 - after / before) * 100);
      const verdict = after < before ? t("imgbatch.verdict.smaller", { pct }) : after > before ? t("imgbatch.verdict.biggerBy", { pct }) : t("imgbatch.verdict.same");
      say(
        t("imgbatch.say.done", {
          n: results.length,
          before: size(before),
          after: size(after),
          verdict
        }),
        "ok"
      );
      Toolbox.trackUse?.("convert");
    }
    function pack() {
      if (!results.length) return null;
      const held = [...results];
      return {
        name: t("imgbatch.file.zip"),
        savedMessage: t("imgbatch.say.zipped", { n: held.length }),
        blob: async () => {
          await Toolbox.ensureScript?.("vendor/jszip.min");
          const Z = window.JSZip;
          const z = new Z();
          held.forEach((r) => z.file(r.name, r.blob));
          Toolbox.trackUse?.("zip");
          return z.generateAsync({ type: "blob" });
        }
      };
    }
    async function add(list) {
      results = [];
      for (const f of list) if (f.type.startsWith("image/")) files.push(f);
      render();
      previewSoon();
      say(t("imgbatch.say.picked", { n: files.length, total: size(files.reduce((a, f) => a + f.size, 0)) }), "ok");
      return files.length > 0;
    }
    function paintFails() {
      retryBar(
        $("#ibFails"),
        lastFails,
        {
          retry: t("imgbatch.btn.retry", void 0, "\uC548 \uB41C \uAC83\uB9CC \uB2E4\uC2DC"),
          why: t("imgbatch.err.unknown", void 0, "\uC65C\uC778\uC9C0 \uBAA8\uB974\uACA0\uC2B5\uB2C8\uB2E4")
        },
        (again) => void run(again).then(() => publish(pack()))
      );
    }
    maxEl.addEventListener("input", () => {
      $("#ibMaxVal").textContent = maxEl.value + "px";
      previewSoon();
    });
    qualityEl.addEventListener("input", () => {
      $("#ibQualityVal").textContent = qualityEl.value;
      previewSoon();
    });
    $("#ibFormat").addEventListener("change", previewSoon);
    $("#ibClear").onclick = () => {
      files = [];
      results = [];
      lastFails = [];
      previewToken++;
      $("#ibPreview").hidden = true;
      paintFails();
      render();
      reset();
      say(t("imgbatch.say.cleared"));
    };
    return {
      load: add,
      async run() {
        await run();
        return pack();
      }
    };
  }
  defineTool({
    id: "imgbatch",
    namespace: "imgbatch",
    tabLabel: () => t("imgbatch.tab", void 0, "\uC77C\uAD04 \uBCC0\uD658"),
    ids: { drop: "ibDrop", file: "ibFile", status: "ibStatus", run: "ibRun", save: "ibZip" },
    accept: "image/*",
    multiple: true,
    accumulate: true,
    dropLabel: () => t("imgbatch.drop"),
    dropHint: () => t("imgbatch.status.idle"),
    runLabel: () => t("imgbatch.btn.run"),
    saveLabel: () => t("imgbatch.btn.zip"),
    actions: () => `<button class="btn btn-ghost" id="ibClear">${escapeHtml(t("imgbatch.btn.clear"))}</button>`,
    body: () => `
    <div class="field-group">
    <div class="tool-grid-2">
      <div>
        <div class="tool-sublabel">${escapeHtml(t("imgbatch.label.format"))}</div>
        <select id="ibFormat" aria-label="${escapeHtml(t("imgbatch.label.format"))}">
          <option value="image/jpeg">JPG</option>
          <option value="image/png">PNG</option>
          <option value="image/webp">${escapeHtml(t("imgbatch.format.webp"))}</option>
        </select>
      </div>
      <div>
        <div class="tool-sublabel">${escapeHtml(t("imgbatch.label.max"))} <span id="ibMaxVal" class="range-value">1600px</span></div>
        <input type="range" id="ibMax" aria-label="${escapeHtml(t("imgbatch.label.max"))}" min="200" max="4000" step="100" value="1600">
      </div>
    </div>
    <div>
      <div class="tool-sublabel">${escapeHtml(t("imgbatch.label.quality"))} <span id="ibQualityVal" class="range-value">85</span></div>
      <input type="range" id="ibQuality" aria-label="${escapeHtml(t("imgbatch.label.quality"))}" min="40" max="100" value="85">
    </div>
    </div>
  <div class="tool-section-end" id="ibPreview" hidden>
    <div class="tool-sublabel">${escapeHtml(t("imgbatch.preview.title"))} <span id="ibPreviewMeta" class="range-value"></span></div>
    <div class="tool-grid-2">
      <figure style="margin:0;">
        <canvas id="ibBefore" style="width:100%; height:auto; display:block; border-radius:var(--radius-lg);"></canvas>
        <figcaption class="tool-list-dim">${escapeHtml(t("imgbatch.preview.before"))}</figcaption>
      </figure>
      <figure style="margin:0;">
        <canvas id="ibAfter" style="width:100%; height:auto; display:block; border-radius:var(--radius-lg);"></canvas>
        <figcaption class="tool-list-dim" id="ibAfterCap">${escapeHtml(t("imgbatch.preview.after"))}</figcaption>
      </figure>
    </div>
    <p class="tool-list-dim" style="margin-top:6px;">${escapeHtml(t("imgbatch.preview.how"))}</p>
  </div>
    <div class="kl-batch" id="ibFails" hidden></div>
    <div class="tool-list" id="ibList"></div>`,
    result: () => "",
    setup
  });
})();
