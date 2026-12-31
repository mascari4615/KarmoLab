"use strict";
(() => {
  // ../karmolab/src/core/idphoto.ts
  var SPECS = [
    { id: "kr-passport", country: "kr", use: "passport", widthMm: 35, heightMm: 45, headMin: 0.5, headMax: 0.7, eyeMin: 0.55, eyeMax: 0.72, background: "white" },
    { id: "kr-id", country: "kr", use: "idCard", widthMm: 35, heightMm: 45, headMin: 0.5, headMax: 0.72, eyeMin: 0.55, eyeMax: 0.75, background: "white" },
    { id: "kr-resume", country: "kr", use: "resume", widthMm: 30, heightMm: 40, headMin: 0.45, headMax: 0.7, eyeMin: 0.55, eyeMax: 0.78, background: "plain" },
    { id: "kr-visa", country: "kr", use: "visa", widthMm: 35, heightMm: 45, headMin: 0.5, headMax: 0.7, eyeMin: 0.55, eyeMax: 0.72, background: "white" },
    { id: "jp-passport", country: "jp", use: "passport", widthMm: 35, heightMm: 45, headMin: 0.6, headMax: 0.75, eyeMin: 0.55, eyeMax: 0.72, background: "plain" },
    { id: "jp-resume", country: "jp", use: "resume", widthMm: 30, heightMm: 40, headMin: 0.5, headMax: 0.72, eyeMin: 0.55, eyeMax: 0.78, background: "plain" },
    { id: "us-passport", country: "us", use: "passport", widthMm: 51, heightMm: 51, headMin: 0.5, headMax: 0.69, eyeMin: 0.56, eyeMax: 0.69, background: "white" },
    { id: "us-visa", country: "us", use: "visa", widthMm: 51, heightMm: 51, headMin: 0.5, headMax: 0.69, eyeMin: 0.56, eyeMax: 0.69, background: "white" },
    { id: "eu-passport", country: "eu", use: "passport", widthMm: 35, heightMm: 45, headMin: 0.7, headMax: 0.8, eyeMin: 0.55, eyeMax: 0.75, background: "lightGray" },
    { id: "cn-visa", country: "cn", use: "visa", widthMm: 33, heightMm: 48, headMin: 0.58, headMax: 0.69, eyeMin: 0.55, eyeMax: 0.72, background: "white" }
  ];
  var findSpec = (id) => SPECS.find((s) => s.id === id);
  var MM_PER_INCH = 25.4;
  var mmToPx = (mm, dpi) => Math.round(mm / MM_PER_INCH * dpi);
  function plan(spec, dpi = 300) {
    const heightPx = mmToPx(spec.heightMm, dpi);
    return {
      widthPx: mmToPx(spec.widthMm, dpi),
      heightPx,
      headMinPx: Math.round(heightPx * spec.headMin),
      headMaxPx: Math.round(heightPx * spec.headMax),
      /* 규정은 아래에서부터인데 그림은 위에서부터 그린다. 여기서 한 번만 뒤집는다. */
      eyeTopPx: Math.round(heightPx * (1 - spec.eyeMax)),
      eyeBottomPx: Math.round(heightPx * (1 - spec.eyeMin)),
      dpi
    };
  }
  var PAPER_MM = {
    "4x6": [152.4, 101.6],
    "5x7": [177.8, 127],
    a4: [297, 210]
  };
  function sheet(spec, paper = "4x6", dpi = 300, gapMm = 2, marginMm = 4) {
    const [pw, ph] = PAPER_MM[paper];
    const widthPx = mmToPx(pw, dpi);
    const heightPx = mmToPx(ph, dpi);
    const cellW = mmToPx(spec.widthMm, dpi);
    const cellH = mmToPx(spec.heightMm, dpi);
    const gap = mmToPx(gapMm, dpi);
    const margin = mmToPx(marginMm, dpi);
    const cols = Math.max(0, Math.floor((widthPx - margin * 2 + gap) / (cellW + gap)));
    const rows = Math.max(0, Math.floor((heightPx - margin * 2 + gap) / (cellH + gap)));
    const slots = [];
    const usedW = cols * cellW + Math.max(0, cols - 1) * gap;
    const usedH = rows * cellH + Math.max(0, rows - 1) * gap;
    const startX = Math.round((widthPx - usedW) / 2);
    const startY = Math.round((heightPx - usedH) / 2);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        slots.push({ x: startX + c * (cellW + gap), y: startY + r * (cellH + gap), w: cellW, h: cellH });
      }
    }
    return { paper, widthPx, heightPx, slots, cols, rows, gap };
  }

  // ../karmolab/src/widgets/tools/shared/text.ts
  function escapeHtml(v) {
    return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // ../karmolab/src/core/bgremove.ts
  var dist = (r1, g1, b1, r2, g2, b2) => Math.sqrt((r1 - r2) * (r1 - r2) + (g1 - g2) * (g1 - g2) + (b1 - b2) * (b1 - b2));
  function guessBackground(pixels, width, height) {
    const votes = /* @__PURE__ */ new Map();
    const look = (x, y) => {
      const at = (y * width + x) * 4;
      const key = (pixels[at] >> 3) + "," + (pixels[at + 1] >> 3) + "," + (pixels[at + 2] >> 3);
      const cur = votes.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      cur.n++;
      cur.r += pixels[at];
      cur.g += pixels[at + 1];
      cur.b += pixels[at + 2];
      votes.set(key, cur);
    };
    const step = Math.max(1, Math.floor(Math.min(width, height) / 200));
    for (let x = 0; x < width; x += step) {
      look(x, 0);
      look(x, height - 1);
    }
    for (let y = 0; y < height; y += step) {
      look(0, y);
      look(width - 1, y);
    }
    let best = { n: 0, r: 255, g: 255, b: 255 };
    for (const v of votes.values()) if (v.n > best.n) best = v;
    return [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)];
  }
  function maskOf(pixels, width, height, options = {}) {
    const tolerance = options.tolerance ?? 32;
    const [br, bg, bb] = options.pick === void 0 ? guessBackground(pixels, width, height) : (() => {
      const at = (Math.floor(options.pick.y) * width + Math.floor(options.pick.x)) * 4;
      return [pixels[at], pixels[at + 1], pixels[at + 2]];
    })();
    const alpha = new Uint8ClampedArray(width * height).fill(255);
    const seen = new Uint8Array(width * height);
    const stack = [];
    const push = (index) => {
      if (seen[index] === 1) return;
      const at = index * 4;
      const d = dist(pixels[at], pixels[at + 1], pixels[at + 2], br, bg, bb);
      if (d > tolerance) return;
      seen[index] = 1;
      alpha[index] = Math.round(Math.min(255, d / Math.max(1, tolerance) * 255));
      stack.push(index);
    };
    for (let x = 0; x < width; x++) {
      push(x);
      push((height - 1) * width + x);
    }
    for (let y = 0; y < height; y++) {
      push(y * width);
      push(y * width + width - 1);
    }
    while (stack.length > 0) {
      const index = stack.pop();
      const x = index % width;
      const y = Math.floor(index / width);
      if (x > 0) push(index - 1);
      if (x < width - 1) push(index + 1);
      if (y > 0) push(index - width);
      if (y < height - 1) push(index + width);
    }
    const feather = options.feather ?? 2;
    return feather > 0 ? blur(alpha, width, height, feather) : alpha;
  }
  function blur(alpha, width, height, radius) {
    let src = new Uint8ClampedArray(alpha);
    let dst = new Uint8ClampedArray(alpha.length);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let sum = 0;
          let n = 0;
          for (let dx = -radius; dx <= radius; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            sum += src[y * width + nx];
            n++;
          }
          dst[y * width + x] = Math.round(sum / n);
        }
      }
      const swap = src;
      src = dst;
      dst = swap;
      for (let x = 0; x < width; x++) {
        for (let y = 0; y < height; y++) {
          let sum = 0;
          let n = 0;
          for (let dy = -radius; dy <= radius; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= height) continue;
            sum += src[ny * width + x];
            n++;
          }
          dst[y * width + x] = Math.round(sum / n);
        }
      }
      const swap2 = src;
      src = dst;
      dst = swap2;
    }
    return src;
  }
  function apply(pixels, alpha, options = {}, background) {
    const out = new Uint8ClampedArray(pixels);
    const bg = background;
    for (let i = 0; i < alpha.length; i++) {
      const at = i * 4;
      out[at + 3] = alpha[i];
      if (options.despill === true && bg !== void 0 && alpha[i] > 0 && alpha[i] < 255) {
        const mix = 1 - alpha[i] / 255;
        out[at] = Math.round((pixels[at] - bg[0] * mix) / Math.max(0.15, 1 - mix));
        out[at + 1] = Math.round((pixels[at + 1] - bg[1] * mix) / Math.max(0.15, 1 - mix));
        out[at + 2] = Math.round((pixels[at + 2] - bg[2] * mix) / Math.max(0.15, 1 - mix));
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

  // src/widgets/tools/idphoto.ts
  var BACKGROUNDS = [
    ["keep", ""],
    ["white", "#ffffff"],
    ["lightGray", "#e9ecef"],
    ["blue", "#dbe7f5"]
  ];
  function setup({ root: container, $, say, publish }) {
    const canvas = $("#ipCanvas");
    let photo;
    let view = 1;
    let zoom = 1;
    let offset = { x: 0, y: 0 };
    let dragging;
    const spec = () => findSpec($("#ipSpec").value) ?? SPECS[0];
    function paint(target, dpi, forExport) {
      const s = spec();
      const p = plan(s, dpi);
      target.width = p.widthPx;
      target.height = p.heightPx;
      const ctx = target.getContext("2d", { willReadFrequently: true });
      if (ctx === null) return;
      const bgKey = $("#ipBg").value;
      const bgColor = BACKGROUNDS.find(([key]) => key === bgKey)?.[1] ?? "";
      ctx.fillStyle = bgColor === "" ? "#ffffff" : bgColor;
      ctx.fillRect(0, 0, target.width, target.height);
      if (photo !== void 0) {
        const scale = zoom * (p.heightPx / photo.height);
        const w = photo.width * scale;
        const h = photo.height * scale;
        ctx.drawImage(photo, offset.x * (dpi / 300), offset.y * (dpi / 300), w, h);
        if (bgColor !== "") {
          const data = ctx.getImageData(0, 0, target.width, target.height);
          const background = guessBackground(data.data, target.width, target.height);
          const alpha = maskOf(data.data, target.width, target.height, { tolerance: 40, feather: 2, despill: true });
          const cut = apply(data.data, alpha, { despill: true }, background);
          const layer = ctx.createImageData(target.width, target.height);
          layer.data.set(cut);
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, target.width, target.height);
          const tmp = document.createElement("canvas");
          tmp.width = target.width;
          tmp.height = target.height;
          tmp.getContext("2d")?.putImageData(layer, 0, 0);
          ctx.drawImage(tmp, 0, 0);
        }
      }
      if (!forExport) {
        ctx.strokeStyle = "rgba(69,138,206,.95)";
        ctx.lineWidth = Math.max(1, p.heightPx / 300);
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(0, p.eyeTopPx);
        ctx.lineTo(target.width, p.eyeTopPx);
        ctx.moveTo(0, p.eyeBottomPx);
        ctx.lineTo(target.width, p.eyeBottomPx);
        ctx.stroke();
        ctx.fillStyle = "rgba(69,138,206,.16)";
        ctx.fillRect(0, p.eyeTopPx, target.width, p.eyeBottomPx - p.eyeTopPx);
        ctx.setLineDash([]);
      }
    }
    function render() {
      const s = spec();
      const p = plan(s, 300);
      view = Math.min(1, 420 / p.heightPx);
      canvas.style.width = Math.round(p.widthPx * view) + "px";
      canvas.style.height = Math.round(p.heightPx * view) + "px";
      paint(canvas, 300, false);
      const sheetPlan = sheet(s, $("#ipPaper").value, 300);
      $("#ipGuide").innerHTML = [
        ["size", s.widthMm + " \xD7 " + s.heightMm + " mm  (" + p.widthPx + "\xD7" + p.heightPx + " px @300dpi)"],
        ["head", Math.round(s.headMin * 100) + "-" + Math.round(s.headMax * 100) + "%"],
        ["eyes", t("idphoto.guide.eyeBand")],
        ["background", t("idphoto.bgRule." + s.background)],
        ["sheet", sheetPlan.cols + "\xD7" + sheetPlan.rows + " = " + sheetPlan.slots.length + t("idphoto.guide.sheets")]
      ].map(([k, v]) => '<div class="tool-list-row"><span class="tool-list-key">' + escapeHtml(t("idphoto.guide." + k)) + '</span><span class="tool-list-val">' + escapeHtml(v) + "</span></div>").join("");
      if (photo === void 0) return;
      publish({
        name: spec().id + ".png",
        savedMessage: t("idphoto.status.saved"),
        blob: () => new Promise((resolve, reject) => {
          const out = document.createElement("canvas");
          paint(out, 300, true);
          out.toBlob((blob) => blob ? resolve(blob) : reject(new Error(t("idphoto.status.badImage"))), "image/png");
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
          zoom = 1;
          offset = { x: 0, y: 0 };
          $("#ipZoom").value = "100";
          render();
          say(t("idphoto.status.ready"), "ok");
          resolve(true);
        };
        image.onerror = () => {
          say(t("idphoto.status.badImage"), "error");
          resolve(false);
        };
        image.src = url;
      });
    }
    container.querySelectorAll("select").forEach((el) => el.addEventListener("change", render));
    $("#ipZoom").addEventListener("input", () => {
      zoom = Number($("#ipZoom").value) / 100;
      $("#ipZoomVal").textContent = $("#ipZoom").value + "%";
      render();
    });
    canvas.addEventListener("pointerdown", (event) => {
      dragging = { x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
      canvas.style.cursor = "grabbing";
    });
    canvas.addEventListener("pointermove", (event) => {
      if (dragging === void 0) return;
      offset.x += (event.clientX - dragging.x) / view;
      offset.y += (event.clientY - dragging.y) / view;
      dragging = { x: event.clientX, y: event.clientY };
      render();
    });
    canvas.addEventListener("pointerup", (event) => {
      dragging = void 0;
      canvas.releasePointerCapture(event.pointerId);
      canvas.style.cursor = "grab";
    });
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", t("idphoto.a11y.canvas"));
    canvas.addEventListener("keydown", (event) => {
      const step = (event.shiftKey ? 12 : 3) / view;
      let dx = 0;
      let dy = 0;
      if (event.key === "ArrowLeft") dx = -step;
      else if (event.key === "ArrowRight") dx = step;
      else if (event.key === "ArrowUp") dy = -step;
      else if (event.key === "ArrowDown") dy = step;
      else return;
      event.preventDefault();
      offset.x += dx;
      offset.y += dy;
      render();
    });
    $("#ipSheet").onclick = () => {
      if (photo === void 0) return;
      const one = document.createElement("canvas");
      paint(one, 300, true);
      const s = spec();
      const layout = sheet(s, $("#ipPaper").value, 300);
      const out = document.createElement("canvas");
      out.width = layout.widthPx;
      out.height = layout.heightPx;
      const ctx = out.getContext("2d");
      if (ctx === null) return;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, out.width, out.height);
      for (const slot of layout.slots) {
        ctx.drawImage(one, slot.x, slot.y, slot.w, slot.h);
        ctx.strokeStyle = "rgba(0,0,0,.25)";
        ctx.lineWidth = 1;
        ctx.strokeRect(slot.x + 0.5, slot.y + 0.5, slot.w, slot.h);
      }
      out.toBlob((blob) => {
        if (blob === null) return;
        download(blob, spec().id + "-sheet.png");
        say(t("idphoto.status.sheet", { n: layout.slots.length }), "ok");
      }, "image/png");
    };
    render();
    return { load };
  }
  defineTool({
    id: "idphoto",
    namespace: "idphoto",
    tabLabel: () => t("idphoto.tab", void 0, "\uC99D\uBA85\uC0AC\uC9C4"),
    ids: { drop: "ipDrop", file: "ipFile", status: "ipStatus", save: "ipSave" },
    accept: "image/*",
    live: true,
    dropLabel: () => t("idphoto.label.file"),
    dropHint: () => t("idphoto.status.idle"),
    saveLabel: () => t("idphoto.btn.save"),
    resultActions: () => `<button class="btn btn-ghost" id="ipSheet">${escapeHtml(t("idphoto.btn.sheet"))}</button>`,
    body: () => `
    <div class="tool-chips">
    <div>
      <label class="field-label" for="ipSpec">${escapeHtml(t("idphoto.label.spec"))}</label>
      <select id="ipSpec" name="spec" aria-label="${escapeHtml(t("idphoto.label.spec"))}">
        ${SPECS.map((s) => `<option value="${s.id}">${escapeHtml(t("idphoto.country." + s.country) + ", " + t("idphoto.use." + s.use) + "  " + s.widthMm + "\xD7" + s.heightMm + "mm")}</option>`).join("")}
      </select>
    </div>
    <div>
      <label class="field-label" for="ipBg">${escapeHtml(t("idphoto.label.background"))}</label>
      <select id="ipBg" name="background" aria-label="${escapeHtml(t("idphoto.label.background"))}">
        ${BACKGROUNDS.map(([key]) => `<option value="${key}">${escapeHtml(t("idphoto.bg." + key))}</option>`).join("")}
      </select>
    </div>
      <div>
    <label class="field-label" for="ipPaper">${escapeHtml(t("idphoto.label.paper"))}</label>
    <select id="ipPaper" name="paper" aria-label="${escapeHtml(t("idphoto.label.paper"))}">
      <option value="4x6">4\xD76 in</option>
      <option value="5x7">5\xD77 in</option>
      <option value="a4">A4</option>
    </select>
      </div>
    </div>
    <div style="display:flex; gap:16px; flex-wrap:wrap;">
      <div>
        <canvas id="ipCanvas" style="border-radius:var(--radius-lg); border:1px solid var(--border); touch-action:none; cursor:grab;"></canvas>
        <div style="margin-top:var(--space-sm);">
          <div class="tool-sublabel">${escapeHtml(t("idphoto.label.zoom"))} <span id="ipZoomVal" class="range-value">100%</span></div>
          <input type="range" id="ipZoom" name="zoom" aria-label="${escapeHtml(t("idphoto.label.zoom"))}" min="20" max="400" value="100" style="width:260px;">
        </div>
      </div>
      <div style="flex:1; min-width:220px;">
        <div id="ipGuide" class="tool-list"></div>
      </div>
    </div>
    <p class="tool-hint">${escapeHtml(t("idphoto.note.rules"))}</p>`,
    result: () => "",
    setup
  });
})();
