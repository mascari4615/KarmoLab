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

  // ../karmolab/src/core/exif.ts
  function segments(bytes) {
    const out = [];
    if (bytes.length < 4 || bytes[0] !== 255 || bytes[1] !== 216) return out;
    let at = 2;
    while (at + 4 <= bytes.length) {
      if (bytes[at] !== 255) break;
      const marker = bytes[at + 1];
      if (marker === 217 || marker === 218) break;
      const length = bytes[at + 2] << 8 | bytes[at + 3];
      out.push({ marker, start: at, length });
      at += 2 + length;
    }
    return out;
  }
  var TAGS = {
    271: "camera",
    272: "camera",
    305: "software",
    42036: "lens",
    306: "date",
    36867: "date"
  };
  function read(bytes) {
    const info = {};
    const app1 = segments(bytes).find((s) => s.marker === 225);
    if (app1 === void 0) return info;
    const base = app1.start + 4 + 6;
    if (base + 8 > bytes.length) return info;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const little = view.getUint16(base) === 18761;
    const first = view.getUint32(base + 4, little);
    const ascii = (off, count) => {
      const slice = bytes.slice(off, off + Math.max(0, count - 1));
      const text = new TextDecoder("utf-8", { fatal: false }).decode(slice);
      return text.replace(/\0+$/, "").trim();
    };
    const rational = (off) => {
      const a = view.getUint32(off, little);
      const b = view.getUint32(off + 4, little);
      return b === 0 ? 0 : a / b;
    };
    const walk = (offset, gps = false) => {
      const at = base + offset;
      if (at + 2 > bytes.length) return 0;
      const count = view.getUint16(at, little);
      let sub = 0;
      const gpsValues = {};
      const gpsRefs = {};
      for (let i = 0; i < count; i++) {
        const e = at + 2 + i * 12;
        if (e + 12 > bytes.length) break;
        const tag = view.getUint16(e, little);
        const type = view.getUint16(e + 2, little);
        const num = view.getUint32(e + 4, little);
        const sizeOf = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
        const length = (sizeOf[type] ?? 1) * num;
        const valueAt = length > 4 ? base + view.getUint32(e + 8, little) : e + 8;
        if (gps) {
          if (type === 5 && (tag === 2 || tag === 4)) {
            gpsValues[tag] = [rational(valueAt), rational(valueAt + 8), rational(valueAt + 16)];
          } else if (type === 2 && (tag === 1 || tag === 3)) {
            gpsRefs[tag] = ascii(valueAt, num);
          }
          continue;
        }
        if (tag === 34665) sub = view.getUint32(e + 8, little);
        else if (tag === 34853) walk(view.getUint32(e + 8, little), true);
        else if (TAGS[tag] !== void 0 && type === 2) {
          const text = ascii(valueAt, num);
          if (text === "") continue;
          const key = TAGS[tag];
          if (key === "camera") info.camera = info.camera === void 0 ? text : (info.camera + " " + text).trim();
          else if (key === "date") info.date = tag === 36867 ? text : info.date ?? text;
          else if (key === "software") info.software = text;
          else if (key === "lens") info.lens = text;
        } else if (tag === 274 && type === 3) {
          info.orientation = view.getUint16(valueAt, little);
        }
      }
      if (gps && gpsValues[2] !== void 0 && gpsValues[4] !== void 0) {
        const dms = (v) => v[0] + v[1] / 60 + v[2] / 3600;
        info.gps = {
          lat: dms(gpsValues[2]) * (gpsRefs[1] === "S" ? -1 : 1),
          lon: dms(gpsValues[4]) * (gpsRefs[3] === "W" ? -1 : 1)
        };
      }
      return sub;
    };
    const subOffset = walk(first);
    if (subOffset !== 0) walk(subOffset);
    return info;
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

  // src/widgets/tools/exifclean.ts
  function walkSegments(bytes) {
    const out = [];
    if (bytes[0] !== 255 || bytes[1] !== 216) return out;
    let i = 2;
    while (i < bytes.length - 1) {
      if (bytes[i] !== 255) break;
      const marker = bytes[i + 1];
      if (marker === 218 || marker === 217) break;
      const len = bytes[i + 2] << 8 | bytes[i + 3];
      out.push({ marker, start: i, end: i + 2 + len });
      i += 2 + len;
    }
    return out;
  }
  function readExif(bytes) {
    const core = read(bytes);
    return {
      date: core.date,
      camera: core.camera,
      lens: core.lens,
      software: core.software,
      orientation: core.orientation,
      gps: core.gps === void 0 ? void 0 : core.gps.lat.toFixed(6) + ", " + core.gps.lon.toFixed(6)
    };
  }
  function strip(bytes) {
    const segs = walkSegments(bytes);
    const drop = segs.filter((s) => s.marker === 225 || s.marker === 237 || s.marker === 254);
    if (!drop.length) return bytes;
    const keep = [];
    let cur = 0;
    for (const d of drop.sort((a, b) => a.start - b.start)) {
      keep.push([cur, d.start]);
      cur = d.end;
    }
    keep.push([cur, bytes.length]);
    const size2 = keep.reduce((a, [s, e]) => a + (e - s), 0);
    const out = new Uint8Array(size2);
    let off = 0;
    for (const [s, e] of keep) {
      out.set(bytes.subarray(s, e), off);
      off += e - s;
    }
    return out;
  }
  var size = (n) => n >= 1048576 ? `${(n / 1048576).toFixed(2)}MB` : n >= 1024 ? `${(n / 1024).toFixed(0)}KB` : `${n}B`;
  function setup({ $, say }) {
    const listEl = $("#exList");
    const stats = $("#exStats");
    let fileName = "";
    let raw = null;
    const orientName = (n) => t(`exifclean.orient.${n}`);
    async function load(files) {
      const f = files[0];
      fileName = f.name;
      raw = new Uint8Array(await f.arrayBuffer());
      if (raw[0] !== 255 || raw[1] !== 216) {
        say(t("exifclean.err.jpgOnly"), "error");
        return false;
      }
      const info = readExif(raw);
      const rows = [];
      if (info.gps) rows.push([t("exifclean.row.gps"), t("exifclean.row.gpsNote", { v: info.gps })]);
      if (info.date) rows.push([t("exifclean.row.date"), info.date]);
      if (info.camera) rows.push([t("exifclean.row.camera"), info.camera]);
      if (info.lens) rows.push([t("exifclean.row.lens"), info.lens]);
      if (info.software) rows.push([t("exifclean.row.software"), info.software]);
      if (info.orientation)
        rows.push([t("exifclean.row.orientation"), orientName(info.orientation) || String(info.orientation)]);
      listEl.innerHTML = rows.length ? rows.map(
        ([k, v]) => `<div class="tool-list-row"><span class="tool-list-key">${escapeHtml(k)}</span><span class="tool-list-val">${escapeHtml(v)}</span></div>`
      ).join("") : `<div class="tool-list-row"><span class="tool-list-val">${escapeHtml(t("exifclean.none"))}</span></div>`;
      const cleaned = strip(raw);
      stats.innerHTML = statCell(t("exifclean.stat.before"), size(raw.length), true) + statCell(t("exifclean.stat.after"), size(cleaned.length)) + statCell(t("exifclean.stat.gps"), t(info.gps ? "exifclean.value.has" : "exifclean.value.none"));
      if (info.gps) say(t("exifclean.say.gps"), "error");
      else if (rows.length) say(t("exifclean.say.someInfo"), "ok");
      else say(t("exifclean.say.clean"), "ok");
      return true;
    }
    return {
      load,
      async run() {
        if (!raw) return null;
        const cleaned = strip(raw);
        const blob = new Blob([cleaned], { type: "image/jpeg" });
        $("#exAfter").innerHTML = statCell(t("exifclean.stat.before"), size(raw.length)) + statCell(t("exifclean.stat.after"), size(cleaned.length), true);
        say(t("exifclean.say.done", { from: size(raw.length), to: size(cleaned.length) }), "ok");
        Toolbox.trackUse?.("strip");
        return { blob, name: fileName.replace(/\.[^.]+$/, "") + t("exifclean.file.suffix") + ".jpg" };
      }
    };
  }
  defineTool({
    id: "exifclean",
    namespace: "exifclean",
    tabLabel: () => t("exifclean.tab", void 0, "\uC815\uBCF4 \uC9C0\uC6B0\uAE30"),
    ids: { drop: "exDrop", file: "exFile", status: "exStatus", run: "exRun", save: "exSave" },
    accept: "image/jpeg",
    dropLabel: () => t("exifclean.drop"),
    dropHint: () => t("exifclean.status.idle"),
    runLabel: () => t("exifclean.btn.run"),
    saveLabel: () => t("exifclean.btn.save"),
    body: () => `
    <div class="tool-list" id="exList"></div>
    <div class="cc-stats" id="exStats"></div>`,
    result: () => `<div class="cc-stats" id="exAfter"></div>`,
    setup
  });
})();
