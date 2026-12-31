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

  // src/widgets/imageedit.ts
  var esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  (function() {
    Mdd.injectCSS("imageedit", `
        .ie-layout { display:flex; flex-direction:column; height:100%; gap:0; }

        /* \uC704 \uB760 */
        .ie-toolbar {
            display:flex; align-items:center; gap:10px; min-height:60px; padding:0 16px;
            background:var(--k-glass); flex-wrap:wrap;
        }
        .ie-toolbar-group { display:flex; gap:8px; align-items:center; }
        .ie-toolbar-sep { width:0; }
        .ie-tb-btn {
            display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:40px; padding:0 16px;
            border:0; border-radius:20px; background:var(--k-faint); color:var(--text-primary);
            font:600 14px/1.2 var(--font-sans); cursor:pointer; white-space:nowrap; transition:background var(--k-quick);
        }
        .ie-tb-btn:hover { background:var(--k-faint-hi); }
        .ie-tb-btn:disabled { opacity:0.36; cursor:not-allowed; }
        .ie-tb-btn.accent { background:var(--k-line); color:var(--k-on-line); font-weight:700; }
        .ie-tb-btn.accent:hover { background:#fff; }
        #ieUndoBtn, #ieRedoBtn { width:38px; min-height:38px; padding:0; background:none; }
        #ieUndoBtn:hover, #ieRedoBtn:hover { background:var(--k-faint); }
        #ieExportBtn { position:relative; padding:0 46px 0 18px; box-shadow:0 5px 12px rgba(0,0,0,0.36); }
        #ieExportBtn::after { content:''; position:absolute; right:5px; top:5px; width:30px; height:30px; border-radius:50%; background:var(--k-n0); }
        #ieExportBtn::before { position:absolute; z-index:1; right:12px; top:12px; width:16px; height:16px; background:var(--k-n5); }
        .ie-toolbar .ie-spacer { flex:1; }
        .ie-size-label {
            font-size:13px; font-variant-numeric:tabular-nums; color:var(--text-secondary);
            max-width:min(46vw, 560px); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
        }

        /* Import dropdown */
        .ie-dropdown { position:relative; }
        .ie-dropdown-menu {
            display:none; position:absolute; top:100%; right:0; margin-top:8px; z-index:100;
            min-width:260px; padding:6px 0; background:var(--ke-pop); white-space:nowrap;
            -webkit-backdrop-filter:blur(18px) saturate(1.3); backdrop-filter:blur(18px) saturate(1.3);
            box-shadow:0 16px 40px rgba(0,0,0,0.55);
        }
        .ie-dropdown-menu.open { display:block; }
        .ie-dropdown-item {
            display:flex; align-items:center; gap:12px; width:100%; min-height:42px; padding:0 16px;
            border:none; background:none; color:var(--text-primary);
            font:600 14px/1.2 var(--font-sans); cursor:pointer; text-align:left;
        }
        .ie-dropdown-item::before { background:var(--text-secondary); }
        .ie-dropdown-item:hover { background:var(--k-faint); }

        /* Body (tool sidebar + canvas) */
        .ie-body { display:flex; flex:1; overflow:hidden; }

        /* \uB3C4\uAD6C \uC5F4. \uC544\uC774\uCF58\uACFC \uC774\uB984\uC774 \uB298 \uBCF4\uC784 */
        .ie-tools {
            width:96px; flex-shrink:0; display:flex; flex-direction:column;
            padding:8px 0; background:var(--k-glass); overflow:hidden auto;
        }
        .ie-tool-btn {
            width:100%; min-height:62px; box-sizing:border-box; flex-shrink:0;
            display:flex; flex-direction:column; align-items:center; justify-content:center; gap:5px;
            padding:0 4px; border:0; background:none; color:var(--k-sub); cursor:pointer;
            font:600 13px/1.2 var(--font-sans); text-align:center;
        }
        .ie-tool-icon { --ic:22px; }
        .ie-tool-label { white-space:nowrap; }
        .ie-tool-btn:hover { color:var(--text-primary); background:var(--k-faint); }
        .ie-tool-btn.active {
            color:var(--text-primary); background:linear-gradient(90deg, transparent -40%, var(--k-core-hi));
            box-shadow:inset calc(var(--k-mark) * -1) 0 0 var(--k-line);
        }

        /* Canvas + options (options = \uC6B0\uCE21 \uC0AC\uC774\uB4DC\uBC14) */
        .ie-canvas-area {
            flex:1; display:flex; flex-direction:row; min-height:0; overflow:hidden;
        }
        .ie-canvas-wrap {
            flex:1; min-width:0; min-height:0; position:relative; overflow:hidden;
        }
        .ie-canvas-wrap.ie-view-grab { cursor:grab; }
        .ie-canvas-wrap.ie-view-grabbing { cursor:grabbing; }
        .ie-pan-zoom {
            position:absolute; left:50%; top:50%;
            will-change:transform;
            z-index:1;
        }
        .ie-pan-inner {
            position:relative; display:inline-block; line-height:0; vertical-align:middle;
        }
        .ie-pan-inner #ieCanvas {
            display:block; max-width:min(92vw, 1600px); max-height:min(88vh, 1100px);
            width:auto; height:auto; object-fit:contain;
            box-shadow:0 24px 56px rgba(0,0,0,0.5);
        }
        /* \uBE44\uCE58\uB294 \uC790\uB9AC\uB294 \uADF8\uB9BC \uC548\uC5D0\uC11C\uB9CC \uBB34\uCC44\uC0C9 \uBB34\uB2AC */
        .ie-pan-inner #ieCanvas:not([width="0"]) {
            background:repeating-conic-gradient(#97a0a6 0 25%, #d4d5cb 0 50%) 0 0/16px 16px;
        }
        .ie-pan-inner .ie-brush-overlay,
        .ie-pan-inner .ie-caption-overlay,
        .ie-pan-inner .ie-sticker-overlay,
        .ie-pan-inner .ie-crop-overlay {
            position:absolute; left:0; top:0;
        }
        /* EXIF: \uD3B8\uC9D1 \uC601\uC5ED(\uCCB4\uD06C \uBB34\uB2AC \uB798\uD37C) \uC88C\uC0C1\uB2E8 \uACE0\uC815. \uC774\uBBF8\uC9C0 \uC90C/\uD32C\uACFC \uBB34\uAD00 */
        .ie-canvas-wrap > .ie-exif-overlay {
            position:absolute; left:16px; top:16px; z-index:6;
            max-width:min(300px, 42vw); max-height:min(220px, 38vh);
            overflow:auto; padding:12px 14px; margin:0;
            font-size:var(--font-size-3xs); line-height:1.45; font-family:var(--font-mono, ui-monospace, monospace);
            color:var(--k-n4); text-align:left; white-space:pre-wrap; word-break:break-word;
            background:var(--ke-pop); -webkit-backdrop-filter:blur(18px); backdrop-filter:blur(18px); box-shadow:0 8px 20px rgba(0,0,0,0.3);
            pointer-events:auto;
        }
        .ie-exif-locate-hint {
            font-size:var(--font-size-2xs); color:var(--text-tertiary);
            white-space:nowrap; margin-left:10px; font-weight:400;
        }
        .ie-pan-inner .ie-mask-preview-overlay { z-index:40; }
        .ie-cv-lightbox {
            display:none; position:fixed; inset:0; z-index:100000;
            box-sizing:border-box; margin:0; padding:0;
            min-height:100vh; min-height:100dvh;
            background:rgba(0,0,0,0.92); backdrop-filter:blur(4px); cursor:pointer;
        }
        .ie-cv-lightbox.open {
            display:grid; grid-template:1fr / 1fr; place-items:stretch;
        }
        .ie-cv-lightbox-fill {
            grid-area:1 / 1; min-width:0; min-height:0;
            display:grid; grid-template:1fr / 1fr; position:relative;
        }
        .ie-cv-lightbox-inner {
            grid-area:1 / 1; min-width:0; min-height:0;
            display:grid; place-items:stretch;
        }
        .ie-cv-lightbox-inner img {
            grid-area:1 / 1; box-sizing:border-box;
            width:100%; height:100%; min-width:0; min-height:0;
            object-fit:contain; object-position:center;
            pointer-events:none; user-select:none;
        }
        .ie-cv-lightbox-bar {
            grid-area:1 / 1; align-self:end; justify-self:start;
            z-index:2; pointer-events:auto; cursor:default;
            display:flex; flex-direction:column; align-items:flex-start; gap:8px;
            margin:14px 16px; padding:8px 10px;
            background:rgba(13,14,17,0.6); backdrop-filter:blur(18px);
            max-width:min(92vw, 480px);
        }
        .ie-cv-lb-btn-row { display:flex; flex-wrap:wrap; gap:6px; }
        .ie-cv-lb-meta {
            font-size:var(--font-size-3xs); font-family:var(--font-mono, ui-monospace, monospace);
            color:rgba(255,255,255,0.78); line-height:1.4; white-space:normal; word-break:break-all;
        }
        .ie-cv-lb-btn {
            margin:0; min-height:36px; padding:0 16px; border:0; background:var(--k-faint); color:var(--k-sub);
            font:600 14px/1.2 var(--font-sans); cursor:pointer;
        }
        .ie-cv-lb-btn:hover { background:var(--k-faint-hi); }
        .ie-cv-lb-btn.ie-cv-lb-active {
            color:var(--text-primary); background:var(--ke-on); box-shadow:var(--ke-on-line);
        }
        .ie-cv-fmt {
            display:inline-flex; align-items:center; justify-content:center; flex:1; min-height:42px;
            background:var(--k-faint); color:var(--k-sub); font:600 14px/1.2 var(--font-sans); cursor:pointer;
        }
        .ie-cv-fmt input { position:absolute; opacity:0; pointer-events:none; }
        .ie-cv-fmt:hover { color:var(--text-primary); background:var(--k-faint-hi); }
        .ie-cv-fmt:has(input:focus-visible) { outline:2px solid var(--k-line); outline-offset:2px; }
        .ie-cv-fmt.ie-cv-off { opacity:0.4; pointer-events:none; }
        .ie-cv-fmt:has(input:checked) { color:var(--text-primary); background:var(--ke-on); box-shadow:var(--ke-on-line); }
        .ie-placeholder {
            display:flex; flex-direction:column; align-items:center; justify-content:center;
            gap:8px; color:var(--k-off); text-align:center;
            position:absolute; inset:16px; z-index:5; cursor:pointer;
            background:var(--k-solid); box-shadow:inset 0 14px 26px -12px rgba(0,0,0,0.7);
        }
        .ie-placeholder:hover { background:#1d2025; }
        .ie-placeholder-icon { --ic:38px; margin-bottom:6px; color:var(--k-sub); }
        .ie-placeholder-text { font-size:17px; font-weight:650; color:var(--text-primary); }
        .ie-placeholder-sub { font-size:13px; line-height:1.7; }

        /* Crop overlay */
        .ie-crop-overlay {
            position:absolute; pointer-events:none; display:none;
        }
        .ie-crop-overlay.active { display:block; pointer-events:auto; }
        .ie-crop-region {
            position:absolute; box-shadow:0 0 0 2px var(--k-line), 0 0 0 9999px rgba(13,14,17,0.56); cursor:move;
        }
        .ie-crop-handle { position:absolute; width:24px; height:24px; border:0 solid var(--k-line); }
        .ie-crop-handle.nw { top:-6px; left:-6px; border-width:6px 0 0 6px; cursor:nw-resize; }
        .ie-crop-handle.ne { top:-6px; right:-6px; border-width:6px 6px 0 0; cursor:ne-resize; }
        .ie-crop-handle.sw { bottom:-6px; left:-6px; border-width:0 0 6px 6px; cursor:sw-resize; }
        .ie-crop-handle.se { bottom:-6px; right:-6px; border-width:0 6px 6px 0; cursor:se-resize; }

        /* Options. \uC6B0\uCE21 \uC0AC\uC774\uB4DC\uBC14 (\uC881\uC740 \uD3ED\uC5D0\uC11C \uC904\uBC14\uAFC8) */
        .ie-options {
            box-sizing:border-box;
            width:min(300px, 36vw); min-width:240px; max-width:100%;
            flex-shrink:0; align-self:stretch; min-height:0;
            padding:20px;
            display:flex; flex-direction:row; flex-wrap:wrap;
            align-items:center; align-content:flex-start; gap:10px;
            overflow-x:hidden; overflow-y:auto;
            -webkit-overflow-scrolling:touch;
            background:var(--k-glass);
        }
        .ie-options > .field-label { white-space:normal; max-width:100%; line-height:1.4; }
        .ie-options .ie-opt-row,
        .ie-options-stack {
            flex:1 1 100%; width:100%; min-width:0; box-sizing:border-box;
        }
        .ie-options .ie-opt-row { display:flex; flex-wrap:wrap; align-items:center; gap:10px; }
        .ie-options .field-label.is-inline:is(:has(+ .ie-opt-btn), :has(+ .ie-cv-fmt), :has(+ .ie-filter-grid)) { flex:1 1 100%; }
        .ie-options .field-label.is-inline:has(> strong) { display:block; }
        .ie-options > .ie-filter-grid { flex:1 1 100%; width:100%; }
        .ie-opt-input { width:78px; }
        textarea.ie-opt-input { width:100%; }
        .ie-options .ie-opt-range { flex:1 1 120px; min-width:0; }
        /* \uC774\uB984 \uD55C \uC904, \uADF8 \uC544\uB798 \uB9C9\uB300\uC640 \uAC12 */
        .ie-options .field-label.is-inline:has(+ .ie-opt-range) { flex:1 1 100%; margin-top:6px; }
        .ie-opt-range-val { min-width:44px; font-size:14px; font-weight:700; font-variant-numeric:tabular-nums; text-align:right; color:var(--text-primary); }
        #ieAdj_brightness { --g:linear-gradient(90deg, #0d0e11, #f8f5ec); }
        #ieAdj_contrast { --g:linear-gradient(90deg, #97a0a6 20%, #0d0e11 50%, #f8f5ec 50.5%); }
        #ieAdj_saturate { --g:linear-gradient(90deg, #97a0a6, #e29a5e, #c66561); }
        #ieAdj_hue { --g:linear-gradient(90deg, #0398a1, #458ace, #8378cd, #c66561, #e29a5e, #329c69, #0398a1); }
        #ieAdj_sharpen { --g:linear-gradient(90deg, #2b2e34, #d4d5cb); }
        .ie-options > .ie-toolbar-sep { flex:1 1 100%; height:4px; }
        .ie-opt-btn {
            min-height:42px; padding:0 14px; border:0; background:var(--k-faint); color:var(--k-sub);
            font:600 14px/1.2 var(--font-sans); cursor:pointer;
        }
        .ie-options > .ie-opt-btn { flex:1 1 72px; display:inline-flex; align-items:center; justify-content:center; gap:8px; }
        #ieAdjReset { flex:1 1 100%; }
        .ie-opt-btn:hover { color:var(--text-primary); background:var(--k-faint-hi); }
        .ie-opt-btn:disabled { opacity:0.42; pointer-events:none; }
        .ie-opt-btn.active { color:var(--text-primary); background:var(--ke-on); box-shadow:var(--ke-on-line); }
        /* \uCEA1\uC158 \uBAA8\uC591 \uACAC\uBCF8 */
        .ie-cap { display:grid; place-items:center; width:38px; height:26px; font-size:19px; font-weight:800; line-height:1; }
        .ie-cap[data-cap=impact] { color:#000; -webkit-text-stroke:3px #fff; paint-order:stroke fill; }
        .ie-cap[data-cap=subtitle] { color:#ff0; -webkit-text-stroke:3px #000; paint-order:stroke fill; }
        .ie-cap[data-cap=bubble] { color:#000; font-size:15px; background:#fff; border-radius:9px; }
        .ie-cap[data-cap=bar] { color:#fff; font-size:15px; background:rgba(0,0,0,0.7); }
        /* \uCE60\uD558\uB294 \uC0C9\uC774 \uACE7 \uB2E8\uCD94\uC758 \uD45C\uC2DC. \uBE68\uAC15\uC740 \uC9C0\uC6C0, \uCD08\uB85D\uC740 \uB0A8\uAE40 */
        #ieBrushBg::before, #ieBrushFg::before { content:''; display:inline-block; width:10px; height:10px; margin-right:8px; border-radius:50%; background:var(--k-red1); }
        #ieBrushFg::before { background:var(--k-green1); }
        /* \uC774 \uB3C4\uAD6C\uC758 \uACB0\uACFC\uB97C \uADF8\uB9BC\uC5D0 \uAD73\uD788\uB294 \uB2E8\uCD94. \uD06C\uB9BC \uC54C\uC57D\uC740 \uB0B4\uBCF4\uB0B4\uAE30 \uD558\uB098 */
        #ktMain .ie-apply-btn {
            display:inline-flex; align-items:center; justify-content:center; gap:8px; flex:1 1 100%; width:100%; min-height:40px; margin-top:6px;
            border:0; border-radius:20px; background:var(--k-faint-hi); color:var(--text-primary); font:700 14px/1.2 var(--font-sans); cursor:pointer;
        }
        #ktMain .ie-apply-btn:hover { background:rgba(248,245,236,0.3); }

        /* Filter grid */
        .ie-filter-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; }
        .ie-filter-card {
            display:flex; flex-direction:column; align-items:center; gap:7px;
            padding:0 0 9px; background:var(--k-faint); color:var(--k-sub); cursor:pointer;
        }
        .ie-filter-card:hover { color:var(--text-primary); background:var(--k-faint-hi); }
        .ie-filter-card.active { color:var(--text-primary); background:var(--ke-on); box-shadow:var(--ke-on-line); }
        .ie-filter-thumb { width:100%; aspect-ratio:4/3; object-fit:cover; background:rgba(0,0,0,0.4); }
        .ie-filter-name { font-size:13px; font-weight:600; text-align:center; }

        /* Mask preview overlay */
        .ie-mask-preview-overlay {
            display:none; position:absolute; inset:0; z-index:50;
            flex-direction:column; align-items:center; justify-content:center;
            background:var(--bg-primary); padding:12px;
        }
        .ie-mask-preview-overlay.active { display:flex; }
        .ie-mask-preview-box {
            display:flex; flex-direction:column; align-items:center;
            max-width:95%; max-height:95%; box-shadow:0 2px 16px rgba(0,0,0,0.4);
            border-radius:var(--radius-lg); overflow:hidden; background:var(--bg-secondary);
        }
        .ie-mask-preview-imgwrap {
            position:relative; flex:1; min-height:0; display:flex; align-items:center; justify-content:center;
        }
        .ie-mask-preview-inner {
            position:relative; overflow:hidden;
        }
        .ie-mask-preview-layer {
            position:absolute; top:0; left:0; width:100%; height:100%;
        }
        .ie-mask-preview-layer canvas {
            position:absolute; top:0; left:0; display:block; pointer-events:none;
        }
        .ie-mask-preview-divider {
            position:absolute; top:0; bottom:0; width:4px; background:var(--k-line);
            cursor:ew-resize; z-index:10; box-shadow:0 0 10px rgba(0,0,0,0.5);
            transform:translateX(-50%);
        }
        .ie-mask-preview-divider::before {
            content:''; position:absolute; top:50%; left:50%; transform:translate(-50%,-50%);
            width:32px; height:32px; background:var(--k-line); border-radius:50%; box-shadow:0 3px 8px rgba(0,0,0,0.36);
        }
        .ie-mask-preview-sliderrow {
            display:flex; align-items:center; gap:10px; padding:10px 12px;
            width:100%; box-sizing:border-box; background:var(--bg-tertiary);
        }
        .ie-mask-preview-sliderrow span { font-size:var(--font-size-3xs); color:var(--text-secondary); white-space:nowrap; }
        .ie-mask-preview-sliderrow input[type="range"] { flex:1; min-width:80px; accent-color:var(--accent); }
        .ie-mask-preview-close {
            min-height:32px; padding:0 14px; border:none; border-radius:16px;
            background:var(--k-faint-hi); color:var(--text-primary); cursor:pointer; font-size:var(--font-size-2xs);
        }

        /* URL dialog */
        .ie-url-dialog {
            display:none; position:fixed; inset:0; z-index:200;
            background:rgba(13,14,17,0.6); backdrop-filter:blur(6px);
            align-items:center; justify-content:center;
        }
        .ie-url-dialog.open { display:flex; }
        .ie-url-dialog-box {
            background:var(--k-solid); box-shadow:0 24px 60px rgba(0,0,0,0.6); padding:24px; width:400px; max-width:90vw;
        }
        .ie-url-dialog-title { font-size:17px; font-weight:700; margin-bottom:12px; }
        .ie-url-dialog-input {
            width:100%;
        }
        .ie-url-dialog-actions { display:flex; gap:8px; margin-top:14px; justify-content:flex-end; }

        /* Library picker dialog */
        .ie-lib-dialog {
            display:none; position:fixed; inset:0; z-index:200;
            background:rgba(13,14,17,0.6); backdrop-filter:blur(6px);
            align-items:center; justify-content:center;
        }
        .ie-lib-dialog.open { display:flex; }
        .ie-lib-dialog-box {
            background:var(--k-solid); box-shadow:0 24px 60px rgba(0,0,0,0.6); padding:24px; width:560px; max-width:92vw; max-height:80vh;
            display:flex; flex-direction:column;
        }
        .ie-lib-dialog-title { font-size:17px; font-weight:700; margin-bottom:12px; }
        .ie-lib-grid {
            display:grid; grid-template-columns:repeat(auto-fill, minmax(100px,1fr));
            gap:8px; overflow-y:auto; flex:1; padding:2px;
        }
        .ie-lib-thumb-card {
            aspect-ratio:1; overflow:hidden; cursor:pointer;
        }
        .ie-lib-thumb-card:hover { box-shadow:0 0 0 3px var(--k-line); }
        .ie-lib-thumb-card img { width:100%; height:100%; object-fit:cover; display:block; }
        .ie-lib-empty { text-align:center; color:var(--text-tertiary); padding:40px 20px; font-size:var(--font-size-sm); }

        /* Drop zone highlight */
        .ie-canvas-wrap.dragover::after {
            content:'\uC774\uBBF8\uC9C0\uB97C \uC5EC\uAE30\uC5D0 \uB193\uC73C\uC138\uC694'; position:absolute; inset:0;
            display:flex; align-items:center; justify-content:center;
            background:rgba(13,14,17,0.6); box-shadow:inset 0 0 0 3px var(--k-line); font-size:17px; color:var(--text-primary);
            font-weight:650; z-index:50; pointer-events:none;
        }

        /* Size warning dialog */
        .ie-warn-dialog {
            display:none; position:fixed; inset:0; z-index:200;
            background:rgba(13,14,17,0.6); backdrop-filter:blur(6px);
            align-items:center; justify-content:center;
        }
        .ie-warn-dialog.open { display:flex; }
        .ie-warn-dialog-box {
            background:var(--k-solid); box-shadow:0 24px 60px rgba(0,0,0,0.6); padding:24px; width:400px; max-width:90vw;
        }
        .ie-warn-dialog-title { font-size:17px; font-weight:700; margin-bottom:8px; }
        .ie-warn-dialog-text { font-size:var(--font-size-xs); color:var(--text-secondary); margin-bottom:14px; line-height:1.6; }
        .ie-warn-dialog-actions { display:flex; gap:8px; justify-content:flex-end; }

        /* Background removal overlay */
        .ie-rembg-overlay {
            position:absolute; inset:0; z-index:60;
            display:flex; flex-direction:column; align-items:center; justify-content:center;
            background:rgba(0,0,0,0.6); backdrop-filter:blur(3px); gap:14px;
        }
        .ie-rembg-spinner {
            width:40px; height:40px; border:3px solid rgba(248,245,236,0.16);
            border-top-color:var(--k-line); border-radius:50%;
            animation:ie-spin 0.8s linear infinite;
        }
        @keyframes ie-spin { to { transform:rotate(360deg); } }
        .ie-rembg-status { color:#fff; font-size:var(--font-size-sm); font-weight:500; text-align:center; line-height:1.5; }
        .ie-rembg-bar-wrap {
            width:220px; height:6px; background:rgba(255,255,255,0.15); border-radius:var(--radius-sm); overflow:hidden;
        }
        .ie-rembg-bar {
            height:100%; background:var(--accent); border-radius:var(--radius-sm); transition:width 0.3s;
            width:100%; transform-origin:left;
            animation:ie-pulse 1.5s ease-in-out infinite;
        }
        .ie-rembg-bar.determinate { animation:none; }
        @keyframes ie-pulse {
            0%,100% { transform:scaleX(0.15); opacity:0.5; }
            50% { transform:scaleX(1); opacity:1; }
        }
        .ie-rembg-note { font-size:var(--font-size-2xs)!important; color:var(--text-tertiary)!important; font-weight:400!important; }

        /* Rembg mode tabs */
        .ie-rembg-tabs { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; width:100%; }
        .ie-rembg-tab {
            display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; min-height:64px; padding:0 4px;
            border:0; background:var(--k-faint); color:var(--k-sub); font:600 13px/1.2 var(--font-sans); white-space:nowrap; cursor:pointer;
        }
        .ie-rembg-tab:hover { color:var(--text-primary); background:var(--k-faint-hi); }
        .ie-rembg-tab.active { color:var(--text-primary); background:var(--ke-on); box-shadow:var(--ke-on-line); }

        /* Brush overlay */
        .ie-brush-overlay {
            position:absolute; cursor:crosshair; touch-action:none; z-index:40;
        }
        .ie-caption-overlay {
            position:absolute; cursor:move; touch-action:none; z-index:35;
            pointer-events:auto;
        }
        .ie-sticker-overlay {
            position:absolute; cursor:move; touch-action:none; z-index:35;
            pointer-events:auto;
        }

        /* Chromakey */
        .ie-chroma-swatch {
            width:32px; height:32px;
            display:inline-block; vertical-align:middle; background:#888;
        }

        @media (max-width:768px) {
            .ie-body { flex-direction:column; }
            .ie-tools { width:100%; flex-direction:row; overflow:auto hidden; padding:0; }
            .ie-tool-btn { width:auto; min-width:68px; min-height:58px; }
            .ie-tool-btn.active { background:var(--ke-on); box-shadow:var(--ke-on-line); }
            .ie-canvas-area { flex-direction:column; }
            .ie-options { width:100%; min-width:0; max-height:min(42vh, 300px); }
        }
    `);
    const MAX_HISTORY = 20;
    const MAX_PIXELS = 4096 * 4096;
    const WARN_PIXELS = 3e3 * 3e3;
    let canvas, ctx;
    let history = [], historyIdx = -1;
    let activeTool = "crop";
    let cropState = null;
    let cropAspect = null;
    let adjustValues = { brightness: 100, contrast: 100, saturate: 100, hue: 0, sharpen: 0 };
    let adjustSnapshot = null;
    let adjustPreviewRaf = 0;
    let ieAdjSrcCanvas = null;
    let ieAdjOffCanvas = null;
    let jpegQuality = 0.92;
    let freeRotateDeg = 0;
    let hasPendingPreview = false;
    let rembgMode = "chroma";
    let rembgModel = "isnet_quint8";
    let rembgOutput = "foreground";
    let rembgMaxSize = 1024;
    let rembgBusy = false;
    let chromaColor = null;
    let chromaTolerance = 30;
    let chromaFeather = 5;
    let brushMode = "bg";
    let brushSize = 20;
    let brushDrawing = false;
    let ieImageSourceMeta = {
      displayName: "",
      sourceBytes: null,
      bytesKind: null,
      sourceNaturalW: null,
      sourceNaturalH: null,
      exifLines: null
    };
    let ieImageLoadGen = 0;
    let ieCvBatchAbort = null;
    let ieCvBatchState = { files: [] };
    let viewPanX = 0;
    let viewPanY = 0;
    let viewZoom = 1;
    let viewDragging = false;
    let viewDragPointerId = null;
    let viewDragStartClientX = 0;
    let viewDragStartClientY = 0;
    let viewStartPanX = 0;
    let viewStartPanY = 0;
    let viewSpaceDown = false;
    const VIEW_ZOOM_MIN = 0.12;
    const VIEW_ZOOM_MAX = 8;
    const IE_CONVERT_STORAGE = "karmolab_imageconvert_settings_v1";
    const IE_CV_DEFAULTS = {
      outFmt: "png",
      quality: 92,
      maxPreset: "",
      maxCustom: 1920,
      bg: "#ffffff",
      fillAlpha: false,
      smoothing: "high"
    };
    let convertPreviewBlob = null;
    let convertPreviewKey = "";
    function pushHistory() {
      if (!canvas || canvas.width === 0) return;
      historyIdx++;
      history.length = historyIdx;
      history.push({
        data: ctx.getImageData(0, 0, canvas.width, canvas.height),
        w: canvas.width,
        h: canvas.height
      });
      if (history.length > MAX_HISTORY) {
        history.shift();
        historyIdx--;
      }
      updateUndoRedoButtons();
    }
    function undo() {
      if (historyIdx <= 0) return;
      historyIdx--;
      restoreFromHistory();
    }
    function redo() {
      if (historyIdx >= history.length - 1) return;
      historyIdx++;
      restoreFromHistory();
    }
    function restoreFromHistory() {
      const snap = history[historyIdx];
      if (!snap) return;
      canvas.width = snap.w;
      canvas.height = snap.h;
      ctx.putImageData(snap.data, 0, 0);
      updateSizeLabel();
      updateUndoRedoButtons();
    }
    function updateUndoRedoButtons() {
      const undoBtn = document.getElementById("ieUndoBtn");
      const redoBtn = document.getElementById("ieRedoBtn");
      if (undoBtn) undoBtn.disabled = historyIdx <= 0;
      if (redoBtn) redoBtn.disabled = historyIdx >= history.length - 1;
    }
    function ieFormatToolbarBytes(n) {
      if (n == null || !Number.isFinite(n) || n < 0) return "";
      if (n < 1024) return n + " B";
      if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
      return (n / (1024 * 1024)).toFixed(n < 10485760 ? 2 : 1) + " MB";
    }
    function ieEstimateDataUrlBytes(dataUrl) {
      if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) return null;
      const comma = dataUrl.indexOf(",");
      if (comma < 0) return null;
      const meta = dataUrl.slice(0, comma);
      const payload = dataUrl.slice(comma + 1);
      if (/;base64/i.test(meta)) {
        const len = payload.replace(/\s/g, "").length;
        return Math.max(0, Math.floor(len * 3 / 4));
      }
      try {
        return new TextEncoder().encode(decodeURIComponent(payload)).length;
      } catch (_) {
        return null;
      }
    }
    function ieFormatMegapixels(w, h) {
      const px = w * h;
      const mp = px / 1e6;
      if (mp < 0.01) return px.toLocaleString() + " px";
      if (mp < 1) {
        const s = mp.toFixed(2).replace(/\.?0+$/, "");
        return s + " MP";
      }
      if (mp < 10) return mp.toFixed(1).replace(/\.0$/, "") + " MP";
      return Math.round(mp) + " MP";
    }
    function ieToolbarSplitFileName(name) {
      const s = (name || "").trim();
      if (!s) return { stem: "", extWithDot: "" };
      const dot = s.lastIndexOf(".");
      if (dot <= 0 || dot >= s.length - 1) return { stem: s, extWithDot: "" };
      const after = s.slice(dot + 1);
      if (!/^[a-zA-Z0-9]{1,12}$/.test(after)) return { stem: s, extWithDot: "" };
      return { stem: s.slice(0, dot), extWithDot: s.slice(dot) };
    }
    function ieDownloadFilenameFromDisplayName(displayName, outExt) {
      let ext = String(outExt || "png").replace(/^\./, "").replace(/[^a-z0-9]/gi, "");
      if (!ext) ext = "png";
      const raw = (displayName || "").trim();
      let base = ieToolbarSplitFileName(raw).stem.trim();
      base = base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim();
      if (!base || base === "." || base === "..") base = t("imageedit.t59");
      if (base.length > 200) base = base.slice(0, 200);
      return base + "." + ext;
    }
    function ieIsJpegArrayBuffer(ab) {
      if (!ab || ab.byteLength < 2) return false;
      const u8 = new Uint8Array(ab, 0, 2);
      return u8[0] === 255 && u8[1] === 216;
    }
    function ieExifU16(u8, off, le) {
      return le ? u8[off] | u8[off + 1] << 8 : u8[off] << 8 | u8[off + 1];
    }
    function ieExifU32(u8, off, le) {
      const a = u8[off], b = u8[off + 1], c = u8[off + 2], d = u8[off + 3];
      return le ? (a | b << 8 | c << 16 | d << 24) >>> 0 : (a << 24 | b << 16 | c << 8 | d) >>> 0;
    }
    function ieExifReadAscii(u8, off, maxLen) {
      let s = "";
      for (let i = 0; i < maxLen && off + i < u8.length; i++) {
        const c = u8[off + i];
        if (c === 0) break;
        if (c >= 32 && c < 127) s += String.fromCharCode(c);
      }
      return s.trim();
    }
    function ieExifFmtShutter(sec) {
      if (!(sec > 0) || !Number.isFinite(sec)) return null;
      if (sec >= 1) return sec.toFixed(1).replace(/\.0$/, "") + " s";
      const inv = Math.round(1 / sec);
      return inv > 0 ? "1/" + inv + " s" : null;
    }
    function ieExifReadU32BE(u8, o) {
      return (u8[o] << 24 | u8[o + 1] << 16 | u8[o + 2] << 8 | u8[o + 3]) >>> 0;
    }
    function ieExifReadU32LE(u8, o) {
      return (u8[o] | u8[o + 1] << 8 | u8[o + 2] << 16 | u8[o + 3] << 24) >>> 0;
    }
    function ieTryExifPayloadToLines(u8, off, byteLen) {
      const end = Math.min(off + byteLen, u8.length);
      if (off + 8 > end) return null;
      if (end >= off + 6 && u8[off] === 69 && u8[off + 1] === 120 && u8[off + 2] === 105 && u8[off + 3] === 102 && u8[off + 4] === 0 && u8[off + 5] === 0) {
        const lines = ieParseExifTiffToLines(u8, off + 6);
        if (lines && lines.length) return lines;
      }
      const b0 = u8[off], b1 = u8[off + 1];
      if (b0 === 73 && b1 === 73 || b0 === 77 && b1 === 77) {
        const lines = ieParseExifTiffToLines(u8, off);
        if (lines && lines.length) return lines;
      }
      return null;
    }
    function ieParseJpegExifLines(ab) {
      if (!ieIsJpegArrayBuffer(ab)) return null;
      const u8 = new Uint8Array(ab);
      let i = 2;
      while (i + 3 < u8.length) {
        if (u8[i] !== 255) {
          i++;
          continue;
        }
        const m = u8[i + 1];
        if (m === 217 || m === 218) break;
        const len = u8[i + 2] << 8 | u8[i + 3];
        if (len < 2 || i + 2 + len > u8.length) break;
        if (m === 225) {
          const start = i + 4;
          const payloadLen = len - 2;
          const lines = ieTryExifPayloadToLines(u8, start, payloadLen);
          if (lines && lines.length) return lines;
        }
        i += 2 + len;
      }
      return null;
    }
    function ieParsePngExifLines(ab) {
      const u8 = new Uint8Array(ab);
      const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10];
      if (u8.length < 32) return null;
      for (let k = 0; k < 8; k++) {
        if (u8[k] !== PNG_SIG[k]) return null;
      }
      let o = 8;
      for (let iter = 0; iter < 256 && o + 12 <= u8.length; iter++) {
        const clen = ieExifReadU32BE(u8, o);
        if (clen > 80 * 1024 * 1024) break;
        if (o + 12 + clen > u8.length) break;
        if (u8[o + 4] === 101 && u8[o + 5] === 88 && u8[o + 6] === 73 && u8[o + 7] === 102) {
          const lines = ieTryExifPayloadToLines(u8, o + 8, clen);
          if (lines && lines.length) return lines;
        }
        o += 12 + clen;
      }
      return null;
    }
    function ieParseWebpExifLines(ab) {
      const u8 = new Uint8Array(ab);
      if (u8.length < 20) return null;
      if (u8[0] !== 82 || u8[1] !== 73 || u8[2] !== 70 || u8[3] !== 70) return null;
      if (u8[8] !== 87 || u8[9] !== 69 || u8[10] !== 66 || u8[11] !== 80) return null;
      const riffSize = ieExifReadU32LE(u8, 4);
      const containerEnd = Math.min(u8.length, 8 + riffSize);
      let o = 12;
      for (let iter = 0; iter < 256 && o + 8 <= containerEnd; iter++) {
        const c0 = u8[o], c1 = u8[o + 1], c2 = u8[o + 2], c3 = u8[o + 3];
        const sz = ieExifReadU32LE(u8, o + 4);
        if (sz > 80 * 1024 * 1024) break;
        const dataOff = o + 8;
        if (dataOff + sz > u8.length) break;
        if (c0 === 69 && c1 === 88 && c2 === 73 && c3 === 70) {
          const lines = ieTryExifPayloadToLines(u8, dataOff, sz);
          if (lines && lines.length) return lines;
        }
        o += 8 + sz + sz % 2;
      }
      return null;
    }
    function ieExtractExifLinesFromArrayBuffer(ab) {
      return ieParseJpegExifLines(ab) || ieParsePngExifLines(ab) || ieParseWebpExifLines(ab);
    }
    function ieParseExifTiffToLines(u8, t0) {
      if (t0 + 8 > u8.length) return null;
      const b0 = u8[t0], b1 = u8[t0 + 1];
      const le = b0 === 73 && b1 === 73;
      if (!le && !(b0 === 77 && b1 === 77)) return null;
      if (ieExifU16(u8, t0 + 2, le) !== 42) return null;
      const ifd0Off = ieExifU32(u8, t0 + 4, le);
      const tags = {};
      function readIFD(ifdRel) {
        const p = t0 + ifdRel;
        if (p + 2 > u8.length) return;
        const n = ieExifU16(u8, p, le);
        for (let k = 0; k < n; k++) {
          const e = p + 2 + k * 12;
          if (e + 12 > u8.length) break;
          const type = ieExifU16(u8, e + 2, le);
          const cnt = ieExifU32(u8, e + 4, le);
          const comp = type === 1 || type === 2 || type === 7 ? 1 : type === 3 ? 2 : type === 4 ? 4 : type === 5 || type === 10 ? 8 : 0;
          if (!comp || cnt < 1) continue;
          const total = cnt * comp;
          const dataOff = total > 4 ? t0 + ieExifU32(u8, e + 8, le) : e + 8;
          if (dataOff + total > u8.length) continue;
          const tag = ieExifU16(u8, e, le);
          if (type === 2) {
            tags[tag] = ieExifReadAscii(u8, dataOff, cnt);
          } else if (type === 3) {
            tags[tag] = ieExifU16(u8, dataOff, le);
          } else if (type === 4) {
            tags[tag] = ieExifU32(u8, dataOff, le);
          } else if (type === 5 || type === 10) {
            const num = ieExifU32(u8, dataOff, le);
            const den = ieExifU32(u8, dataOff + 4, le);
            tags[tag] = den ? num / den : null;
          }
        }
      }
      readIFD(ifd0Off);
      const exOff = tags[34665];
      if (typeof exOff === "number" && exOff > 0) readIFD(exOff);
      const lines = [];
      const make = tags[271] || "";
      const model = tags[272] || "";
      const cam = [make, model].filter(Boolean).join(" ");
      if (cam) lines.push(cam);
      const when = tags[36867] || tags[306];
      if (when) lines.push(when);
      const ori = tags[274];
      if (ori >= 1 && ori <= 8) {
        const om = {
          1: "0\xB0",
          2: t("imageedit.t60"),
          3: "180\xB0",
          4: t("imageedit.t61"),
          5: t("imageedit.t62"),
          6: t("imageedit.t63"),
          7: t("imageedit.t64"),
          8: t("imageedit.t65")
        }[ori];
        if (om) lines.push(t("imageedit.t66") + om);
      }
      const photo = [];
      const exp = tags[33434];
      if (typeof exp === "number" && exp > 0) {
        const es = ieExifFmtShutter(exp);
        if (es) photo.push(es);
      }
      const fn = tags[33437];
      if (typeof fn === "number" && fn > 0) {
        const fv = fn < 10 ? fn.toFixed(1).replace(/\.0$/, "") : String(Math.round(fn * 10) / 10);
        photo.push("f/" + fv);
      }
      const iso = tags[34855];
      if (iso != null && iso > 0) photo.push("ISO " + iso);
      const fl = tags[37386];
      if (typeof fl === "number" && fl > 0) photo.push(Math.round(fl) + " mm");
      const fl35 = tags[41989];
      if (typeof fl35 === "number" && fl35 > 0) photo.push(t("imageedit.t67") + fl35 + " mm");
      if (photo.length) lines.push(photo.join(", "));
      return lines.length ? lines : null;
    }
    function updateExifOverlay() {
      const el = document.getElementById("ieExifOverlay");
      const hint = document.getElementById("ieExifLocateHint");
      if (hint) hint.hidden = !hasImage();
      if (!el) return;
      if (!hasImage()) {
        el.textContent = "";
        el.style.display = "none";
        el.removeAttribute("aria-label");
        return;
      }
      el.style.display = "block";
      const lines = ieImageSourceMeta.exifLines;
      if (lines === null) {
        el.textContent = "EXIF\n\uC77D\uB294 \uC911...";
        el.setAttribute("aria-label", t("imageedit.t68"));
        return;
      }
      if (!lines.length) {
        el.textContent = "EXIF\n\uC774 \uD30C\uC77C\uC5D0\uB294 \uC77D\uC744 \uC218 \uC788\uB294 EXIF\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4.\n(\uCE74\uBA54\uB77C JPEG\uC5D0 \uD754\uD558\uACE0, PNG, WebP, \uC7AC\uC800\uC7A5\uBCF8\uC5D0\uB294 \uC5C6\uC744 \uC218 \uC788\uC5B4\uC694.)\n" + t("imageedit.t69");
        el.setAttribute("aria-label", t("imageedit.t70"));
        return;
      }
      el.textContent = "EXIF\n" + lines.join("\n");
      el.setAttribute("aria-label", t("imageedit.t71"));
    }
    function updateSizeLabel() {
      const el = document.getElementById("ieSizeLabel");
      if (!el) return;
      if (!canvas || canvas.width <= 0) {
        el.textContent = "";
        el.removeAttribute("title");
        ieImageSourceMeta = {
          displayName: "",
          sourceBytes: null,
          bytesKind: null,
          sourceNaturalW: null,
          sourceNaturalH: null,
          exifLines: null
        };
        updateExifOverlay();
        return;
      }
      const w = canvas.width;
      const h = canvas.height;
      const nameRaw = (ieImageSourceMeta.displayName || "").trim();
      const { stem, extWithDot } = ieToolbarSplitFileName(nameRaw);
      const mpStr = ieFormatMegapixels(w, h);
      const px = w * h;
      const uncomp = px * 4;
      let bytesPart = "";
      let bytesTitleExtra = "";
      const sb = ieImageSourceMeta.sourceBytes;
      const bk = ieImageSourceMeta.bytesKind;
      if (sb != null && Number.isFinite(sb) && sb >= 0) {
        const fmt = ieFormatToolbarBytes(sb);
        if (bk === "file") {
          bytesPart = fmt + t("imageedit.t72");
          bytesTitleExtra = "\n\uD30C\uC77C \uC6A9\uB7C9: " + fmt + t("imageedit.t73");
        } else if (bk === "dataUrl") {
          bytesPart = "\u2248" + fmt + t("imageedit.t74");
          bytesTitleExtra = "\ndata URL \uC778\uCF54\uB529 \uAE38\uC774\uB85C \uC7A1\uC740 \uADFC\uC0AC \uC6A9\uB7C9\uC785\uB2C8\uB2E4.";
        } else {
          bytesPart = fmt;
          bytesTitleExtra = "\n\uC6A9\uB7C9: " + fmt;
        }
      } else {
        bytesPart = "\u2248" + ieFormatToolbarBytes(uncomp) + t("imageedit.t75");
        bytesTitleExtra = "\n\uD30C\uC77C \uC6A9\uB7C9\uC744 \uC54C \uC218 \uC5C6\uC5B4, \uD604\uC7AC \uCE94\uBC84\uC2A4 \uD53D\uC140 \uAE30\uC900 \uBB34\uC555\uCD95(RGBA, \uAC00\uB85C\xD7\uC138\uB85C\xD74) \uCD94\uC815\uCE58\uC785\uB2C8\uB2E4. JPEG/PNG \uB4F1 \uC555\uCD95 \uD30C\uC77C\uC740 \uC2E4\uC81C\uBCF4\uB2E4 \uD074 \uC218 \uC788\uC5B4\uC694.";
      }
      const parts = [];
      if (nameRaw) {
        if (extWithDot) {
          const stemMax = 36;
          let stemShown = stem;
          if (stem.length > stemMax) stemShown = stem.slice(0, stemMax - 1) + "...";
          if (stemShown) parts.push(stemShown);
          parts.push(extWithDot);
        } else {
          const nameShort = nameRaw.length > 42 ? nameRaw.slice(0, 41) + "..." : nameRaw;
          parts.push(nameShort);
        }
      }
      parts.push(w + "\xD7" + h);
      parts.push(mpStr);
      parts.push(bytesPart);
      el.textContent = parts.join(", ");
      const mpVal = px / 1e6;
      el.title = (nameRaw ? t("imageedit.t76") + nameRaw + "\n" : "") + t("imageedit.t77") + w + " \xD7 " + h + " px (" + px.toLocaleString() + " \uD654\uC18C)\n" + t("imageedit.t78") + (mpVal < 0.01 ? ". " : mpVal.toFixed(3).replace(/\.?0+$/, "") + " MP") + " (= \uAC00\uB85C\xD7\uC138\uB85C\xF71,000,000)\n" + t("imageedit.t79") + bytesTitleExtra;
    }
    function hasImage() {
      return canvas && canvas.width > 0 && canvas.height > 0 && history.length > 0;
    }
    function requireImage() {
      if (hasImage()) return true;
      Toolbox.showToast(t("imageedit.t80"), "error");
      return false;
    }
    function requireImageForConvertCanvas() {
      if (hasImage()) return true;
      if (window.KarmoLabImageBatch) {
        Toolbox.showToast(
          t("imageedit.t81"),
          "error"
        );
      } else {
        Toolbox.showToast(t("imageedit.t80"), "error");
      }
      return false;
    }
    function updateIePlaceholderForTool() {
      const text = document.querySelector("#iePlaceholder .ie-placeholder-text");
      const sub = document.querySelector("#iePlaceholder .ie-placeholder-sub");
      if (!text || !sub) return;
      if (activeTool === "convert" && window.KarmoLabImageBatch) {
        text.textContent = t("imageedit.t51");
        sub.innerHTML = t("imageedit.t82");
      } else {
        text.textContent = t("imageedit.t51");
        sub.innerHTML = `\uD074\uB9AD, \uB4DC\uB798\uADF8&\uB4DC\uB86D, Ctrl+V \uBD99\uC5EC\uB123\uAE30, \uB610\uB294 '\uAC00\uC838\uC624\uAE30' \uC0AC\uC6A9<br><span style="opacity:0.75">\uBCF4\uAE30: \uD720 \uC90C, \uC2A4\uD398\uC774\uC2A4+\uB4DC\uB798\uADF8 \uB610\uB294 \uAC00\uC6B4\uB370 \uD074\uB9AD\uC73C\uB85C \uC774\uB3D9</span>`;
      }
    }
    function syncIeCvBatchUiFromState() {
      const run = document.getElementById("ieCvBatchRun");
      const status = document.getElementById("ieCvBatchStatus");
      if (status) {
        status.textContent = ieCvBatchState.files.length === 0 ? t("imageedit.label.ieCvBatchStatus") : t("imageedit.t83") + ieCvBatchState.files.length + t("imageedit.t84");
      }
      if (run) run.disabled = ieCvBatchState.files.length === 0;
    }
    function applyImageViewTransform() {
      const pz = document.getElementById("iePanZoom");
      if (!pz) return;
      pz.style.transform = "translate(calc(-50% + " + viewPanX + "px), calc(-50% + " + viewPanY + "px)) scale(" + viewZoom + ")";
    }
    function resetImageView() {
      viewPanX = 0;
      viewPanY = 0;
      viewZoom = 1;
      viewDragging = false;
      const wrap = document.getElementById("ieCanvasWrap");
      if (wrap) {
        wrap.classList.remove("ie-view-grab", "ie-view-grabbing");
      }
      applyImageViewTransform();
    }
    function syncOverlaySizeToCanvas(ov) {
      if (!ov || !canvas) return;
      ov.style.left = "0px";
      ov.style.top = "0px";
      ov.style.width = canvas.offsetWidth + "px";
      ov.style.height = canvas.offsetHeight + "px";
    }
    function closeAllDropdowns() {
      document.querySelectorAll(".ie-dropdown-menu").forEach((m) => m.classList.remove("open"));
    }
    function loadImageFromSrc(src, loadGen) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (loadGen != null && loadGen !== ieImageLoadGen) return;
        const pixels = img.naturalWidth * img.naturalHeight;
        if (pixels > MAX_PIXELS) {
          showSizeWarning(img, true);
          return;
        }
        if (pixels > WARN_PIXELS) {
          showSizeWarning(img, false);
          return;
        }
        if (ieImageSourceMeta.sourceBytes == null && typeof src === "string" && src.startsWith("data:")) {
          const est = ieEstimateDataUrlBytes(src);
          if (est != null && est > 0) {
            ieImageSourceMeta.sourceBytes = est;
            ieImageSourceMeta.bytesKind = "dataUrl";
          }
        }
        commitImageLoad(img);
      };
      img.onerror = () => {
        Toolbox.showToast(t("imageedit.t85"), "error");
        Mdd.linePreset("error", { msg: t("imageedit.t86") });
      };
      img.src = src;
    }
    function commitImageLoad(img) {
      ieImageSourceMeta.sourceNaturalW = img.naturalWidth;
      ieImageSourceMeta.sourceNaturalH = img.naturalHeight;
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      ctx.drawImage(img, 0, 0);
      history = [];
      historyIdx = -1;
      pushHistory();
      updateSizeLabel();
      updateExifOverlay();
      hidePlaceholder();
      resetImageView();
      selectTool(activeTool);
      Mdd.linePreset("success", { mood: "happy", msg: t("imageedit.t87") });
    }
    function commitImageLoadDownscaled(img, targetW, targetH) {
      ieImageSourceMeta.sourceNaturalW = img.naturalWidth;
      ieImageSourceMeta.sourceNaturalH = img.naturalHeight;
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.drawImage(img, 0, 0, targetW, targetH);
      history = [];
      historyIdx = -1;
      pushHistory();
      updateSizeLabel();
      updateExifOverlay();
      hidePlaceholder();
      resetImageView();
      selectTool(activeTool);
      Mdd.linePreset("success", { mood: "happy", msg: t("imageedit.t88") });
    }
    function showSizeWarning(img, forceDownscale) {
      const dialog = document.getElementById("ieWarnDialog");
      if (!dialog) {
        commitImageLoad(img);
        return;
      }
      const w = img.naturalWidth, h = img.naturalHeight;
      const mp = ieFormatMegapixels(w, h);
      const maxSide = Math.max(w, h);
      const targetMax = 2048;
      const scale = targetMax / maxSide;
      const dw = Math.round(w * scale), dh = Math.round(h * scale);
      document.getElementById("ieWarnText").innerHTML = t("imageedit.t89") + w + " \xD7 " + h + "</strong> (" + mp + ")<br>" + (forceDownscale ? t("imageedit.t90") + dw + " \xD7 " + dh + t("imageedit.t91") : t("imageedit.t92") + dw + " \xD7 " + dh + "</strong>");
      const btnOrig = document.getElementById("ieWarnOriginal");
      const btnDown = document.getElementById("ieWarnDownscale");
      const btnCancel = document.getElementById("ieWarnCancel");
      if (forceDownscale) {
        btnOrig.style.display = "none";
      } else {
        btnOrig.style.display = "";
      }
      btnOrig.onclick = () => {
        dialog.classList.remove("open");
        commitImageLoad(img);
      };
      btnDown.onclick = () => {
        dialog.classList.remove("open");
        commitImageLoadDownscaled(img, dw, dh);
      };
      btnCancel.onclick = () => {
        dialog.classList.remove("open");
      };
      dialog.onclick = (e) => {
        if (e.target === dialog) dialog.classList.remove("open");
      };
      dialog.classList.add("open");
    }
    function loadImageFromFile(file) {
      if (!file || !file.type.startsWith("image/")) {
        Toolbox.showToast(t("imageedit.t93"), "error");
        return;
      }
      const g = ++ieImageLoadGen;
      ieImageSourceMeta = {
        displayName: file.name && String(file.name).trim() || t("imageedit.t94"),
        sourceBytes: typeof file.size === "number" && file.size >= 0 ? file.size : null,
        bytesKind: "file",
        sourceNaturalW: null,
        sourceNaturalH: null,
        exifLines: null
      };
      file.arrayBuffer().then((ab) => {
        if (g !== ieImageLoadGen) return;
        ieImageSourceMeta.exifLines = ieExtractExifLinesFromArrayBuffer(ab) || [];
        updateExifOverlay();
      }).catch(() => {
        if (g !== ieImageLoadGen) return;
        ieImageSourceMeta.exifLines = [];
        updateExifOverlay();
      });
      const reader = new FileReader();
      reader.onload = (e) => loadImageFromSrc(e.target.result, g);
      reader.readAsDataURL(file);
    }
    function hidePlaceholder() {
      const ph = document.getElementById("iePlaceholder");
      if (ph) ph.style.display = "none";
    }
    const cropRatios = () => [
      { label: t("imageedit.t95"), value: null },
      { label: "1:1", value: 1 },
      { label: "4:3", value: 4 / 3 },
      { label: "3:4", value: 3 / 4 },
      { label: "16:9", value: 16 / 9 },
      { label: "9:16", value: 9 / 16 }
    ];
    function buildCropOptions(container) {
      container.innerHTML = "";
      cropRatios().forEach((r) => {
        const btn = document.createElement("button");
        btn.className = "ie-opt-btn" + (cropAspect === r.value ? " active" : "");
        btn.textContent = r.label;
        btn.onclick = () => {
          cropAspect = r.value;
          container.querySelectorAll(".ie-opt-btn").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          if (hasImage()) {
            destroyCrop();
            initCrop();
          }
        };
        container.appendChild(btn);
      });
      const sep = document.createElement("span");
      sep.className = "ie-toolbar-sep";
      container.appendChild(sep);
      const info = document.createElement("span");
      info.className = "field-label is-inline";
      info.textContent = t("imageedit.t96");
      info.id = "ieCropInfo";
      container.appendChild(info);
      const applyBtn = document.createElement("button");
      applyBtn.className = "btn btn-accent ie-apply-btn";
      applyBtn.textContent = t("imageedit.t97");
      applyBtn.onclick = applyCrop;
      container.appendChild(applyBtn);
    }
    function buildResizeOptions(container) {
      container.innerHTML = `
            <span class="field-label is-inline">${esc(t("imageedit.t12"))}</span>
            <input type="number" class="ie-opt-input" id="ieResizeW" min="1">
            <span class="field-label is-inline">${esc(t("imageedit.t13"))}</span>
            <input type="number" class="ie-opt-input" id="ieResizeH" min="1">
            <label style="display:flex;align-items:center;gap:4px;cursor:pointer;">
                <input type="checkbox" class="ie-opt-check" id="ieResizeLock" checked>
                <span class="field-label is-inline">${esc(t("imageedit.t14"))}</span>
            </label>
            <span class="ie-toolbar-sep"></span>
            <button class="ie-opt-btn" data-pct="50">50%</button>
            <button class="ie-opt-btn" data-pct="75">75%</button>
            <button class="ie-opt-btn" data-pct="150">150%</button>
            <button class="ie-opt-btn" data-pct="200">200%</button>
            <button class="btn btn-accent ie-apply-btn" id="ieResizeApply">${esc(t("imageedit.btn.ieResizeApply"))}</button>`;
      requestAnimationFrame(() => {
        if (!hasImage()) return;
        const wInput = document.getElementById("ieResizeW");
        const hInput = document.getElementById("ieResizeH");
        const lockCb = document.getElementById("ieResizeLock");
        const aspect = canvas.width / canvas.height;
        wInput.value = canvas.width;
        hInput.value = canvas.height;
        wInput.oninput = () => {
          if (lockCb.checked) hInput.value = Math.round(parseInt(wInput.value) / aspect) || "";
        };
        hInput.oninput = () => {
          if (lockCb.checked) wInput.value = Math.round(parseInt(hInput.value) * aspect) || "";
        };
        container.querySelectorAll("[data-pct]").forEach((btn) => {
          btn.onclick = () => {
            const p = parseInt(btn.dataset.pct) / 100;
            wInput.value = Math.round(canvas.width * p);
            hInput.value = Math.round(canvas.height * p);
          };
        });
        document.getElementById("ieResizeApply").onclick = applyResize;
      });
    }
    function buildRotateOptions(container) {
      freeRotateDeg = 0;
      container.innerHTML = `
            <button class="ie-opt-btn" id="ieRot90cw">90\xB0</button>
            <button class="ie-opt-btn" id="ieRot90ccw">-90\xB0</button>
            <button class="ie-opt-btn" id="ieRot180">180\xB0</button>
            <button class="ie-opt-btn" id="ieFlipH">${esc(t("imageedit.btn.ieFlipH"))}</button>
            <button class="ie-opt-btn" id="ieFlipV">${esc(t("imageedit.btn.ieFlipV"))}</button>
            <span class="ie-toolbar-sep"></span>
            <span class="field-label is-inline">${esc(t("imageedit.t15"))}</span>
            <input type="range" class="ie-opt-range" id="ieRotRange" min="-180" max="180" value="0">
            <input type="number" class="ie-opt-input" id="ieRotDeg" value="0" min="-360" max="360" style="width:56px;">
            <span class="field-label is-inline">\xB0</span>
            <button class="btn btn-accent ie-apply-btn" id="ieRotApply">${esc(t("imageedit.btn.ieResizeApply"))}</button>`;
      requestAnimationFrame(() => {
        document.getElementById("ieRot90cw").onclick = () => applyRotate(90);
        document.getElementById("ieRot90ccw").onclick = () => applyRotate(-90);
        document.getElementById("ieRot180").onclick = () => applyRotate(180);
        document.getElementById("ieFlipH").onclick = () => applyFlip("h");
        document.getElementById("ieFlipV").onclick = () => applyFlip("v");
        const range = document.getElementById("ieRotRange");
        const degInput = document.getElementById("ieRotDeg");
        const syncPreview = (deg) => {
          freeRotateDeg = deg;
          if (canvas) {
            canvas.style.transform = deg ? "rotate(" + deg + "deg)" : "";
            hasPendingPreview = deg !== 0;
          }
        };
        range.oninput = () => {
          const v = parseInt(range.value);
          degInput.value = v;
          syncPreview(v);
        };
        degInput.oninput = () => {
          const v = parseInt(degInput.value) || 0;
          range.value = Math.max(-180, Math.min(180, v));
          syncPreview(v);
        };
        document.getElementById("ieRotApply").onclick = () => {
          if (!freeRotateDeg) return;
          canvas.style.transform = "";
          hasPendingPreview = false;
          applyFreeRotate(freeRotateDeg);
          freeRotateDeg = 0;
          range.value = 0;
          degInput.value = 0;
        };
      });
    }
    function buildAdjustOptions(container) {
      adjustValues = { brightness: 100, contrast: 100, saturate: 100, hue: 0, sharpen: 0 };
      const sliders = [
        { id: "brightness", label: t("imageedit.opt.luminance"), min: 0, max: 200, val: 100, unit: "%" },
        { id: "contrast", label: t("imageedit.t98"), min: 0, max: 200, val: 100, unit: "%" },
        { id: "saturate", label: t("imageedit.t99"), min: 0, max: 200, val: 100, unit: "%" },
        { id: "hue", label: t("imageedit.t100"), min: -180, max: 180, val: 0, unit: "\xB0" },
        { id: "sharpen", label: t("imageedit.t101"), min: 0, max: 120, val: 0, unit: "" }
      ];
      container.innerHTML = sliders.map((s) => `
            <span class="field-label is-inline">${s.label}${s.suffix || ""}</span>
            <input type="range" class="ie-opt-range" id="ieAdj_${s.id}" min="${s.min}" max="${s.max}" value="${s.val}">
            <span class="ie-opt-range-val" id="ieAdjVal_${s.id}">${s.val}${s.unit}</span>
        `).join("") + t("imageedit.t102");
      requestAnimationFrame(() => {
        sliders.forEach((s) => {
          const range = document.getElementById("ieAdj_" + s.id);
          const valEl = document.getElementById("ieAdjVal_" + s.id);
          range.oninput = () => {
            adjustValues[s.id] = parseInt(range.value, 10);
            valEl.textContent = range.value + s.unit;
            previewAdjust();
          };
        });
        document.getElementById("ieAdjReset").onclick = () => {
          sliders.forEach((s) => {
            document.getElementById("ieAdj_" + s.id).value = s.val;
            document.getElementById("ieAdjVal_" + s.id).textContent = s.val + s.unit;
            adjustValues[s.id] = s.val;
          });
          previewAdjust();
        };
        document.getElementById("ieAdjApply").onclick = applyAdjust;
        captureAdjustSnapshot();
        previewAdjust();
      });
    }
    function cloneImageData(id) {
      return new ImageData(new Uint8ClampedArray(id.data), id.width, id.height);
    }
    function captureAdjustSnapshot() {
      if (!canvas || !ctx || !hasImage()) {
        adjustSnapshot = null;
        return;
      }
      adjustSnapshot = cloneImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
    }
    function ensureIeAdjWorkCanvases(w, h) {
      if (!ieAdjSrcCanvas) {
        ieAdjSrcCanvas = document.createElement("canvas");
        ieAdjOffCanvas = document.createElement("canvas");
      }
      if (ieAdjSrcCanvas.width !== w || ieAdjSrcCanvas.height !== h) {
        ieAdjSrcCanvas.width = ieAdjOffCanvas.width = w;
        ieAdjSrcCanvas.height = ieAdjOffCanvas.height = h;
      }
    }
    const filters = () => [
      { id: "none", name: t("imageedit.t103"), css: "none" },
      { id: "grayscale", name: t("imageedit.t104"), css: "grayscale(100%)" },
      { id: "sepia", name: t("imageedit.t105"), css: "sepia(100%)" },
      { id: "blur", name: t("imageedit.t106"), css: "blur(3px)" },
      { id: "invert", name: t("imageedit.label.ieMaskInvertCb"), css: "invert(100%)" },
      { id: "vintage", name: t("imageedit.t107"), css: "sepia(40%) contrast(90%) brightness(110%) saturate(80%)" },
      { id: "cool", name: t("imageedit.t108"), css: "saturate(80%) hue-rotate(180deg) brightness(105%)" },
      { id: "warm", name: t("imageedit.t109"), css: "sepia(20%) saturate(140%) brightness(105%)" }
    ];
    function buildFilterOptions(container) {
      container.innerHTML = "";
      const grid = document.createElement("div");
      grid.className = "ie-filter-grid";
      filters().forEach((f) => {
        const card = document.createElement("div");
        card.className = "ie-filter-card" + (f.id === "none" ? " active" : "");
        card.dataset.filterId = f.id;
        const thumb = document.createElement("canvas");
        thumb.className = "ie-filter-thumb";
        thumb.width = 48;
        thumb.height = 48;
        if (hasImage()) {
          const tCtx = thumb.getContext("2d");
          tCtx.filter = f.css === "none" ? "" : f.css;
          const scale = Math.min(48 / canvas.width, 48 / canvas.height);
          const w = canvas.width * scale, h = canvas.height * scale;
          tCtx.drawImage(canvas, (48 - w) / 2, (48 - h) / 2, w, h);
        }
        const name = document.createElement("div");
        name.className = "ie-filter-name";
        name.textContent = f.name;
        card.appendChild(thumb);
        card.appendChild(name);
        card.onclick = () => {
          grid.querySelectorAll(".ie-filter-card").forEach((c) => c.classList.remove("active"));
          card.classList.add("active");
          previewFilter(f.css);
        };
        grid.appendChild(card);
      });
      container.appendChild(grid);
      const applyBtn = document.createElement("button");
      applyBtn.className = "btn btn-accent ie-apply-btn";
      applyBtn.textContent = t("imageedit.t110");
      applyBtn.onclick = applyFilter;
      container.appendChild(applyBtn);
    }
    function buildAdjustFilterStr() {
      const { brightness, contrast, saturate, hue } = adjustValues;
      let s = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)`;
      if (hue !== 0) s += ` hue-rotate(${hue}deg)`;
      return s;
    }
    function sharpenImageData(srcData, strength) {
      const w = srcData.width;
      const h = srcData.height;
      if (strength <= 0 || w < 3 || h < 3) return srcData;
      const src = srcData.data;
      const out = new ImageData(w, h);
      const dst = out.data;
      const k = Math.min(1.2, strength / 90);
      const center = 1 + 4 * k;
      const edge = -k;
      const row = w * 4;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (y === 0 || y === h - 1 || x === 0 || x === w - 1) {
            dst[i] = src[i];
            dst[i + 1] = src[i + 1];
            dst[i + 2] = src[i + 2];
            dst[i + 3] = src[i + 3];
            continue;
          }
          for (let c = 0; c < 3; c++) {
            const sum = edge * (src[i - 4 + c] + src[i + 4 + c] + src[i - row + c] + src[i + row + c]) + center * src[i + c];
            dst[i + c] = sum < 0 ? 0 : sum > 255 ? 255 : sum | 0;
          }
          dst[i + 3] = src[i + 3];
        }
      }
      return out;
    }
    function isAdjustPending() {
      const v = adjustValues;
      return v.brightness !== 100 || v.contrast !== 100 || v.saturate !== 100 || v.hue !== 0 || v.sharpen !== 0;
    }
    function runAdjustPreview() {
      if (!canvas || !ctx) return;
      if (!adjustSnapshot) {
        canvas.style.filter = buildAdjustFilterStr();
        hasPendingPreview = isAdjustPending();
        return;
      }
      if (adjustValues.sharpen === 0) {
        ctx.putImageData(adjustSnapshot, 0, 0);
        canvas.style.filter = buildAdjustFilterStr();
      } else {
        canvas.style.filter = "";
        const w = canvas.width;
        const h = canvas.height;
        ensureIeAdjWorkCanvases(w, h);
        const sctx = ieAdjSrcCanvas.getContext("2d");
        const offCtx = ieAdjOffCanvas.getContext("2d");
        sctx.putImageData(adjustSnapshot, 0, 0);
        offCtx.filter = buildAdjustFilterStr();
        offCtx.drawImage(ieAdjSrcCanvas, 0, 0);
        let id = offCtx.getImageData(0, 0, w, h);
        id = sharpenImageData(id, adjustValues.sharpen);
        ctx.putImageData(id, 0, 0);
      }
      hasPendingPreview = isAdjustPending();
    }
    function previewAdjust() {
      if (!canvas) return;
      if (adjustPreviewRaf) cancelAnimationFrame(adjustPreviewRaf);
      adjustPreviewRaf = requestAnimationFrame(() => {
        adjustPreviewRaf = 0;
        runAdjustPreview();
      });
    }
    function applyAdjust() {
      if (!requireImage()) return;
      if (!isAdjustPending()) {
        Toolbox.showToast(t("imageedit.t111"), "info");
        return;
      }
      if (adjustValues.sharpen === 0) {
        applyCanvasFilter(buildAdjustFilterStr());
      } else {
        pushHistory();
      }
      canvas.style.filter = "";
      hasPendingPreview = false;
      adjustValues = { brightness: 100, contrast: 100, saturate: 100, hue: 0, sharpen: 0 };
      captureAdjustSnapshot();
      Toolbox.showToast(t("imageedit.t112"));
    }
    function previewFilter(css) {
      if (!canvas) return;
      canvas.style.filter = css === "none" ? "" : css;
      hasPendingPreview = css !== "none";
    }
    function applyFilter() {
      if (!requireImage()) return;
      const activeCard = document.querySelector(".ie-filter-card.active");
      if (!activeCard) return;
      const fId = activeCard.dataset.filterId;
      const f = filters().find((x) => x.id === fId);
      if (!f || f.id === "none") {
        canvas.style.filter = "";
        return;
      }
      applyCanvasFilter(f.css);
      canvas.style.filter = "";
      Toolbox.showToast(t("imageedit.t113"));
    }
    function applyCanvasFilter(filterStr) {
      const off = document.createElement("canvas");
      off.width = canvas.width;
      off.height = canvas.height;
      const offCtx = off.getContext("2d");
      offCtx.filter = filterStr;
      offCtx.drawImage(canvas, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(off, 0, 0);
      pushHistory();
    }
    function applyResize() {
      if (!requireImage()) return;
      const w = parseInt(document.getElementById("ieResizeW").value);
      const h = parseInt(document.getElementById("ieResizeH").value);
      if (!w || !h || w < 1 || h < 1) {
        Toolbox.showToast(t("imageedit.t114"), "error");
        return;
      }
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      off.getContext("2d").drawImage(canvas, 0, 0, w, h);
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(off, 0, 0);
      pushHistory();
      updateSizeLabel();
      Toolbox.showToast(t("imageedit.t115"));
    }
    function applyRotate(deg) {
      if (!requireImage()) return;
      const radians = deg * Math.PI / 180;
      const absDeg = Math.abs(deg % 360);
      const swap = absDeg === 90 || absDeg === 270;
      const newW = swap ? canvas.height : canvas.width;
      const newH = swap ? canvas.width : canvas.height;
      const off = document.createElement("canvas");
      off.width = newW;
      off.height = newH;
      const offCtx = off.getContext("2d");
      offCtx.translate(newW / 2, newH / 2);
      offCtx.rotate(radians);
      offCtx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
      canvas.width = newW;
      canvas.height = newH;
      ctx.drawImage(off, 0, 0);
      pushHistory();
      updateSizeLabel();
      Toolbox.showToast(deg + t("imageedit.t116"));
    }
    function applyFreeRotate(deg) {
      if (!requireImage()) return;
      const rad = deg * Math.PI / 180;
      const sin = Math.abs(Math.sin(rad)), cos = Math.abs(Math.cos(rad));
      const newW = Math.round(canvas.width * cos + canvas.height * sin);
      const newH = Math.round(canvas.width * sin + canvas.height * cos);
      const off = document.createElement("canvas");
      off.width = newW;
      off.height = newH;
      const offCtx = off.getContext("2d");
      offCtx.translate(newW / 2, newH / 2);
      offCtx.rotate(rad);
      offCtx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
      canvas.width = newW;
      canvas.height = newH;
      ctx.drawImage(off, 0, 0);
      pushHistory();
      updateSizeLabel();
      Toolbox.showToast(deg + t("imageedit.t116"));
    }
    function applyFlip(dir) {
      if (!requireImage()) return;
      const off = document.createElement("canvas");
      off.width = canvas.width;
      off.height = canvas.height;
      const offCtx = off.getContext("2d");
      if (dir === "h") {
        offCtx.translate(canvas.width, 0);
        offCtx.scale(-1, 1);
      } else {
        offCtx.translate(0, canvas.height);
        offCtx.scale(1, -1);
      }
      offCtx.drawImage(canvas, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(off, 0, 0);
      pushHistory();
      Toolbox.showToast(dir === "h" ? t("imageedit.t117") : t("imageedit.t118"));
    }
    function destroyBrush() {
      const ov = document.getElementById("ieBrushOverlay");
      if (ov) {
        ov.style.display = "none";
        ov.onpointerdown = null;
        ov.onpointermove = null;
        ov.onpointerup = null;
      }
    }
    function buildRembgOptions(container) {
      destroyBrush();
      const modes = [
        { id: "chroma", label: t("imageedit.t119") },
        { id: "brush", label: t("imageedit.t120") },
        { id: "ai", label: "AI (ONNX)" },
        { id: "gemini", label: "Gemini" },
        { id: "bgg", label: t("imageedit.t29") },
        { id: "upscale", label: t("imageedit.t121") }
      ];
      container.innerHTML = `
            <div class="ie-options-stack" style="width:100%;display:flex;flex-direction:column;gap:8px;">
                <div class="ie-rembg-tabs">${modes.map(
        (m) => `<button class="ie-rembg-tab${rembgMode === m.id ? " active" : ""}" data-rm="${m.id}">${m.label}</button>`
      ).join("")}</div>
                <div id="ieRembgBody" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;"></div>
            </div>`;
      requestAnimationFrame(() => {
        container.querySelectorAll(".ie-rembg-tab").forEach((btn) => {
          btn.onclick = () => {
            rembgMode = btn.dataset.rm;
            container.querySelectorAll(".ie-rembg-tab").forEach((b) => b.classList.toggle("active", b.dataset.rm === rembgMode));
            destroyBrush();
            buildRembgBody();
          };
        });
        buildRembgBody();
      });
    }
    function buildRembgBody() {
      const body = document.getElementById("ieRembgBody");
      if (!body) return;
      switch (rembgMode) {
        case "chroma":
          buildChromaBody(body);
          break;
        case "brush":
          buildBrushBody(body);
          break;
        case "ai":
          buildAiBody(body);
          break;
        case "gemini":
          buildGeminiBody(body);
          break;
        case "bgg":
          buildBggBody(body);
          break;
        case "upscale":
          buildUpscaleBody(body);
          break;
      }
    }
    function buildChromaBody(body) {
      body.innerHTML = `
            <span class="field-label is-inline">${esc(t("imageedit.t16"))}</span>
            <span class="ie-chroma-swatch" id="ieChromaSwatch"></span>
            <span class="field-label is-inline" id="ieChromaHex" style="font-variant-numeric:tabular-nums;min-width:60px;">${esc(t("imageedit.label.ieChromaHex"))}</span>
            <span class="ie-toolbar-sep"></span>
            <span class="field-label is-inline">${esc(t("imageedit.t17"))}</span>
            <input type="range" class="ie-opt-range" id="ieChromaTol" min="1" max="120" value="${chromaTolerance}">
            <span class="ie-opt-range-val" id="ieChromaTolVal">${chromaTolerance}</span>
            <span class="ie-toolbar-sep"></span>
            <span class="field-label is-inline">${esc(t("imageedit.t18"))}</span>
            <input type="range" class="ie-opt-range" id="ieChromaFeather" min="0" max="30" value="${chromaFeather}">
            <span class="ie-opt-range-val" id="ieChromaFeatherVal">${chromaFeather}</span>
            <button class="btn btn-accent ie-apply-btn" id="ieChromaApply">${esc(t("imageedit.btn.ieResizeApply"))}</button>`;
      requestAnimationFrame(() => {
        const swatch = document.getElementById("ieChromaSwatch");
        if (chromaColor) swatch.style.backgroundColor = `rgb(${chromaColor.join(",")})`;
        document.getElementById("ieChromaTol").oninput = (e) => {
          chromaTolerance = parseInt(e.target.value);
          document.getElementById("ieChromaTolVal").textContent = String(chromaTolerance);
        };
        document.getElementById("ieChromaFeather").oninput = (e) => {
          chromaFeather = parseInt(e.target.value);
          document.getElementById("ieChromaFeatherVal").textContent = String(chromaFeather);
        };
        document.getElementById("ieChromaApply").onclick = applyChromakey;
      });
    }
    function onCanvasClickForChroma(e) {
      if (activeTool !== "rembg" || rembgMode !== "chroma" || !hasImage()) return;
      if (e.target !== canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = Math.round((e.clientX - rect.left) / rect.width * canvas.width);
      const y = Math.round((e.clientY - rect.top) / rect.height * canvas.height);
      const px = ctx.getImageData(Math.max(0, Math.min(x, canvas.width - 1)), Math.max(0, Math.min(y, canvas.height - 1)), 1, 1).data;
      chromaColor = [px[0], px[1], px[2]];
      const swatch = document.getElementById("ieChromaSwatch");
      if (swatch) swatch.style.backgroundColor = `rgb(${px[0]},${px[1]},${px[2]})`;
      const hexEl = document.getElementById("ieChromaHex");
      if (hexEl) hexEl.textContent = "#" + [px[0], px[1], px[2]].map((c) => c.toString(16).padStart(2, "0")).join("");
    }
    function applyChromakey() {
      if (!requireImage()) return;
      if (!chromaColor) {
        Toolbox.showToast(t("imageedit.t122"), "error");
        return;
      }
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;
      const [tr, tg, tb] = chromaColor;
      const tol = chromaTolerance, fth = Math.max(chromaFeather, 0.5);
      for (let i = 0; i < d.length; i += 4) {
        const dist = Math.sqrt((d[i] - tr) ** 2 + (d[i + 1] - tg) ** 2 + (d[i + 2] - tb) ** 2);
        if (dist < tol - fth) {
          d[i + 3] = 0;
        } else if (dist < tol + fth) {
          const alpha = Math.round((dist - (tol - fth)) / (2 * fth) * 255);
          d[i + 3] = Math.min(d[i + 3], alpha);
        }
      }
      ctx.putImageData(imgData, 0, 0);
      pushHistory();
      updateSizeLabel();
      Toolbox.showToast(t("imageedit.t123"));
      Mdd.linePreset("success", { mood: "happy", msg: t("imageedit.t124") });
    }
    function buildBrushBody(body) {
      body.innerHTML = `
            <span class="field-label is-inline">${esc(t("imageedit.t19"))}</span>
            <button class="ie-opt-btn${brushMode === "bg" ? " active" : ""}" id="ieBrushBg">${esc(t("imageedit.btn.ieBrushBg"))}</button>
            <button class="ie-opt-btn${brushMode === "fg" ? " active" : ""}" id="ieBrushFg">${esc(t("imageedit.btn.ieBrushFg"))}</button>
            <span class="ie-toolbar-sep"></span>
            <span class="field-label is-inline">${esc(t("imageedit.t20"))}</span>
            <input type="range" class="ie-opt-range" id="ieBrushSize" min="4" max="80" value="${brushSize}">
            <span class="ie-opt-range-val" id="ieBrushSizeVal">${brushSize}px</span>
            <button class="ie-opt-btn" id="ieBrushClear">${esc(t("imageedit.btn.ieBrushClear"))}</button>
            <button class="btn btn-accent ie-apply-btn" id="ieBrushApply">${esc(t("imageedit.btn.ieResizeApply"))}</button>`;
      requestAnimationFrame(() => {
        const bgBtn = document.getElementById("ieBrushBg");
        const fgBtn = document.getElementById("ieBrushFg");
        bgBtn.onclick = () => {
          brushMode = "bg";
          bgBtn.classList.add("active");
          fgBtn.classList.remove("active");
        };
        fgBtn.onclick = () => {
          brushMode = "fg";
          fgBtn.classList.add("active");
          bgBtn.classList.remove("active");
        };
        document.getElementById("ieBrushSize").oninput = (e) => {
          brushSize = parseInt(e.target.value);
          document.getElementById("ieBrushSizeVal").textContent = brushSize + "px";
        };
        document.getElementById("ieBrushClear").onclick = () => {
          const ov = document.getElementById("ieBrushOverlay");
          if (ov) ov.getContext("2d").clearRect(0, 0, ov.width, ov.height);
        };
        document.getElementById("ieBrushApply").onclick = applyBrushSegmentation;
        if (hasImage()) initBrushOverlay();
      });
    }
    function initBrushOverlay() {
      const ov = document.getElementById("ieBrushOverlay");
      if (!ov || !hasImage()) return;
      ov.style.display = "block";
      syncOverlaySizeToCanvas(ov);
      const bw = canvas.offsetWidth;
      const bh = canvas.offsetHeight;
      ov.width = Math.round(bw);
      ov.height = Math.round(bh);
      const bCtx = ov.getContext("2d");
      bCtx.clearRect(0, 0, ov.width, ov.height);
      ov.onpointerdown = (e) => {
        if (e.button !== 0) return;
        brushDrawing = true;
        const r = ov.getBoundingClientRect();
        bCtx.beginPath();
        bCtx.moveTo(e.clientX - r.left, e.clientY - r.top);
        ov.setPointerCapture(e.pointerId);
        e.preventDefault();
      };
      ov.onpointermove = (e) => {
        if (!brushDrawing) return;
        const r = ov.getBoundingClientRect();
        bCtx.lineWidth = brushSize;
        bCtx.lineCap = "round";
        bCtx.lineJoin = "round";
        bCtx.strokeStyle = brushMode === "fg" ? "rgba(0,200,0,0.55)" : "rgba(200,0,0,0.55)";
        bCtx.lineTo(e.clientX - r.left, e.clientY - r.top);
        bCtx.stroke();
        bCtx.beginPath();
        bCtx.moveTo(e.clientX - r.left, e.clientY - r.top);
        e.preventDefault();
      };
      ov.onpointerup = () => {
        brushDrawing = false;
      };
    }
    function applyBrushSegmentation() {
      if (!requireImage()) return;
      const ov = document.getElementById("ieBrushOverlay");
      if (!ov) return;
      const bCtx = ov.getContext("2d");
      const bData = bCtx.getImageData(0, 0, ov.width, ov.height).data;
      const scaleX = canvas.width / ov.width, scaleY = canvas.height / ov.height;
      const BINS = 16, SHIFT = 4, TOTAL = BINS * BINS * BINS;
      const fgH = new Float32Array(TOTAL), bgH = new Float32Array(TOTAL);
      let fgC = 0, bgC = 0;
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const px = imgData.data;
      for (let i = 0; i < bData.length; i += 4) {
        if (bData[i + 3] < 40) continue;
        const bx = i / 4 % ov.width, by = Math.floor(i / 4 / ov.width);
        const cx = Math.min(Math.floor(bx * scaleX), canvas.width - 1);
        const cy = Math.min(Math.floor(by * scaleY), canvas.height - 1);
        const ci = (cy * canvas.width + cx) * 4;
        const bin = ((px[ci] >> SHIFT) * BINS + (px[ci + 1] >> SHIFT)) * BINS + (px[ci + 2] >> SHIFT);
        if (bData[i + 1] > bData[i]) {
          fgH[bin]++;
          fgC++;
        } else {
          bgH[bin]++;
          bgC++;
        }
      }
      if (!fgC || !bgC) {
        Toolbox.showToast(t("imageedit.t125"), "error");
        return;
      }
      for (let i = 0; i < TOTAL; i++) {
        fgH[i] /= fgC;
        bgH[i] /= bgC;
      }
      const EPS = 1e-7;
      for (let i = 0; i < px.length; i += 4) {
        const bin = ((px[i] >> SHIFT) * BINS + (px[i + 1] >> SHIFT)) * BINS + (px[i + 2] >> SHIFT);
        const fg = fgH[bin] + EPS, bg = bgH[bin] + EPS;
        px[i + 3] = Math.round(fg / (fg + bg) * 255);
      }
      ctx.putImageData(imgData, 0, 0);
      destroyBrush();
      pushHistory();
      updateSizeLabel();
      Toolbox.showToast(t("imageedit.t126"));
      Mdd.linePreset("success", { mood: "happy", msg: t("imageedit.t127") });
    }
    function buildAiBody(body) {
      body.innerHTML = `
            <span class="field-label is-inline">${esc(t("imageedit.t21"))}</span>
            <button class="ie-opt-btn${rembgModel === "isnet_quint8" ? " active" : ""}" id="ieRembgSmall">${esc(t("imageedit.btn.ieRembgSmall"))}</button>
            <button class="ie-opt-btn${rembgModel === "isnet_fp16" ? " active" : ""}" id="ieRembgMedium">${esc(t("imageedit.btn.ieRembgMedium"))}</button>
            <span class="ie-toolbar-sep"></span>
            <span class="field-label is-inline">${esc(t("imageedit.t22"))}</span>
            <select class="ie-opt-input" id="ieRembgSize" style="width:auto;">
                <option value="512"${rembgMaxSize === 512 ? " selected" : ""}>512</option>
                <option value="768"${rembgMaxSize === 768 ? " selected" : ""}>768</option>
                <option value="1024"${rembgMaxSize === 1024 ? " selected" : ""}>1024</option>
            </select>
            <span class="field-label is-inline ie-rembg-note">${esc(t("imageedit.t23"))}</span>
            <button class="btn btn-accent ie-apply-btn" id="ieRembgApply">${esc(t("imageedit.btn.ieRembgApply"))}</button>`;
      requestAnimationFrame(() => {
        const s = document.getElementById("ieRembgSmall"), m = document.getElementById("ieRembgMedium");
        s.onclick = () => {
          rembgModel = "isnet_quint8";
          s.classList.add("active");
          m.classList.remove("active");
        };
        m.onclick = () => {
          rembgModel = "isnet_fp16";
          m.classList.add("active");
          s.classList.remove("active");
        };
        document.getElementById("ieRembgSize").onchange = (e) => {
          rembgMaxSize = parseInt(e.target.value);
        };
        document.getElementById("ieRembgApply").onclick = applyRemoveBackground;
      });
    }
    const REMBG_CDN = "https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm";
    function rembgWorkerCode() {
      return `
            self.onmessage = async (e) => {
                try {
                    const { imageBlob, model, outputType } = e.data;
                    const mod = await import('${REMBG_CDN}');
                    const fn = mod.removeBackground || mod.default;
                    const progress = (key, current, total) => {
                        self.postMessage({ t: 'p', key, current, total });
                    };
                    let result;
                    try {
                        result = await fn(imageBlob, { model, device:'gpu', output:{format:'image/png',type:outputType}, progress });
                    } catch (_) {
                        self.postMessage({ t:'n' });
                        result = await fn(imageBlob, { model, device:'cpu', output:{format:'image/png',type:outputType}, progress });
                    }
                    self.postMessage({ t: 'd', blob: result });
                } catch (err) {
                    self.postMessage({ t: 'e', msg: err.message || String(err) });
                }
            };
        `;
    }
    function runInWorker(blob, model, onProgress) {
      const url = URL.createObjectURL(new Blob([rembgWorkerCode()], { type: "text/javascript" }));
      const w = new Worker(url, { type: "module" });
      let settled = false;
      const cleanup = () => {
        if (settled) return;
        settled = true;
        try {
          w.terminate();
        } catch {
        }
        try {
          URL.revokeObjectURL(url);
        } catch {
        }
      };
      const promise = new Promise((resolve, reject) => {
        w.onmessage = (e) => {
          const d = e.data;
          if (d.t === "p") onProgress(d.key, d.current, d.total);
          else if (d.t === "n") {
          } else if (d.t === "d") {
            cleanup();
            resolve(d.blob);
          } else if (d.t === "e") {
            cleanup();
            reject(new Error(d.msg));
          }
        };
        w.onerror = (e) => {
          cleanup();
          reject(new Error(e.message || "Worker failed"));
        };
        w.postMessage({ imageBlob: blob, model, outputType: "foreground" });
      });
      return { promise, cancel: cleanup };
    }
    async function runOnMainThread(blob, model, onProgress) {
      const mod = await import(REMBG_CDN);
      const fn = mod.removeBackground || mod.default;
      const run = (d) => fn(blob, { model, device: d, output: { format: "image/png", type: "foreground" }, progress: onProgress });
      try {
        return await run("gpu");
      } catch {
        return await run("cpu");
      }
    }
    function showRembgOverlay() {
      const wrap = document.getElementById("ieCanvasWrap");
      const ov = document.createElement("div");
      ov.className = "ie-rembg-overlay";
      ov.id = "ieRembgOverlay";
      ov.innerHTML = `
            <div class="ie-rembg-spinner"></div>
            <div class="ie-rembg-status" id="ieRembgStatus">${esc(t("imageedit.label.ieRembgStatus"))}</div>
            <div class="ie-rembg-status" style="font-size:var(--font-size-xs);font-weight:400;opacity:0.8" id="ieRembgElapsed">${esc(t("imageedit.label.ieRembgElapsed"))}</div>
            <div class="ie-rembg-bar-wrap"><div class="ie-rembg-bar" id="ieRembgBar"></div></div>
            <button class="ie-tb-btn" id="ieRembgCancel" style="margin-top:6px;">${esc(t("imageedit.btn.ieRembgCancel"))}</button>`;
      wrap.appendChild(ov);
      const start = performance.now();
      const timer = setInterval(() => {
        const el = document.getElementById("ieRembgElapsed");
        if (!el) return;
        const s = (performance.now() - start) / 1e3;
        el.textContent = t("imageedit.t128") + s.toFixed(s < 10 ? 1 : 0) + "s";
      }, 200);
      return { timer, overlay: ov };
    }
    function cleanupOverlay(ui) {
      try {
        ui.overlay.remove();
      } catch {
      }
      clearInterval(ui.timer);
      rembgBusy = false;
    }
    async function applyRemoveBackground() {
      if (!requireImage()) return;
      if (rembgBusy) {
        Toolbox.showToast(t("imageedit.t129"), "error");
        return;
      }
      rembgBusy = true;
      const ui = showRembgOverlay();
      const stEl = () => document.getElementById("ieRembgStatus");
      const barEl = () => document.getElementById("ieRembgBar");
      let cancelFn = null;
      const cBtn = document.getElementById("ieRembgCancel");
      if (cBtn) cBtn.onclick = () => {
        if (cancelFn) cancelFn();
        cleanupOverlay(ui);
        Toolbox.showToast(t("imageedit.t130"));
      };
      const onProg = (key, cur, tot) => {
        if (!tot) return;
        const p = Math.round(cur / tot * 100);
        const b = barEl();
        if (b) {
          b.classList.add("determinate");
          b.style.width = p + "%";
        }
        const s = stEl();
        if (s) s.textContent = (key.includes("onnx") || key.includes("model") ? t("imageedit.t131") : t("imageedit.t132")) + p + "%";
      };
      try {
        const origW = canvas.width, origH = canvas.height;
        const longest = Math.max(origW, origH);
        let procW = origW, procH = origH;
        if (longest > rembgMaxSize) {
          const sc = rembgMaxSize / longest;
          procW = Math.round(origW * sc);
          procH = Math.round(origH * sc);
        }
        if (stEl()) stEl().textContent = t("imageedit.t133") + procW + "\xD7" + procH + ")";
        const pc = document.createElement("canvas");
        pc.width = procW;
        pc.height = procH;
        pc.getContext("2d").drawImage(canvas, 0, 0, procW, procH);
        const blob = await new Promise((r) => pc.toBlob(r, "image/png"));
        if (stEl()) stEl().textContent = t("imageedit.t134");
        let rb;
        try {
          const job = runInWorker(blob, rembgModel, onProg);
          cancelFn = job.cancel;
          rb = await job.promise;
        } catch (we) {
          if (stEl()) stEl().textContent = t("imageedit.t135");
          const b = barEl();
          if (b) {
            b.classList.remove("determinate");
            b.style.width = "";
          }
          const c = document.getElementById("ieRembgCancel");
          if (c) {
            c.disabled = true;
            c.textContent = t("imageedit.t136");
          }
          await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 100)));
          rb = await runOnMainThread(blob, rembgModel, onProg);
        }
        const img = new Image();
        const u = URL.createObjectURL(rb);
        await new Promise((ok, no) => {
          img.onload = ok;
          img.onerror = no;
          img.src = u;
        });
        if (procW !== origW) {
          const off = document.createElement("canvas");
          off.width = origW;
          off.height = origH;
          const oc = off.getContext("2d");
          oc.drawImage(canvas, 0, 0);
          oc.globalCompositeOperation = "destination-in";
          oc.drawImage(img, 0, 0, origW, origH);
          canvas.width = origW;
          canvas.height = origH;
          ctx.drawImage(off, 0, 0);
        } else {
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          ctx.drawImage(img, 0, 0);
        }
        URL.revokeObjectURL(u);
        pushHistory();
        updateSizeLabel();
        cleanupOverlay(ui);
        Toolbox.showToast(t("imageedit.t137"));
        Mdd.linePreset("success", { msg: t("imageedit.t138") });
      } catch (e) {
        console.error("BG removal error:", e);
        cleanupOverlay(ui);
        Toolbox.showToast(t("imageedit.t139") + (e.message || e), "error");
      }
    }
    let lastGeminiMaskDataUrl = null;
    function buildGeminiBody(body) {
      const hasKey = !!Gemini.getApiKey();
      body.innerHTML = `
            <span class="field-label is-inline">${esc(t("imageedit.t21"))}</span>
            <select class="ie-opt-input" id="ieGeminiModel" style="width:auto;">
                ${Gemini.MODELS.geminiImage.map((m) => `<option value="${m.id}">${m.name}</option>`).join("")}
            </select>
            <span class="ie-toolbar-sep"></span>
            <span class="field-label is-inline ie-rembg-note">${hasKey ? t("imageedit.t140") : t("imageedit.t141")}</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn btn-accent ie-apply-btn" id="ieGeminiApply" ${hasKey ? "" : "disabled"}>${esc(t("imageedit.btn.ieGeminiApply"))}</button>
                <button class="btn btn-outline ie-apply-btn" id="ieGeminiDownloadMask"  ${lastGeminiMaskDataUrl ? "" : "disabled"}>${esc(t("imageedit.btn.ieGeminiDownloadMask"))}</button>
            </div>`;
      requestAnimationFrame(() => {
        document.getElementById("ieGeminiApply").onclick = applyGeminiRemoveBg;
        document.getElementById("ieGeminiDownloadMask").onclick = downloadGeminiMask;
      });
    }
    function downloadGeminiMask() {
      if (!lastGeminiMaskDataUrl) {
        Toolbox.showToast(t("imageedit.t142"), "error");
        return;
      }
      const a = document.createElement("a");
      a.href = lastGeminiMaskDataUrl;
      a.download = "gemini_mask.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      Toolbox.showToast(t("imageedit.t143"));
    }
    async function applyGeminiRemoveBg() {
      if (!requireImage()) return;
      const key = Gemini.requireApiKey();
      if (!key) return;
      if (rembgBusy) {
        Toolbox.showToast(t("imageedit.t129"), "error");
        return;
      }
      rembgBusy = true;
      const ui = showRembgOverlay();
      const stEl = () => document.getElementById("ieRembgStatus");
      const origW = canvas.width, origH = canvas.height;
      try {
        if (stEl()) stEl().textContent = t("imageedit.t144");
        const maxSide = 1024;
        let dw = origW, dh = origH;
        const longest = Math.max(dw, dh);
        if (longest > maxSide) {
          const sc = maxSide / longest;
          dw = Math.round(dw * sc);
          dh = Math.round(dh * sc);
        }
        const tmp = document.createElement("canvas");
        tmp.width = dw;
        tmp.height = dh;
        tmp.getContext("2d").drawImage(canvas, 0, 0, dw, dh);
        const base64 = tmp.toDataURL("image/png").split(",")[1];
        if (stEl()) stEl().textContent = t("imageedit.t145");
        const modelId = document.getElementById("ieGeminiModel")?.value || Gemini.MODELS.geminiImage[0].id;
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${key}`;
        const reqBody = {
          contents: [{ parts: [
            { text: "Generate a binary segmentation mask for this image. The mask must be the EXACT same dimensions as the input image. The foreground subject should be pure white (#FFFFFF) and the background should be pure black (#000000). No gray, no gradients, no antialiasing. strictly black and white only. Output ONLY the mask image, nothing else." },
            { inlineData: { mimeType: "image/png", data: base64 } }
          ] }],
          generationConfig: { responseModalities: ["TEXT", "IMAGE"] }
        };
        const res = await Gemini.fetchWithRetry(url, reqBody);
        const data = await res.json();
        const imgPart = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
        if (!imgPart) throw new Error(t("imageedit.err.146"));
        if (stEl()) stEl().textContent = t("imageedit.t147");
        const rawMaskUrl = `data:${imgPart.inlineData.mimeType || "image/png"};base64,${imgPart.inlineData.data}`;
        const maskImg = new Image();
        await new Promise((ok, no) => {
          maskImg.onload = ok;
          maskImg.onerror = no;
          maskImg.src = rawMaskUrl;
        });
        const maskCvs = document.createElement("canvas");
        maskCvs.width = origW;
        maskCvs.height = origH;
        const mc = maskCvs.getContext("2d");
        mc.drawImage(maskImg, 0, 0, origW, origH);
        lastGeminiMaskDataUrl = maskCvs.toDataURL("image/png");
        const dlBtn = document.getElementById("ieGeminiDownloadMask");
        if (dlBtn) dlBtn.disabled = false;
        const maskData = mc.getImageData(0, 0, origW, origH);
        const md = maskData.data;
        for (let i = 0; i < md.length; i += 4) {
          const lum = md[i] * 0.299 + md[i + 1] * 0.587 + md[i + 2] * 0.114;
          md[i] = 255;
          md[i + 1] = 255;
          md[i + 2] = 255;
          md[i + 3] = Math.round(lum);
        }
        mc.putImageData(maskData, 0, 0);
        const off = document.createElement("canvas");
        off.width = origW;
        off.height = origH;
        const oc = off.getContext("2d");
        oc.drawImage(canvas, 0, 0);
        oc.globalCompositeOperation = "destination-in";
        oc.drawImage(maskCvs, 0, 0);
        canvas.width = origW;
        canvas.height = origH;
        ctx.clearRect(0, 0, origW, origH);
        ctx.drawImage(off, 0, 0);
        pushHistory();
        updateSizeLabel();
        cleanupOverlay(ui);
        Toolbox.showToast(t("imageedit.t148"));
        Mdd.linePreset("success", { msg: t("imageedit.t149") });
      } catch (e) {
        console.error("Gemini mask error:", e);
        cleanupOverlay(ui);
        Toolbox.showToast(t("imageedit.t150") + (e.message || e), "error");
        Mdd.linePreset("error", { msg: t("imageedit.t151") });
      }
    }
    function geminiNearestAspectRatio(w, h) {
      const r = w / Math.max(h, 1);
      const pairs = [
        ["1:1", 1],
        ["2:3", 2 / 3],
        ["3:2", 3 / 2],
        ["3:4", 3 / 4],
        ["4:3", 4 / 3],
        ["9:16", 9 / 16],
        ["16:9", 16 / 9]
      ];
      let best = "1:1";
      let bestDiff = Infinity;
      pairs.forEach(([name, v]) => {
        const d = Math.abs(Math.log(r / v));
        if (d < bestDiff) {
          bestDiff = d;
          best = name;
        }
      });
      return best;
    }
    let upscaleBusy = false;
    function buildUpscaleBody(body) {
      const hasKey = !!Gemini.getApiKey();
      body.innerHTML = `
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;width:100%;">
                <span class="field-label is-inline">${esc(t("imageedit.t24"))}</span>
                <select class="ie-opt-input" id="ieUpscaleFactor" style="width:auto;">
                    <option value="2">2\xD7</option>
                    <option value="4">4\xD7</option>
                </select>
                <button type="button" class="ie-opt-btn" id="ieUpscaleLocal">${esc(t("imageedit.btn.ieUpscaleLocal"))}</button>
                <span class="ie-toolbar-sep"></span>
                <span class="field-label is-inline">${esc(t("imageedit.t25"))}</span>
                <select class="ie-opt-input" id="ieUpscaleModel" style="width:auto;">
                    ${Gemini.MODELS.geminiImage.map((m) => `<option value="${m.id}">${m.name}</option>`).join("")}
                </select>
                <button type="button" class="btn btn-accent ie-apply-btn" id="ieUpscaleApply" ${hasKey ? "" : "disabled"}>${esc(t("imageedit.btn.ieUpscaleApply"))}</button>
            </div>
            <span class="field-label is-inline ie-rembg-note">${hasKey ? t("imageedit.t140") : t("imageedit.t141")}</span>
            <div style="font-size:var(--font-size-xs);opacity:0.85;max-width:600px;line-height:1.45;">
                <strong>${esc(t("imageedit.t26"))}</strong> ${esc(t("imageedit.t27"))}<br>
                <strong>AI</strong> ${esc(t("imageedit.t28"))}
            </div>`;
      requestAnimationFrame(() => {
        document.getElementById("ieUpscaleLocal").onclick = applyLocalUpscale;
        document.getElementById("ieUpscaleApply").onclick = applyGeminiUpscale;
      });
    }
    function applyLocalUpscale() {
      if (!requireImage()) return;
      if (upscaleBusy) {
        Toolbox.showToast(t("imageedit.t129"), "error");
        return;
      }
      const factor = parseInt(document.getElementById("ieUpscaleFactor")?.value || "2", 10);
      if (factor !== 2 && factor !== 4) return;
      const origW = canvas.width;
      const origH = canvas.height;
      const maxOut = 8192;
      if (origW * factor > maxOut || origH * factor > maxOut) {
        Toolbox.showToast(`\uB85C\uCEEC \uD655\uB300 \uACB0\uACFC\uAC00 \uD55C \uBCC0 ${maxOut}px\uB97C \uB118\uC2B5\uB2C8\uB2E4. \uCE94\uBC84\uC2A4\uB97C \uC904\uC774\uAC70\uB098 \uBC30\uC728\uC744 \uB0AE\uCDB0 \uC8FC\uC138\uC694.`, "error");
        return;
      }
      const tw = origW * factor;
      const th = origH * factor;
      const off = document.createElement("canvas");
      off.width = tw;
      off.height = th;
      const o = off.getContext("2d");
      o.imageSmoothingEnabled = true;
      o.imageSmoothingQuality = "high";
      o.drawImage(canvas, 0, 0, tw, th);
      canvas.width = tw;
      canvas.height = th;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(off, 0, 0, tw, th);
      pushHistory();
      updateSizeLabel();
      Toolbox.showToast(`${factor}\xD7 \uB85C\uCEEC \uD655\uB300 \uC644\uB8CC`);
      Mdd.linePreset("success", { mood: "happy", msg: t("imageedit.t152") });
    }
    async function applyGeminiUpscale() {
      if (!requireImage()) return;
      if (!Gemini.requireApiKey()) return;
      if (upscaleBusy) {
        Toolbox.showToast(t("imageedit.t129"), "error");
        return;
      }
      const factor = parseInt(document.getElementById("ieUpscaleFactor")?.value || "2", 10);
      if (factor !== 2 && factor !== 4) return;
      const origW = canvas.width;
      const origH = canvas.height;
      const maxOut = 4096;
      if (origW * factor > maxOut || origH * factor > maxOut) {
        Toolbox.showToast(`\uACB0\uACFC \uD55C \uBCC0\uC774 ${maxOut}px\uB97C \uB118\uC2B5\uB2C8\uB2E4. \uCE94\uBC84\uC2A4\uB97C \uC904\uC774\uAC70\uB098 \uBC30\uC728\uC744 \uB0AE\uCDB0 \uC8FC\uC138\uC694.`, "error");
        return;
      }
      upscaleBusy = true;
      const ui = showRembgOverlay();
      const stEl = () => document.getElementById("ieRembgStatus");
      const targetW = origW * factor;
      const targetH = origH * factor;
      try {
        if (stEl()) stEl().textContent = t("imageedit.t144");
        const maxSide = 1536;
        let dw = origW, dh = origH;
        const longest = Math.max(dw, dh);
        if (longest > maxSide) {
          const sc = maxSide / longest;
          dw = Math.round(dw * sc);
          dh = Math.round(dh * sc);
        }
        const tmp = document.createElement("canvas");
        tmp.width = dw;
        tmp.height = dh;
        tmp.getContext("2d").drawImage(canvas, 0, 0, dw, dh);
        const base64 = tmp.toDataURL("image/png").split(",")[1];
        const modelId = document.getElementById("ieUpscaleModel")?.value || Gemini.MODELS.geminiImage[0].id;
        const ar = geminiNearestAspectRatio(dw, dh);
        const multText = factor === 4 ? "four times" : "two times";
        const prompt = `Upscale this image to approximately ${multText} the width and height (${factor}\xD7 resolution). Preserve the same composition, subjects, colors, and overall scene. Enhance fine detail and sharpness naturally without adding new objects, people, or text. Do not crop or reframe. Output a single PNG image.`;
        if (stEl()) stEl().textContent = t("imageedit.t153");
        const result = await Gemini.callGeminiImage(prompt, modelId, {
          referenceImage: base64,
          aspectRatio: ar
        });
        if (!result?.dataUrl) throw new Error(t("imageedit.err.154"));
        if (stEl()) stEl().textContent = t("imageedit.t155");
        const img = new Image();
        await new Promise((ok, no) => {
          img.onload = ok;
          img.onerror = no;
          img.src = result.dataUrl;
        });
        canvas.width = targetW;
        canvas.height = targetH;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        pushHistory();
        updateSizeLabel();
        cleanupOverlay(ui);
        Toolbox.showToast(`${factor}\xD7 AI \uC5C5\uC2A4\uCF00\uC77C \uC644\uB8CC`);
        Mdd.linePreset("success", { msg: t("imageedit.t156") });
      } catch (e) {
        console.error("Gemini upscale error:", e);
        cleanupOverlay(ui);
        Toolbox.showToast(t("imageedit.t157") + (e.message || e), "error");
        Mdd.linePreset("error", { msg: t("imageedit.t158") });
      } finally {
        upscaleBusy = false;
      }
    }
    let bggBusy = false;
    function buildBggBody(body) {
      const hasKey = !!Gemini.getApiKey();
      body.innerHTML = `
            <span class="field-label is-inline">${esc(t("imageedit.t29"))}</span>
            <input type="color" id="ieBggColor" value="#ffffff" style="cursor:pointer;">
            <input type="text" id="ieBggColorText" placeholder="${esc(t("imageedit.ph.ieBggColorText"))}" style="width:120px;padding:4px 8px;font-size:var(--font-size-xs);border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg-tertiary);color:var(--text-primary);" title="${esc(t("imageedit.title.ieBggColorText"))}">
            <span class="ie-toolbar-sep"></span>
            <span class="field-label is-inline">${esc(t("imageedit.t21"))}</span>
            <select class="ie-opt-input" id="ieBggModel" style="width:auto;">
                ${Gemini.MODELS.geminiImage.map((m) => `<option value="${m.id}">${m.name}</option>`).join("")}
            </select>
            <span class="ie-toolbar-sep"></span>
            <span class="field-label is-inline ie-rembg-note">${hasKey ? t("imageedit.t140") : t("imageedit.t159")}</span>
            <button class="btn btn-accent ie-apply-btn" id="ieBggApply" ${hasKey ? "" : "disabled"}>${esc(t("imageedit.btn.ieBggApply"))}</button>`;
      requestAnimationFrame(() => {
        const textEl = document.getElementById("ieBggColorText");
        textEl?.addEventListener("input", () => {
          const v = textEl.value.trim();
          if (/^#[0-9a-fA-F]{6}$/.test(v)) document.getElementById("ieBggColor").value = v;
        });
        document.getElementById("ieBggApply").onclick = applyGeminiBgg;
      });
    }
    async function applyGeminiBgg() {
      if (!requireImage()) return;
      const key = Gemini.requireApiKey();
      if (!key) return;
      if (bggBusy) {
        Toolbox.showToast(t("imageedit.t129"), "error");
        return;
      }
      bggBusy = true;
      const colorText = document.getElementById("ieBggColorText")?.value?.trim();
      const colorHex = document.getElementById("ieBggColor")?.value || "#ffffff";
      const colorDesc = colorText || colorHex;
      const ui = showRembgOverlay();
      const stEl = () => document.getElementById("ieRembgStatus");
      try {
        if (stEl()) stEl().textContent = t("imageedit.t144");
        const maxSide = 1024;
        let dw = canvas.width, dh = canvas.height;
        const longest = Math.max(dw, dh);
        if (longest > maxSide) {
          const sc = maxSide / longest;
          dw = Math.round(dw * sc);
          dh = Math.round(dh * sc);
        }
        const tmp = document.createElement("canvas");
        tmp.width = dw;
        tmp.height = dh;
        tmp.getContext("2d").drawImage(canvas, 0, 0, dw, dh);
        const base64 = tmp.toDataURL("image/png").split(",")[1];
        if (stEl()) stEl().textContent = t("imageedit.t160");
        const modelId = document.getElementById("ieBggModel")?.value || Gemini.MODELS.geminiImage[0].id;
        const colorPrompt = /^#[0-9a-fA-F]{6}$/.test(colorDesc) ? `solid color ${colorDesc}` : colorDesc;
        const prompt = `Change the background of this image to ${colorPrompt}. Keep the foreground subject exactly the same. Do not alter the subject's appearance, pose, or lighting. Replace only the background. Output the result as a PNG image.`;
        const result = await Gemini.callGeminiImage(prompt, modelId, { referenceImage: base64 });
        if (!result?.dataUrl) throw new Error(t("imageedit.err.154"));
        if (stEl()) stEl().textContent = t("imageedit.t155");
        const img = new Image();
        await new Promise((ok, no) => {
          img.onload = ok;
          img.onerror = no;
          img.src = result.dataUrl;
        });
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        pushHistory();
        updateSizeLabel();
        cleanupOverlay(ui);
        Toolbox.showToast(t("imageedit.t162"));
        Mdd.linePreset("success", { msg: t("imageedit.t163") });
      } catch (e) {
        console.error("Gemini BGG error:", e);
        cleanupOverlay(ui);
        Toolbox.showToast(t("imageedit.t150") + (e.message || e), "error");
        Mdd.linePreset("error", { msg: t("imageedit.t151") });
      } finally {
        bggBusy = false;
      }
    }
    const captionPresets = () => [
      { id: "impact", label: t("imageedit.t164"), font: 'Impact, "KarmoSans", Arial Black, sans-serif', fontSize: 0.07, fillStyle: "#000000", strokeStyle: "#FFFFFF", lineWidth: 4, position: "bottom", uppercase: true, maxLines: 3 },
      { id: "subtitle", label: t("imageedit.t165"), font: '"KarmoSans", sans-serif', fontWeight: "bold", fontSize: 0.055, fillStyle: "#FFFF00", strokeStyle: "#000000", lineWidth: 3, position: "bottom", bgBar: "rgba(0,0,0,0.5)", maxLines: 3 },
      { id: "bubble", label: t("imageedit.t166"), font: t("imageedit.t167"), fontSize: 0.06, fillStyle: "#000000", bubbleStyle: { fill: "#FFFFFF", stroke: "#000000", strokeWidth: 2, padding: 16 }, position: "center", maxLines: 4 },
      { id: "bar", label: t("imageedit.t168"), font: '"KarmoSans", sans-serif', fontSize: 0.05, fillStyle: "#FFFFFF", barBg: "rgba(0,0,0,0.7)", padding: 20, position: "bottom", maxLines: 2 }
    ];
    (function ensureCaptionFonts() {
      if (document.getElementById("ie-caption-fonts")) return;
      const link = document.createElement("link");
      link.id = "ie-caption-fonts";
      link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700&display=swap";
      document.head.appendChild(link);
    })();
    function wrapCaptionLines(ctx2, text, maxWidth) {
      if (!text || maxWidth <= 0) return [];
      const lines = [];
      const paragraphs = String(text).split(/\n/);
      for (const para of paragraphs) {
        let line = "";
        for (let i = 0; i < para.length; i++) {
          const test = line + para[i];
          const m = ctx2.measureText(test);
          if (m.width > maxWidth && line.length > 0) {
            lines.push(line);
            line = para[i];
          } else {
            line = test;
          }
        }
        if (line) lines.push(line);
      }
      return lines;
    }
    function roundRect(ctx2, x, y, w, h, r) {
      ctx2.beginPath();
      ctx2.moveTo(x + r, y);
      ctx2.lineTo(x + w - r, y);
      ctx2.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx2.lineTo(x + w, y + h - r);
      ctx2.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx2.lineTo(x + r, y + h);
      ctx2.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx2.lineTo(x, y + r);
      ctx2.quadraticCurveTo(x, y, x + r, y);
      ctx2.closePath();
    }
    let captionPosX = 0.5, captionPosY = 0.8;
    let captionDragging = false;
    function renderCaptionOnCanvas(ctx2, preset, text, canvasW, canvasH, positionOverride) {
      if (!text || !preset) return;
      const pad = Math.min(canvasW, canvasH) * 0.05;
      const maxWidth = canvasW - pad * 2;
      const useCustom = positionOverride && typeof positionOverride.x === "number" && typeof positionOverride.y === "number";
      const pos = useCustom ? "custom" : preset.position || "bottom";
      const fontSize = Math.max(14, Math.floor(Math.min(canvasW, canvasH) * preset.fontSize));
      ctx2.save();
      ctx2.font = `${preset.fontWeight || ""} ${fontSize}px ${preset.font}`.trim();
      let displayText = text;
      if (preset.uppercase) displayText = displayText.toUpperCase();
      const lines = wrapCaptionLines(ctx2, displayText, maxWidth).slice(0, preset.maxLines || 3);
      if (lines.length === 0) {
        ctx2.restore();
        return;
      }
      const lineHeight = fontSize * 1.3;
      const totalHeight = lines.length * lineHeight;
      let yBase, centerX, centerY;
      if (pos === "custom") {
        centerX = positionOverride.x * canvasW;
        centerY = positionOverride.y * canvasH;
        yBase = centerY - (lines.length - 1) * lineHeight / 2;
      } else {
        centerX = canvasW / 2;
        if (pos === "top") yBase = pad + lineHeight;
        else if (pos === "center") yBase = (canvasH - totalHeight) / 2 + lineHeight;
        else yBase = canvasH - pad - totalHeight + lineHeight;
        centerY = yBase + (lines.length - 1) * lineHeight / 2;
      }
      if (preset.id === "impact") {
        ctx2.textAlign = "center";
        ctx2.textBaseline = "middle";
        ctx2.strokeStyle = preset.strokeStyle;
        ctx2.fillStyle = preset.fillStyle;
        ctx2.lineWidth = Math.max(2, Math.floor(fontSize * 0.08));
        lines.forEach((line, i) => {
          const y = yBase + i * lineHeight;
          ctx2.strokeText(line, centerX, y);
          ctx2.fillText(line, centerX, y);
        });
      } else if (preset.id === "subtitle") {
        const subYBase = pos === "custom" ? centerY - (lines.length - 1) * lineHeight / 2 : yBase;
        if (preset.bgBar) {
          const barH = totalHeight + pad * 2;
          const barY = pos === "custom" ? centerY - barH / 2 : canvasH - barH;
          const barW = pos === "custom" ? Math.min(canvasW, maxWidth + 40) : canvasW;
          const barX = pos === "custom" ? centerX - barW / 2 : 0;
          ctx2.fillStyle = preset.bgBar;
          ctx2.fillRect(barX, barY, barW, barH);
        }
        ctx2.textAlign = "center";
        ctx2.textBaseline = "middle";
        ctx2.strokeStyle = preset.strokeStyle;
        ctx2.fillStyle = preset.fillStyle;
        ctx2.lineWidth = Math.max(2, Math.floor(fontSize * 0.06));
        lines.forEach((line, i) => {
          const y = subYBase + i * lineHeight;
          ctx2.strokeText(line, centerX, y);
          ctx2.fillText(line, centerX, y);
        });
      } else if (preset.id === "bubble") {
        const bubble = preset.bubbleStyle || {};
        const padding = bubble.padding || 16;
        const strokeW = bubble.strokeWidth || 2;
        const lineW = lines.reduce((w, l) => Math.max(w, ctx2.measureText(l).width), 0);
        const boxW = lineW + padding * 2;
        const boxH = totalHeight + padding * 2;
        const boxX = pos === "custom" ? centerX - boxW / 2 : (canvasW - boxW) / 2;
        const boxY = pos === "custom" ? centerY - boxH / 2 : (canvasH - boxH) / 2;
        ctx2.fillStyle = bubble.fill || "#FFFFFF";
        ctx2.strokeStyle = bubble.stroke || "#000000";
        ctx2.lineWidth = strokeW;
        const r = Math.min(boxW, boxH) * 0.2;
        roundRect(ctx2, boxX, boxY, boxW, boxH, r);
        ctx2.fill();
        ctx2.stroke();
        ctx2.textAlign = "center";
        ctx2.textBaseline = "middle";
        ctx2.fillStyle = preset.fillStyle || "#000000";
        const tyBase = boxY + padding + lineHeight / 2;
        lines.forEach((line, i) => {
          ctx2.fillText(line, centerX, tyBase + i * lineHeight);
        });
      } else if (preset.id === "bar") {
        const barPad = preset.padding || 20;
        const barH = totalHeight + barPad * 2;
        const barY = pos === "custom" ? centerY - barH / 2 : canvasH - barH;
        const barW = pos === "custom" ? Math.min(canvasW, maxWidth + 40) : canvasW;
        const barX = pos === "custom" ? centerX - barW / 2 : 0;
        ctx2.fillStyle = preset.barBg || "rgba(0,0,0,0.7)";
        ctx2.fillRect(barX, barY, barW, barH);
        ctx2.textAlign = "center";
        ctx2.textBaseline = "middle";
        ctx2.fillStyle = preset.fillStyle || "#FFFFFF";
        const byBase = barY + barPad + lineHeight / 2;
        lines.forEach((line, i) => {
          ctx2.fillText(line, centerX, byBase + i * lineHeight);
        });
      }
      ctx2.restore();
    }
    function destroyCaptionOverlay() {
      const ov = document.getElementById("ieCaptionOverlay");
      if (ov) {
        ov.style.display = "none";
        ov.onpointerdown = null;
        ov.onpointermove = null;
        ov.onpointerup = null;
        ov.onpointerleave = null;
      }
    }
    function redrawCaptionPreview() {
      const ov = document.getElementById("ieCaptionOverlay");
      if (!ov || ov.style.display !== "block" || !hasImage()) return;
      const presetId = document.querySelector("#ieCaptionPresets button.active")?.dataset?.preset || "impact";
      const preset = captionPresets().find((p) => p.id === presetId) || captionPresets()[0];
      const text = document.getElementById("ieCaptionText")?.value?.trim() || "";
      const ovCtx = ov.getContext("2d");
      ovCtx.drawImage(canvas, 0, 0);
      if (text) {
        renderCaptionOnCanvas(ovCtx, preset, text, ov.width, ov.height, { x: captionPosX, y: captionPosY });
      }
    }
    function initCaptionOverlay() {
      const ov = document.getElementById("ieCaptionOverlay");
      if (!ov || !hasImage()) return;
      ov.style.display = "block";
      syncOverlaySizeToCanvas(ov);
      ov.width = canvas.width;
      ov.height = canvas.height;
      redrawCaptionPreview();
      const getCanvasCoords = (e) => {
        const r = ov.getBoundingClientRect();
        const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
        return { x, y };
      };
      ov.onpointerdown = (e) => {
        if (e.button !== 0) return;
        captionDragging = true;
        const coords = getCanvasCoords(e);
        captionPosX = coords.x;
        captionPosY = coords.y;
        redrawCaptionPreview();
        ov.setPointerCapture(e.pointerId);
        e.preventDefault();
      };
      ov.onpointermove = (e) => {
        if (!captionDragging) return;
        const coords = getCanvasCoords(e);
        captionPosX = coords.x;
        captionPosY = coords.y;
        redrawCaptionPreview();
        e.preventDefault();
      };
      ov.onpointerup = ov.onpointerleave = () => {
        captionDragging = false;
      };
    }
    function buildCaptionOptions(optPanel) {
      optPanel.innerHTML = `
            <div class="ie-opt-row" style="flex-wrap:wrap;gap:8px;">
                <span class="field-label is-inline">${esc(t("imageedit.t30"))}</span>
                <div class="ie-filter-grid" id="ieCaptionPresets" style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;width:100%;"></div>
            </div>
            <div class="ie-opt-row" style="flex-direction:column;align-items:stretch;">
                <span class="field-label is-inline">${esc(t("imageedit.t31"))} <span style="color:var(--text-tertiary);font-weight:400;">${esc(t("imageedit.t32"))}</span></span>
                <textarea class="ie-opt-input" id="ieCaptionText" placeholder="${esc(t("imageedit.ph.ieCaptionText"))}" style="min-height:60px;resize:vertical;"></textarea>
            </div>
            <div class="ie-opt-row">
                <button class="btn btn-accent ie-apply-btn" id="ieCaptionApply">${esc(t("imageedit.btn.ieCaptionApply"))}</button>
            </div>`;
      const presetWrap = document.getElementById("ieCaptionPresets");
      captionPresets().forEach((p, i) => {
        const btn = document.createElement("button");
        btn.className = "ie-opt-btn" + (i === 0 ? " active" : "");
        btn.dataset.preset = p.id;
        btn.innerHTML = `<b class="ie-cap" data-cap="${p.id}" aria-hidden="true">${esc(t("imageedit.t09")).slice(0, 1)}</b>${p.label}`;
        btn.style.cssText = "display:flex;flex-direction:column;align-items:center;gap:7px;padding:10px 4px;";
        presetWrap.appendChild(btn);
      });
      presetWrap.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-preset]");
        if (!btn) return;
        presetWrap.querySelectorAll("button").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        redrawCaptionPreview();
      });
      const textEl = document.getElementById("ieCaptionText");
      textEl.addEventListener("input", () => redrawCaptionPreview());
      textEl.addEventListener("keyup", () => redrawCaptionPreview());
      if (document.fonts && document.fonts.load) {
        document.fonts.load('16px "KarmoSans"').catch(() => {
        });
      }
      document.getElementById("ieCaptionApply").onclick = applyCaption;
      if (hasImage()) initCaptionOverlay();
    }
    function applyCaption() {
      if (!requireImage()) return;
      const presetId = document.querySelector("#ieCaptionPresets button.active")?.dataset?.preset || "impact";
      const preset = captionPresets().find((p) => p.id === presetId) || captionPresets()[0];
      const text = document.getElementById("ieCaptionText")?.value?.trim();
      if (!text) {
        Toolbox.showToast(t("imageedit.t169"), "error");
        return;
      }
      pushHistory();
      renderCaptionOnCanvas(ctx, preset, text, canvas.width, canvas.height, { x: captionPosX, y: captionPosY });
      document.getElementById("ieCaptionText").value = "";
      redrawCaptionPreview();
      updateSizeLabel();
      Toolbox.showToast(t("imageedit.t170"), "success");
    }
    const STICKER_BASE = "img/stickers";
    let stickerImages = [];
    let stickerPosX = 0.5, stickerPosY = 0.5;
    let stickerScale = 0.2;
    let stickerDragging = false;
    let selectedStickerImg = null;
    let selectedStickerFile = null;
    function destroyStickerOverlay() {
      const ov = document.getElementById("ieStickerOverlay");
      if (ov) {
        ov.style.display = "none";
        ov.onpointerdown = null;
        ov.onpointermove = null;
        ov.onpointerup = null;
        ov.onpointerleave = null;
      }
    }
    function renderStickerOnCanvas(ctx2, img, canvasW, canvasH, posX, posY, scale) {
      if (!img || !img.complete || img.naturalWidth === 0) return;
      const baseSize = Math.min(canvasW, canvasH) * scale;
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const aspect = w / h;
      let drawW, drawH;
      if (aspect >= 1) {
        drawW = baseSize;
        drawH = baseSize / aspect;
      } else {
        drawH = baseSize;
        drawW = baseSize * aspect;
      }
      const x = posX * canvasW - drawW / 2;
      const y = posY * canvasH - drawH / 2;
      ctx2.drawImage(img, x, y, drawW, drawH);
    }
    function redrawStickerPreview() {
      const ov = document.getElementById("ieStickerOverlay");
      if (!ov || ov.style.display !== "block" || !hasImage()) return;
      const ovCtx = ov.getContext("2d");
      ovCtx.drawImage(canvas, 0, 0);
      if (selectedStickerImg) {
        renderStickerOnCanvas(ovCtx, selectedStickerImg, ov.width, ov.height, stickerPosX, stickerPosY, stickerScale);
      }
    }
    function initStickerOverlay() {
      const ov = document.getElementById("ieStickerOverlay");
      if (!ov || !hasImage()) return;
      ov.style.display = "block";
      syncOverlaySizeToCanvas(ov);
      ov.width = canvas.width;
      ov.height = canvas.height;
      redrawStickerPreview();
      const getCanvasCoords = (e) => {
        const r = ov.getBoundingClientRect();
        return {
          x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
          y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))
        };
      };
      ov.onpointerdown = (e) => {
        if (e.button !== 0) return;
        stickerDragging = true;
        const coords = getCanvasCoords(e);
        stickerPosX = coords.x;
        stickerPosY = coords.y;
        redrawStickerPreview();
        ov.setPointerCapture(e.pointerId);
        e.preventDefault();
      };
      ov.onpointermove = (e) => {
        if (!stickerDragging) return;
        const coords = getCanvasCoords(e);
        stickerPosX = coords.x;
        stickerPosY = coords.y;
        redrawStickerPreview();
        e.preventDefault();
      };
      ov.onpointerup = ov.onpointerleave = () => {
        stickerDragging = false;
      };
    }
    function buildStickerOptions(optPanel) {
      optPanel.innerHTML = `
            <div class="ie-opt-row" style="flex-wrap:wrap;gap:8px;">
                <span class="field-label is-inline">${esc(t("imageedit.t10"))} <span style="color:var(--text-tertiary);font-weight:400;">${esc(t("imageedit.t32"))}</span></span>
                <div class="ie-filter-grid" id="ieStickerGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(56px,1fr));gap:8px;width:100%;max-height:240px;overflow-y:auto;"></div>
            </div>
            <div class="ie-opt-row" style="align-items:center;gap:8px;">
                <span class="field-label is-inline">${esc(t("imageedit.t20"))}</span>
                <input type="range" class="ie-opt-range" id="ieStickerScale" min="5" max="50" value="20">
                <span id="ieStickerScaleVal" class="ie-opt-range-val">20%</span>
            </div>
            <div class="ie-opt-row">
                <button class="btn btn-accent ie-apply-btn" id="ieStickerApply">${esc(t("imageedit.btn.ieStickerApply"))}</button>
            </div>`;
      const grid = document.getElementById("ieStickerGrid");
      const scaleSlider = document.getElementById("ieStickerScale");
      const scaleVal = document.getElementById("ieStickerScaleVal");
      scaleSlider.oninput = () => {
        stickerScale = scaleSlider.value / 100;
        scaleVal.textContent = scaleSlider.value + "%";
        redrawStickerPreview();
      };
      function loadStickers(files) {
        if (!Array.isArray(files) || files.length === 0) {
          grid.innerHTML = t("imageedit.t171");
          return;
        }
        stickerImages = [];
        files.forEach((file, i) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          const btn = document.createElement("button");
          btn.className = "ie-opt-btn" + (i === 0 ? " active" : "");
          btn.dataset.file = file;
          btn.style.cssText = "padding:4px;min-width:44px;min-height:44px;display:flex;align-items:center;justify-content:center;";
          btn.innerHTML = '<img src="' + STICKER_BASE + "/" + encodeURIComponent(file) + '" alt="" style="max-width:40px;max-height:40px;object-fit:contain;" loading="lazy">';
          btn.onclick = () => {
            grid.querySelectorAll("button").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            if (btn._stickerImg) {
              selectedStickerImg = btn._stickerImg;
              selectedStickerFile = file;
              redrawStickerPreview();
            }
          };
          grid.appendChild(btn);
          img.onload = () => {
            btn._stickerImg = img;
            stickerImages.push(img);
            if (i === 0) {
              selectedStickerImg = img;
              selectedStickerFile = file;
            }
            redrawStickerPreview();
          };
          img.onerror = () => {
            stickerImages.push(null);
          };
          img.src = STICKER_BASE + "/" + encodeURIComponent(file);
        });
      }
      fetch(STICKER_BASE + "/stickers.json").then((r) => r.ok ? r.json() : []).then((files) => loadStickers(files)).catch(() => {
        grid.innerHTML = t("imageedit.t172");
      });
      document.getElementById("ieStickerApply").onclick = applySticker;
      if (hasImage()) initStickerOverlay();
    }
    function applySticker() {
      if (!requireImage()) return;
      if (!selectedStickerImg || !selectedStickerImg.complete) {
        Toolbox.showToast(t("imageedit.t173"), "error");
        return;
      }
      pushHistory();
      renderStickerOnCanvas(ctx, selectedStickerImg, canvas.width, canvas.height, stickerPosX, stickerPosY, stickerScale);
      redrawStickerPreview();
      updateSizeLabel();
      Toolbox.showToast(t("imageedit.t174"), "success");
    }
    let maskImageData = null;
    let maskInvert = false;
    let maskPreviewActive = false;
    function buildMaskOptions(optPanel) {
      optPanel.innerHTML = `
            <div class="ie-options-stack" style="display:flex;flex-direction:column;gap:10px;width:100%;">
                <div style="padding-bottom:20px;">
                    <span class="field-label is-inline" style="font-weight:600;margin-bottom:4px;">${esc(t("imageedit.t33"))}</span>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px;">
                        <button class="btn btn-outline ie-apply-btn" id="ieMaskLoadFile" >${esc(t("imageedit.btn.ieMaskLoadFile"))}</button>
                        <button class="btn btn-outline ie-apply-btn" id="ieMaskPaste" >${esc(t("imageedit.btn.ieMaskPaste"))}</button>
                        <div id="ieMaskPreviewWrap" style="display:none; align-items:center; gap:6px;">
                            <canvas id="ieMaskPreview" style="max-width:60px; max-height:40px; border:1px solid var(--border); border-radius:var(--radius-sm);"></canvas>
                            <span id="ieMaskInfo" class="field-label is-inline" style="font-size:var(--font-size-xs);"></span>
                        </div>
                        <span class="field-label is-inline">${esc(t("imageedit.t34"))}</span>
                        <select class="ie-opt-input" id="ieMaskInterpret" style="width:auto;">
                            <option value="alpha">${esc(t("imageedit.opt.alpha"))}</option>
                            <option value="luminance">${esc(t("imageedit.opt.luminance"))}</option>
                        </select>
                        <label id="ieMaskInvertLabel" style="display:none; align-items:center; gap:4px; font-size:var(--font-size-sm); color:var(--text-secondary); cursor:pointer;">
                            <input type="checkbox" id="ieMaskInvertCb"> ${esc(t("imageedit.label.ieMaskInvertCb"))}
                        </label>
                        <button class="btn btn-outline ie-apply-btn" id="ieMaskPreviewBtn" disabled >${esc(t("imageedit.btn.ieMaskPreviewBtn"))}</button>
                        <button class="btn btn-accent ie-apply-btn" id="ieMaskApplyBtn" disabled>${esc(t("imageedit.btn.ieMaskApplyBtn"))}</button>
                    </div>
                </div>
                <div>
                    <span class="field-label is-inline" style="font-weight:600;margin-bottom:4px;">${esc(t("imageedit.t35"))}</span>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px;">
                        <span class="field-label is-inline">${esc(t("imageedit.t36"))}</span>
                        <select class="ie-opt-input" id="ieSelfMaskTarget" style="width:auto;">
                            <option value="dark">${esc(t("imageedit.opt.dark"))}</option>
                            <option value="light">${esc(t("imageedit.opt.light"))}</option>
                        </select>
                        <span class="field-label is-inline">${esc(t("imageedit.t17"))}</span>
                        <input type="range" class="ie-opt-range" id="ieSelfMaskTol" min="1" max="128" value="30">
                        <span id="ieSelfMaskTolVal" class="field-label is-inline" style="min-width:28px;">30</span>
                        <span class="field-label is-inline">${esc(t("imageedit.t18"))}</span>
                        <input type="range" class="ie-opt-range" id="ieSelfMaskFeather" min="0" max="64" value="10">
                        <span id="ieSelfMaskFeatherVal" class="field-label is-inline" style="min-width:28px;">10</span>
                        <button class="btn btn-accent ie-apply-btn" id="ieSelfMaskApply">${esc(t("imageedit.btn.ieSelfMaskApply"))}</button>
                    </div>
                </div>
            </div>`;
      requestAnimationFrame(() => {
        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = "image/*";
        fileInput.style.display = "none";
        optPanel.appendChild(fileInput);
        document.getElementById("ieMaskLoadFile").onclick = () => fileInput.click();
        fileInput.onchange = (e) => {
          if (e.target.files[0]) loadMaskFromFile(e.target.files[0]);
        };
        document.getElementById("ieMaskPaste").onclick = async () => {
          try {
            const items = await navigator.clipboard.read();
            for (const item of items) {
              const imgType = item.types.find((t2) => t2.startsWith("image/"));
              if (imgType) {
                loadMaskFromFile(await item.getType(imgType));
                return;
              }
            }
            Toolbox.showToast(t("imageedit.t175"), "error");
          } catch {
            Toolbox.showToast(t("imageedit.t176"), "error");
          }
        };
        document.getElementById("ieMaskInterpret").onchange = () => {
          if (maskPreviewActive) refreshMaskSplitPreview();
        };
        document.getElementById("ieMaskInvertCb").onchange = (e) => {
          maskInvert = e.target.checked;
          updateMaskThumbPreview();
          if (maskPreviewActive) refreshMaskSplitPreview();
        };
        document.getElementById("ieMaskPreviewBtn").onclick = showMaskSplitPreview;
        document.getElementById("ieMaskApplyBtn").onclick = applyMaskToImage;
        document.getElementById("ieSelfMaskTol").oninput = (e) => {
          document.getElementById("ieSelfMaskTolVal").textContent = e.target.value;
        };
        document.getElementById("ieSelfMaskFeather").oninput = (e) => {
          document.getElementById("ieSelfMaskFeatherVal").textContent = e.target.value;
        };
        document.getElementById("ieSelfMaskApply").onclick = applySelfMask;
      });
    }
    function loadMaskFromFile(fileOrBlob) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const cvs = document.createElement("canvas");
          cvs.width = img.naturalWidth;
          cvs.height = img.naturalHeight;
          cvs.getContext("2d").drawImage(img, 0, 0);
          maskImageData = cvs;
          updateMaskThumbPreview();
          const applyBtn = document.getElementById("ieMaskApplyBtn");
          const prevBtn = document.getElementById("ieMaskPreviewBtn");
          if (applyBtn) applyBtn.disabled = false;
          if (prevBtn) prevBtn.disabled = false;
          document.getElementById("ieMaskPreviewWrap").style.display = "flex";
          document.getElementById("ieMaskInvertLabel").style.display = "flex";
          Toolbox.showToast(t("imageedit.t177"));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(fileOrBlob);
    }
    function updateMaskThumbPreview() {
      if (!maskImageData) return;
      const preview = document.getElementById("ieMaskPreview");
      if (!preview) return;
      const w = maskImageData.width, h = maskImageData.height;
      const scale = Math.min(60 / w, 40 / h, 1);
      preview.width = Math.round(w * scale);
      preview.height = Math.round(h * scale);
      const pc = preview.getContext("2d");
      pc.drawImage(maskImageData, 0, 0, preview.width, preview.height);
      if (maskInvert) {
        pc.globalCompositeOperation = "difference";
        pc.fillStyle = "#fff";
        pc.fillRect(0, 0, preview.width, preview.height);
        pc.globalCompositeOperation = "source-over";
      }
      const info = document.getElementById("ieMaskInfo");
      if (info) info.textContent = `${w}\xD7${h}${maskInvert ? t("imageedit.t178") : ""}`;
    }
    function computeMaskedImageData() {
      const w = canvas.width, h = canvas.height;
      const useAlpha = (document.getElementById("ieMaskInterpret")?.value || "alpha") === "alpha";
      const src = ctx.getImageData(0, 0, w, h);
      const maskCvs = document.createElement("canvas");
      maskCvs.width = w;
      maskCvs.height = h;
      maskCvs.getContext("2d").drawImage(maskImageData, 0, 0, w, h);
      const mask = maskCvs.getContext("2d").getImageData(0, 0, w, h).data;
      const out = new Uint8ClampedArray(w * h * 4);
      const srcD = src.data;
      for (let i = 0; i < out.length; i += 4) {
        let f;
        if (useAlpha) {
          f = mask[i + 3] / 255;
        } else {
          const lum = mask[i] * 0.299 + mask[i + 1] * 0.587 + mask[i + 2] * 0.114;
          f = lum / 255;
        }
        if (maskInvert) f = 1 - f;
        out[i] = srcD[i];
        out[i + 1] = srcD[i + 1];
        out[i + 2] = srcD[i + 2];
        out[i + 3] = Math.round(srcD[i + 3] * f);
      }
      return new ImageData(out, w, h);
    }
    function showMaskSplitPreview() {
      if (!requireImage() || !maskImageData) return;
      maskPreviewActive = true;
      const overlay = document.getElementById("ieMaskPreviewOverlay");
      const box = document.getElementById("ieMaskPreviewBox");
      const inner = document.getElementById("ieMaskPreviewInner");
      const layerBefore = document.getElementById("ieMaskLayerBefore");
      const layerAfter = document.getElementById("ieMaskLayerAfter");
      const beforeCvs = document.getElementById("ieMaskBefore");
      const afterCvs = document.getElementById("ieMaskAfter");
      const divider = document.getElementById("ieMaskPreviewDivider");
      const rangeInput = document.getElementById("ieMaskPreviewRange");
      const closeBtn = document.getElementById("ieMaskPreviewClose");
      if (!overlay || !box || !inner || !layerBefore || !layerAfter || !beforeCvs || !afterCvs || !divider || !rangeInput) return;
      overlay.classList.add("active");
      canvas.style.visibility = "hidden";
      const w = canvas.width, h = canvas.height;
      beforeCvs.width = w;
      beforeCvs.height = h;
      afterCvs.width = w;
      afterCvs.height = h;
      beforeCvs.getContext("2d").putImageData(ctx.getImageData(0, 0, w, h), 0, 0);
      afterCvs.getContext("2d").putImageData(computeMaskedImageData(), 0, 0);
      const ow = overlay.clientWidth || 400, oh = overlay.clientHeight || 300;
      const pad = 60;
      const scale = Math.min((ow - 24) / w, (oh - pad) / h, 1);
      const dispW = Math.round(w * scale), dispH = Math.round(h * scale);
      inner.style.width = dispW + "px";
      inner.style.height = dispH + "px";
      beforeCvs.style.width = dispW + "px";
      beforeCvs.style.height = dispH + "px";
      afterCvs.style.width = dispW + "px";
      afterCvs.style.height = dispH + "px";
      box.style.width = dispW + "px";
      let splitPct = 50;
      rangeInput.value = 50;
      function updateSplit() {
        const pct = splitPct;
        layerBefore.style.clipPath = "inset(0 " + (100 - pct) + "% 0 0)";
        layerAfter.style.clipPath = "inset(0 0 0 " + pct + "%)";
        divider.style.left = pct + "%";
        rangeInput.value = Math.round(pct);
      }
      updateSplit();
      rangeInput.oninput = () => {
        splitPct = parseInt(rangeInput.value, 10);
        updateSplit();
      };
      let dragging = false;
      function onMove(e) {
        if (!dragging) return;
        const rect = inner.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width * 100;
        splitPct = Math.max(0, Math.min(100, x));
        updateSplit();
      }
      function onUp() {
        dragging = false;
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
      }
      divider.onmousedown = (e) => {
        e.preventDefault();
        dragging = true;
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      };
      closeBtn.onclick = () => {
        overlay.classList.remove("active");
        canvas.style.visibility = "";
        maskPreviewActive = false;
      };
    }
    function refreshMaskSplitPreview() {
      if (!maskPreviewActive || !maskImageData) return;
      const beforeCvs = document.getElementById("ieMaskBefore");
      const afterCvs = document.getElementById("ieMaskAfter");
      if (!beforeCvs || !afterCvs) return;
      const w = canvas.width, h = canvas.height;
      beforeCvs.getContext("2d").putImageData(ctx.getImageData(0, 0, w, h), 0, 0);
      afterCvs.getContext("2d").putImageData(computeMaskedImageData(), 0, 0);
    }
    function destroyMaskPreview() {
      const overlay = document.getElementById("ieMaskPreviewOverlay");
      if (overlay) overlay.classList.remove("active");
      canvas.style.visibility = "";
      maskPreviewActive = false;
    }
    function applyMaskToImage() {
      if (!requireImage()) return;
      if (!maskImageData) {
        Toolbox.showToast(t("imageedit.t179"), "error");
        return;
      }
      const masked = computeMaskedImageData();
      ctx.putImageData(masked, 0, 0);
      destroyMaskPreview();
      pushHistory();
      updateSizeLabel();
      Toolbox.showToast(t("imageedit.t180"));
      Mdd.linePreset("success", { msg: t("imageedit.t181") });
    }
    function applySelfMask() {
      if (!requireImage()) return;
      const target = document.getElementById("ieSelfMaskTarget")?.value || "dark";
      const tol = parseInt(document.getElementById("ieSelfMaskTol")?.value || "30", 10);
      const feather = parseInt(document.getElementById("ieSelfMaskFeather")?.value || "10", 10);
      const w = canvas.width, h = canvas.height;
      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
        let alpha;
        if (target === "dark") {
          if (lum <= tol) {
            alpha = 0;
          } else if (feather > 0 && lum < tol + feather) {
            alpha = (lum - tol) / feather;
          } else {
            alpha = 1;
          }
        } else {
          const invLum = 255 - lum;
          if (invLum <= tol) {
            alpha = 0;
          } else if (feather > 0 && invLum < tol + feather) {
            alpha = (invLum - tol) / feather;
          } else {
            alpha = 1;
          }
        }
        d[i + 3] = Math.round(d[i + 3] * alpha);
      }
      ctx.putImageData(imgData, 0, 0);
      pushHistory();
      updateSizeLabel();
      const label = target === "dark" ? t("imageedit.t182") : t("imageedit.t183");
      Toolbox.showToast(`${label} \uC601\uC5ED \uC81C\uAC70 \uC644\uB8CC!`);
      Mdd.linePreset("success", { msg: t("imageedit.t184") });
    }
    function initCrop() {
      const overlay = document.getElementById("ieCropOverlay");
      if (!overlay || !hasImage()) return;
      syncOverlaySizeToCanvas(overlay);
      overlay.classList.add("active");
      const cw = canvas.offsetWidth;
      const ch = canvas.offsetHeight;
      const scaleX = canvas.width / cw;
      const scaleY = canvas.height / ch;
      let cx, cy;
      let cropDispW, cropDispH;
      if (cropAspect) {
        const displayAspect = cw / ch;
        if (cropAspect > displayAspect) {
          cropDispW = cw * 0.8;
          cropDispH = cropDispW / cropAspect;
        } else {
          cropDispH = ch * 0.8;
          cropDispW = cropDispH * cropAspect;
        }
        cx = (cw - cropDispW) / 2;
        cy = (ch - cropDispH) / 2;
      } else {
        const pad = 0.1;
        cx = Math.round(cw * pad);
        cy = Math.round(ch * pad);
        cropDispW = Math.round(cw * (1 - 2 * pad));
        cropDispH = Math.round(ch * (1 - 2 * pad));
      }
      cropState = {
        x: Math.round(cx),
        y: Math.round(cy),
        w: Math.round(cropDispW),
        h: Math.round(cropDispH),
        scaleX,
        scaleY,
        maxW: cw,
        maxH: ch,
        dragging: null,
        startX: 0,
        startY: 0,
        startCrop: null
      };
      renderCropRegion();
    }
    function destroyCrop() {
      const overlay = document.getElementById("ieCropOverlay");
      if (overlay) overlay.classList.remove("active");
      cropState = null;
    }
    function renderCropRegion() {
      if (!cropState) return;
      const region = document.getElementById("ieCropRegion");
      if (!region) return;
      region.style.left = cropState.x + "px";
      region.style.top = cropState.y + "px";
      region.style.width = cropState.w + "px";
      region.style.height = cropState.h + "px";
      const info = document.getElementById("ieCropInfo");
      if (info) {
        const rw = Math.round(cropState.w * cropState.scaleX);
        const rh = Math.round(cropState.h * cropState.scaleY);
        info.textContent = `\uC120\uD0DD \uC601\uC5ED: ${rw} \xD7 ${rh}`;
      }
    }
    function constrainCropAspect(baseX, baseY, dx, dy) {
      if (!cropAspect) return { dx, dy };
      const adx = Math.abs(dx), ady = Math.abs(dy);
      const dominant = adx > ady ? "x" : "y";
      if (dominant === "x") {
        dy = Math.sign(dy || 1) * (adx / cropAspect);
      } else {
        dx = Math.sign(dx || 1) * (ady * cropAspect);
      }
      return { dx, dy };
    }
    function onCropPointerDown(e) {
      if (!cropState) return;
      if (e.button !== 0) return;
      if (viewSpaceDown) return;
      const overlay = document.getElementById("ieCropOverlay");
      const oRect = overlay.getBoundingClientRect();
      const mx = e.clientX - oRect.left;
      const my = e.clientY - oRect.top;
      const target = e.target;
      if (target.classList.contains("ie-crop-handle")) {
        cropState.dragging = target.dataset.dir;
      } else if (target.id === "ieCropRegion") {
        cropState.dragging = "move";
      } else {
        cropState.dragging = "new";
        cropState.x = mx;
        cropState.y = my;
        cropState.w = 0;
        cropState.h = 0;
      }
      cropState.startX = mx;
      cropState.startY = my;
      cropState.startCrop = { x: cropState.x, y: cropState.y, w: cropState.w, h: cropState.h };
      e.preventDefault();
    }
    function onCropPointerMove(e) {
      if (!cropState || !cropState.dragging) return;
      const overlay = document.getElementById("ieCropOverlay");
      const oRect = overlay.getBoundingClientRect();
      const mx = e.clientX - oRect.left;
      const my = e.clientY - oRect.top;
      const dx = mx - cropState.startX;
      const dy = my - cropState.startY;
      const s = cropState.startCrop;
      const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      if (cropState.dragging === "move") {
        cropState.x = clamp(s.x + dx, 0, cropState.maxW - s.w);
        cropState.y = clamp(s.y + dy, 0, cropState.maxH - s.h);
      } else if (cropState.dragging === "new") {
        let rawW = mx - cropState.startX;
        let rawH = my - cropState.startY;
        if (cropAspect) {
          const c = constrainCropAspect(0, 0, rawW, rawH);
          rawW = c.dx;
          rawH = c.dy;
        }
        const x1 = clamp(Math.min(cropState.startX, cropState.startX + rawW), 0, cropState.maxW);
        const y1 = clamp(Math.min(cropState.startY, cropState.startY + rawH), 0, cropState.maxH);
        const x2 = clamp(Math.max(cropState.startX, cropState.startX + rawW), 0, cropState.maxW);
        const y2 = clamp(Math.max(cropState.startY, cropState.startY + rawH), 0, cropState.maxH);
        cropState.x = x1;
        cropState.y = y1;
        cropState.w = x2 - x1;
        cropState.h = y2 - y1;
      } else {
        const d = cropState.dragging;
        let nx = s.x, ny = s.y, nw = s.w, nh = s.h;
        if (cropAspect) {
          if (d === "se") {
            const c = constrainCropAspect(0, 0, dx, dy);
            nw = clamp(s.w + c.dx, 10, cropState.maxW - s.x);
            nh = nw / cropAspect;
          } else if (d === "nw") {
            const c = constrainCropAspect(0, 0, -dx, -dy);
            nw = clamp(s.w + c.dx, 10, s.x + s.w);
            nh = nw / cropAspect;
            nx = s.x + s.w - nw;
            ny = s.y + s.h - nh;
          } else if (d === "ne") {
            const c = constrainCropAspect(0, 0, dx, -dy);
            nw = clamp(s.w + c.dx, 10, cropState.maxW - s.x);
            nh = nw / cropAspect;
            ny = s.y + s.h - nh;
          } else if (d === "sw") {
            const c = constrainCropAspect(0, 0, -dx, dy);
            nw = clamp(s.w + c.dx, 10, s.x + s.w);
            nh = nw / cropAspect;
            nx = s.x + s.w - nw;
          }
        } else {
          if (d.includes("w")) {
            nx = clamp(s.x + dx, 0, s.x + s.w - 10);
            nw = s.w - (nx - s.x);
          }
          if (d.includes("e")) {
            nw = clamp(s.w + dx, 10, cropState.maxW - s.x);
          }
          if (d.includes("n")) {
            ny = clamp(s.y + dy, 0, s.y + s.h - 10);
            nh = s.h - (ny - s.y);
          }
          if (d.includes("s")) {
            nh = clamp(s.h + dy, 10, cropState.maxH - s.y);
          }
        }
        cropState.x = nx;
        cropState.y = ny;
        cropState.w = nw;
        cropState.h = nh;
      }
      renderCropRegion();
      e.preventDefault();
    }
    function onCropPointerUp() {
      if (cropState) cropState.dragging = null;
    }
    function applyCrop() {
      if (!cropState || !requireImage()) return;
      const sx = Math.round(cropState.x * cropState.scaleX);
      const sy = Math.round(cropState.y * cropState.scaleY);
      const sw = Math.max(1, Math.round(cropState.w * cropState.scaleX));
      const sh = Math.max(1, Math.round(cropState.h * cropState.scaleY));
      const imgData = ctx.getImageData(sx, sy, sw, sh);
      canvas.width = sw;
      canvas.height = sh;
      ctx.putImageData(imgData, 0, 0);
      pushHistory();
      updateSizeLabel();
      destroyCrop();
      if (activeTool === "crop") initCrop();
      Toolbox.showToast(t("imageedit.t185"));
    }
    function exportDownload(format) {
      if (!requireImage()) return;
      const mime = format === "jpeg" ? "image/jpeg" : "image/png";
      const quality = format === "jpeg" ? jpegQuality : void 0;
      canvas.toBlob((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        const dlExt = format === "jpeg" ? "jpg" : format;
        a.download = ieDownloadFilenameFromDisplayName(ieImageSourceMeta.displayName, dlExt);
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        const sizeKB = (blob.size / 1024).toFixed(1);
        Toolbox.showToast(t("imageedit.t186") + sizeKB + " KB)");
        const nextAnchor = document.getElementById("ieSizeLabel");
        if (nextAnchor) {
          Toolbox.offerNext?.(nextAnchor, {
            blob,
            name: ieDownloadFilenameFromDisplayName(ieImageSourceMeta.displayName, dlExt),
            from: "imageedit"
          });
        }
      }, mime, quality);
    }
    async function exportClipboard() {
      if (!requireImage()) return;
      try {
        const blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        Toolbox.showToast(t("imageedit.t187"));
      } catch (e) {
        Toolbox.showToast(t("imageedit.t188"), "error", e);
      }
    }
    async function exportToLibrary() {
      if (!requireImage()) return;
      try {
        const dataUrl = canvas.toDataURL("image/png");
        await globalThis.ImageDB.save({
          id: "edit_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
          url: dataUrl,
          prompt: t("imageedit.t189"),
          model: "imageedit",
          modelName: t("imageedit.t190"),
          timestamp: Date.now(),
          tokens: null,
          elapsed: null
        });
        Toolbox.showToast(t("imageedit.t191"));
        Mdd.linePreset("success", { msg: t("imageedit.t192") });
      } catch (e) {
        Toolbox.showToast(t("imageedit.t193"), "error", e);
      }
    }
    function loadIeConvertSettings() {
      let o = {};
      try {
        o = JSON.parse(localStorage.getItem(IE_CONVERT_STORAGE) || "{}") || {};
      } catch (_) {
      }
      return {
        outFmt: o.outFmt === "jpeg" || o.outFmt === "webp" || o.outFmt === "png" ? o.outFmt : IE_CV_DEFAULTS.outFmt,
        quality: Math.min(100, Math.max(5, parseInt(o.quality, 10) || IE_CV_DEFAULTS.quality)),
        maxPreset: typeof o.maxPreset === "string" ? o.maxPreset : IE_CV_DEFAULTS.maxPreset,
        maxCustom: Math.min(16384, Math.max(64, parseInt(o.maxCustom, 10) || IE_CV_DEFAULTS.maxCustom)),
        bg: typeof o.bg === "string" && /^#[0-9a-fA-F]{6}$/.test(o.bg) ? o.bg : IE_CV_DEFAULTS.bg,
        fillAlpha: !!o.fillAlpha,
        smoothing: o.smoothing === "low" || o.smoothing === "medium" ? o.smoothing : IE_CV_DEFAULTS.smoothing
      };
    }
    function saveIeConvertSettings(s) {
      try {
        localStorage.setItem(IE_CONVERT_STORAGE, JSON.stringify(s));
      } catch (_) {
      }
    }
    function ieCvMaxLong(preset, customVal) {
      if (preset === "custom") return customVal > 0 ? customVal : 0;
      if (!preset) return 0;
      const n = parseInt(preset, 10);
      return n > 0 ? n : 0;
    }
    function ieCvPersistFromPanel() {
      const fmtEl = document.querySelector('input[name="ieCvFmt"]:checked');
      const maxPreset = document.getElementById("ieCvMaxPreset");
      const maxCustom = document.getElementById("ieCvMaxCustom");
      const q = document.getElementById("ieCvQuality");
      const bg = document.getElementById("ieCvBg");
      const fa = document.getElementById("ieCvFillAlpha");
      const sm = document.getElementById("ieCvSmooth");
      if (!fmtEl || !maxPreset || !maxCustom || !q || !bg || !fa || !sm) return;
      saveIeConvertSettings({
        outFmt: fmtEl.value,
        quality: parseInt(q.value, 10),
        maxPreset: maxPreset.value,
        maxCustom: parseInt(maxCustom.value, 10) || IE_CV_DEFAULTS.maxCustom,
        bg: bg.value,
        fillAlpha: fa.checked,
        smoothing: sm.value
      });
    }
    function ieCvOptsFromPanel(IC) {
      const fmtEl = document.querySelector('input[name="ieCvFmt"]:checked');
      const fmt = fmtEl ? fmtEl.value : "png";
      const maxPreset = document.getElementById("ieCvMaxPreset");
      const maxCustom = document.getElementById("ieCvMaxCustom");
      const q = document.getElementById("ieCvQuality");
      const bg = document.getElementById("ieCvBg");
      const fa = document.getElementById("ieCvFillAlpha");
      const sm = document.getElementById("ieCvSmooth");
      const mime = fmt === "jpeg" ? IC.MIME_JPEG : fmt === "webp" ? IC.MIME_WEBP : IC.MIME_PNG;
      return {
        outputMime: mime,
        quality: (parseInt(q && q.value, 10) || 92) / 100,
        maxLongSide: ieCvMaxLong(maxPreset && maxPreset.value, parseInt(maxCustom && maxCustom.value, 10) || 1920),
        background: bg && bg.value || "#ffffff",
        fillAlpha: !!(fa && fa.checked),
        smoothing: sm && sm.value || "high"
      };
    }
    function ieCvSettingsKeyFromPanel() {
      const fmtEl = document.querySelector('input[name="ieCvFmt"]:checked');
      const maxPreset = document.getElementById("ieCvMaxPreset");
      const maxCustom = document.getElementById("ieCvMaxCustom");
      const q = document.getElementById("ieCvQuality");
      const bg = document.getElementById("ieCvBg");
      const fa = document.getElementById("ieCvFillAlpha");
      const sm = document.getElementById("ieCvSmooth");
      return JSON.stringify({
        f: fmtEl ? fmtEl.value : "png",
        q: q ? q.value : "92",
        mp: maxPreset ? maxPreset.value : "",
        mc: maxCustom ? maxCustom.value : "",
        bg: bg ? bg.value : "",
        fa: fa ? fa.checked : false,
        sm: sm ? sm.value : "high",
        cw: canvas && canvas.width,
        ch: canvas && canvas.height
      });
    }
    function ieCvInvalidatePreview() {
      convertPreviewBlob = null;
      convertPreviewKey = "";
    }
    function ieCvSyncResampleRow() {
      const row = document.getElementById("ieCvResampleRow");
      const sel = document.getElementById("ieCvMaxPreset");
      if (!row || !sel) return;
      row.style.display = sel.value ? "flex" : "none";
    }
    function ieCvSyncQualityRow(IC) {
      const fmtEl = document.querySelector('input[name="ieCvFmt"]:checked');
      const fmt = fmtEl ? fmtEl.value : "png";
      const lossy = fmt === "jpeg" || fmt === "webp";
      const row = document.getElementById("ieCvQlRow");
      const ql = document.getElementById("ieCvQlLabel");
      const q = document.getElementById("ieCvQuality");
      const qv = document.getElementById("ieCvQualityVal");
      const hint = document.getElementById("ieCvHint");
      if (!row || !q) return;
      row.style.opacity = lossy ? "1" : "0.45";
      q.disabled = !lossy;
      if (ql) ql.style.opacity = lossy ? "1" : "0.45";
      if (qv) qv.style.opacity = lossy ? "1" : "0.45";
      if (hint) {
        const tail = t("imageedit.t194");
        if (fmt === "jpeg") {
          hint.textContent = t("imageedit.t195") + tail;
        } else if (fmt === "webp") {
          hint.textContent = t("imageedit.t196") + tail;
        } else {
          hint.textContent = t("imageedit.t197") + tail;
        }
      }
    }
    function ieCvRevokeLightboxUrls(lb) {
      const list = lb._ieCvRevokeUrls;
      if (list && list.length) {
        list.forEach((u) => {
          if (u && String(u).indexOf("blob:") === 0) {
            try {
              URL.revokeObjectURL(u);
            } catch (_) {
            }
          }
        });
      }
      lb._ieCvRevokeUrls = null;
      lb._ieCvPreviewUrl = "";
      lb._ieCvOriginalUrl = "";
      lb._ieCvMeta = null;
    }
    function ieCvFormatLbBytes(n) {
      if (n == null || n < 0 || !Number.isFinite(n)) return ". ";
      if (n < 1024) return n + " B";
      if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
      return (n / (1024 * 1024)).toFixed(n < 10485760 ? 2 : 1) + " MB";
    }
    function ieCvFormatLbMetaLine(label, m) {
      if (!m) return label + ": . ";
      const parts = [];
      if (m.w > 0 && m.h > 0) parts.push(m.w + " \xD7 " + m.h + " px");
      else if (m.w > 0) parts.push(m.w + " px");
      if (m.bytes != null && m.bytes >= 0) parts.push(ieCvFormatLbBytes(m.bytes));
      if (!parts.length) return label + ": . ";
      return label + ": " + parts.join(", ");
    }
    function ieCvFormatOriginalMetaLine(m) {
      const label = t("imageedit.t198");
      if (!m || !(m.w > 0) || !(m.h > 0)) return label + ": . ";
      const parts = [m.w + " \xD7 " + m.h + " px"];
      const nw = m.naturalW, nh = m.naturalH;
      if (nw > 0 && nh > 0 && (nw !== m.w || nh !== m.h)) {
        parts.push(t("imageedit.t199") + nw + "\xD7" + nh);
      }
      if (m.bytes != null && m.bytes >= 0) {
        const b = ieCvFormatLbBytes(m.bytes);
        if (m.bytesKind === "file") parts.push(b + t("imageedit.t72"));
        else if (m.bytesKind === "dataUrl") parts.push("\u2248" + b + t("imageedit.t74"));
        else parts.push(b);
      } else {
        parts.push(t("imageedit.t200"));
      }
      return label + ": " + parts.join(", ");
    }
    function ieCvLightboxUpdateMeta(lb, mode) {
      const el = lb.querySelector("#ieCvLbMeta");
      if (!el) return;
      const meta = lb._ieCvMeta;
      if (!meta) {
        el.textContent = "";
        return;
      }
      const showOriginal = mode === "original" && lb._ieCvOriginalUrl;
      if (showOriginal) {
        el.textContent = ieCvFormatOriginalMetaLine(meta.original);
        return;
      }
      el.textContent = ieCvFormatLbMetaLine(t("imageedit.btn.ieCvPreview"), meta.preview);
    }
    function ieCvLightboxSetView(lb, mode) {
      const preview = lb._ieCvPreviewUrl;
      const original = lb._ieCvOriginalUrl;
      const img = lb.querySelector(".ie-cv-lightbox-inner img") || lb.querySelector("img");
      if (!img || !preview) return;
      const showOriginal = mode === "original" && original;
      img.src = showOriginal ? original : preview;
      img.alt = showOriginal ? t("imageedit.t201") : t("imageedit.btn.ieCvPreview");
      lb.querySelectorAll(".ie-cv-lb-btn").forEach((b) => {
        const v = b.getAttribute("data-ie-cv-view");
        b.classList.toggle("ie-cv-lb-active", showOriginal ? v === "original" : v === "preview");
      });
      ieCvLightboxUpdateMeta(lb, showOriginal ? "original" : "preview");
    }
    function ieCvEnsureLightboxShell() {
      let lb = document.getElementById("ieCvLightbox");
      if (!lb) {
        lb = document.createElement("div");
        lb.id = "ieCvLightbox";
        lb.className = "ie-cv-lightbox";
        lb.setAttribute("role", "dialog");
        lb.setAttribute("aria-label", t("imageedit.btn.ieCvPreview"));
        lb.innerHTML = '<div class="ie-cv-lightbox-fill">' + t("imageedit.t202") + t("imageedit.t203") + '<div class="ie-cv-lb-btn-row">' + t("imageedit.t204") + t("imageedit.t205") + '</div><div class="ie-cv-lb-meta" id="ieCvLbMeta" aria-live="polite"></div></div></div>';
        lb.addEventListener("click", (e) => {
          if (e.target.closest(".ie-cv-lightbox-bar")) return;
          ieCvCloseLightbox();
        });
        lb.querySelectorAll(".ie-cv-lb-btn").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const v = btn.getAttribute("data-ie-cv-view");
            if (v) ieCvLightboxSetView(lb, v);
          });
        });
        document.body.appendChild(lb);
      } else if (!lb.querySelector(".ie-cv-lightbox-bar")) {
        lb.onclick = null;
        ieCvRevokeLightboxUrls(lb);
        const img = lb.querySelector("img");
        const prevAlt = img && img.getAttribute("alt") || t("imageedit.btn.ieCvPreview");
        lb.innerHTML = '<div class="ie-cv-lightbox-fill"><div class="ie-cv-lightbox-inner"><img alt="' + prevAlt.replace(/"/g, "&quot;") + '"></div>' + t("imageedit.t203") + '<div class="ie-cv-lb-btn-row">' + t("imageedit.t204") + t("imageedit.t205") + '</div><div class="ie-cv-lb-meta" id="ieCvLbMeta" aria-live="polite"></div></div></div>';
        lb.addEventListener("click", (e) => {
          if (e.target.closest(".ie-cv-lightbox-bar")) return;
          ieCvCloseLightbox();
        });
        lb.querySelectorAll(".ie-cv-lb-btn").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const v = btn.getAttribute("data-ie-cv-view");
            if (v) ieCvLightboxSetView(lb, v);
          });
        });
      }
      return lb;
    }
    function ieCvCloseLightbox() {
      const lb = document.getElementById("ieCvLightbox");
      if (!lb) return;
      lb.classList.remove("open");
      const img = lb.querySelector(".ie-cv-lightbox-inner img") || lb.querySelector("img");
      if (img) img.removeAttribute("src");
      const metaEl = lb.querySelector("#ieCvLbMeta");
      if (metaEl) metaEl.textContent = "";
      ieCvRevokeLightboxUrls(lb);
      document.removeEventListener("keydown", ieCvOnEscape);
    }
    function ieCvOnEscape(e) {
      if (e.key === "Escape") ieCvCloseLightbox();
    }
    function ieCvOpenLightbox(previewUrl, originalUrl, meta) {
      const lb = ieCvEnsureLightboxShell();
      ieCvRevokeLightboxUrls(lb);
      lb._ieCvPreviewUrl = previewUrl;
      lb._ieCvOriginalUrl = originalUrl || "";
      lb._ieCvRevokeUrls = originalUrl ? [previewUrl, originalUrl] : [previewUrl];
      lb._ieCvMeta = meta && typeof meta === "object" ? meta : null;
      const img = lb.querySelector(".ie-cv-lightbox-inner img") || lb.querySelector("img");
      const origBtn = lb.querySelector('[data-ie-cv-view="original"]');
      if (origBtn) origBtn.style.display = originalUrl ? "" : "none";
      img.src = previewUrl;
      img.alt = t("imageedit.btn.ieCvPreview");
      lb.querySelectorAll(".ie-cv-lb-btn").forEach((b) => {
        const v = b.getAttribute("data-ie-cv-view");
        b.classList.toggle("ie-cv-lb-active", v === "preview");
      });
      ieCvLightboxUpdateMeta(lb, "preview");
      const wasOpen = lb.classList.contains("open");
      lb.classList.add("open");
      if (!wasOpen) document.addEventListener("keydown", ieCvOnEscape);
    }
    function ieCvProbeImageBlobSize(blob) {
      if (typeof createImageBitmap === "function") {
        return createImageBitmap(blob).then(
          (bmp) => {
            const w = bmp.width;
            const h = bmp.height;
            try {
              bmp.close();
            } catch (_) {
            }
            return { w, h };
          },
          () => ({ w: 0, h: 0 })
        );
      }
      return new Promise((resolve) => {
        const u = URL.createObjectURL(blob);
        const im = new Image();
        im.onload = () => {
          resolve({ w: im.naturalWidth, h: im.naturalHeight });
          URL.revokeObjectURL(u);
        };
        im.onerror = () => {
          resolve({ w: 0, h: 0 });
          URL.revokeObjectURL(u);
        };
        im.src = u;
      });
    }
    function withCanvasAsImage(fn) {
      if (!hasImage()) return;
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
          fn(img, url, blob);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          Toolbox.showToast(t("imageedit.t206"), "error");
        };
        img.src = url;
      }, "image/png");
    }
    function buildConvertOptions(optPanel) {
      const IC = window.KarmoLabImageConvert;
      const Batch = window.KarmoLabImageBatch;
      if (!IC) {
        optPanel.innerHTML = t("imageedit.t207");
        return;
      }
      convertPreviewBlob = null;
      convertPreviewKey = "";
      const webpOk = IC.supportsWebpOutput();
      const st = loadIeConvertSettings();
      if (st.outFmt === "webp" && !webpOk) st.outFmt = "png";
      const maxOpts = t("imageedit.t208") + t("imageedit.t209") + t("imageedit.t210") + t("imageedit.t211") + t("imageedit.t212") + t("imageedit.t213") + t("imageedit.t214") + t("imageedit.t215") + t("imageedit.t216") + t("imageedit.t217") + t("imageedit.t218") + t("imageedit.t219") + t("imageedit.t220");
      optPanel.innerHTML = `
            <div class="ie-opt-row" style="flex-wrap:wrap;align-items:center;gap:8px;width:100%;">
                <span class="field-label is-inline">${esc(t("imageedit.t37"))}</span>
                <label class="ie-cv-fmt"><input type="radio" name="ieCvFmt" value="png" ${st.outFmt === "png" ? "checked" : ""}> PNG</label>
                <label class="ie-cv-fmt"><input type="radio" name="ieCvFmt" value="jpeg" ${st.outFmt === "jpeg" ? "checked" : ""}> JPEG</label>
                <label class="ie-cv-fmt${webpOk ? "" : " ie-cv-off"}"><input type="radio" name="ieCvFmt" value="webp" ${st.outFmt === "webp" && webpOk ? "checked" : ""} ${webpOk ? "" : "disabled"}> WebP</label>
            </div>
            <div class="ie-opt-row" id="ieCvQlRow" style="flex-wrap:wrap;align-items:center;gap:8px;">
                <span class="field-label is-inline" id="ieCvQlLabel">${esc(t("imageedit.label.ieCvQlLabel"))}</span>
                <input type="range" class="ie-opt-range" id="ieCvQuality" min="5" max="100" value="${st.quality}">
                <span class="ie-opt-range-val" id="ieCvQualityVal">${st.quality}%</span>
            </div>
            <div class="ie-opt-row" style="flex-wrap:wrap;align-items:center;gap:8px;">
                <span class="field-label is-inline">${esc(t("imageedit.t38"))}</span>
                <select class="ie-opt-input" id="ieCvMaxPreset" style="width:auto;min-width:132px;font-family:inherit;">${maxOpts}</select>
                <input type="number" class="ie-opt-input" id="ieCvMaxCustom" min="64" max="16384" value="${st.maxCustom}" title="px" style="width:88px;">
            </div>
            <div class="ie-opt-row" id="ieCvResampleRow" style="flex-wrap:wrap;align-items:center;gap:8px;">
                <span class="field-label is-inline">${esc(t("imageedit.t39"))}</span>
                <select class="ie-opt-input" id="ieCvSmooth" style="width:auto;min-width:120px;font-family:inherit;">
                    <option value="high" ${st.smoothing === "high" ? "selected" : ""}>${esc(t("imageedit.opt.high"))}</option>
                    <option value="medium" ${st.smoothing === "medium" ? "selected" : ""}>${esc(t("imageedit.opt.medium"))}</option>
                    <option value="low" ${st.smoothing === "low" ? "selected" : ""}>${esc(t("imageedit.opt.low"))}</option>
                </select>
            </div>
            <div class="ie-opt-row" style="flex-wrap:wrap;align-items:center;gap:8px;">
                <span class="field-label is-inline">${esc(t("imageedit.t40"))}</span>
                <input type="color" id="ieCvBg" value="${st.bg}" style="cursor:pointer;vertical-align:middle;">
                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:var(--font-size-2xs);color:var(--text-secondary);white-space:nowrap;">
                    <input type="checkbox" class="ie-opt-check" id="ieCvFillAlpha" ${st.fillAlpha ? "checked" : ""}> ${esc(t("imageedit.label.ieCvFillAlpha"))}
                </label>
            </div>
            <div class="ie-opt-row" style="flex-wrap:wrap;align-items:center;gap:8px;">
                <button type="button" class="ie-opt-btn" id="ieCvPreview">${esc(t("imageedit.btn.ieCvPreview"))}</button>
                <button type="button" class="btn btn-accent ie-apply-btn" id="ieCvDownload">${esc(t("imageedit.btn.ieCvDownload"))}</button>
            </div>
            <div class="ie-opt-row" style="width:100%;">
                <span class="field-label is-inline" id="ieCvHint" style="white-space:normal;font-weight:400;line-height:1.45;max-width:720px;"></span>
            </div>
            ${Batch ? `<div class="ie-opt-row ie-cv-batch" style="flex-direction:column;align-items:stretch;gap:10px;padding-top:20px;width:100%;">
                <span class="field-label is-inline" style="font-weight:600;">${esc(t("imageedit.t41"))}</span>
                <span class="field-label is-inline" style="white-space:normal;font-weight:400;line-height:1.45;">${esc(t("imageedit.t42"))} <strong>${esc(t("imageedit.t43"))}</strong>${esc(t("imageedit.t44"))}</span>
                <input type="file" id="ieCvBatchInput" accept="image/*" multiple style="display:none">
                <div style="display:flex;flex-wrap:wrap;gap:8px;">
                    <button type="button" class="ie-opt-btn" id="ieCvBatchPick">${esc(t("imageedit.btn.ieCvBatchPick"))}</button>
                    <button type="button" class="ie-opt-btn" id="ieCvBatchRun" disabled>${esc(t("imageedit.btn.ieCvBatchRun"))}</button>
                    <button type="button" class="ie-opt-btn" id="ieCvBatchCancel" disabled style="display:none">${esc(t("imageedit.btn.ieRembgCancel"))}</button>
                </div>
                <span class="field-label is-inline" id="ieCvBatchStatus" style="white-space:normal;font-weight:400;">${esc(t("imageedit.label.ieCvBatchStatus"))}</span>
            </div>` : ""}`;
      const maxPresetEl = document.getElementById("ieCvMaxPreset");
      const maxCustomEl = document.getElementById("ieCvMaxCustom");
      maxPresetEl.value = st.maxPreset;
      maxCustomEl.style.display = st.maxPreset === "custom" ? "inline-block" : "none";
      const onChange = () => {
        ieCvPersistFromPanel();
        ieCvInvalidatePreview();
        ieCvSyncResampleRow();
        ieCvSyncQualityRow(IC);
      };
      document.querySelectorAll('input[name="ieCvFmt"]').forEach((r) => {
        r.addEventListener("change", onChange);
      });
      document.getElementById("ieCvQuality").addEventListener("input", () => {
        document.getElementById("ieCvQualityVal").textContent = document.getElementById("ieCvQuality").value + "%";
        onChange();
      });
      maxPresetEl.addEventListener("change", () => {
        maxCustomEl.style.display = maxPresetEl.value === "custom" ? "inline-block" : "none";
        onChange();
      });
      maxCustomEl.addEventListener("change", onChange);
      document.getElementById("ieCvBg").addEventListener("change", onChange);
      document.getElementById("ieCvFillAlpha").addEventListener("change", onChange);
      document.getElementById("ieCvSmooth").addEventListener("change", onChange);
      ieCvSyncResampleRow();
      ieCvSyncQualityRow(IC);
      document.getElementById("ieCvPreview").onclick = () => {
        if (!requireImageForConvertCanvas()) return;
        const key = ieCvSettingsKeyFromPanel();
        const opts = ieCvOptsFromPanel(IC);
        const btn = document.getElementById("ieCvPreview");
        btn.disabled = true;
        withCanvasAsImage((img, srcUrl, pngBlob) => {
          IC.convertImage(img, opts).then((blob) => {
            convertPreviewBlob = blob;
            convertPreviewKey = key;
            const outUrl = URL.createObjectURL(blob);
            const sm = ieImageSourceMeta;
            const fileBytes = sm.sourceBytes != null && Number.isFinite(sm.sourceBytes) && sm.sourceBytes >= 0 ? sm.sourceBytes : null;
            const metaBase = {
              original: {
                w: canvas.width,
                h: canvas.height,
                bytes: fileBytes,
                bytesKind: sm.bytesKind,
                naturalW: sm.sourceNaturalW != null ? sm.sourceNaturalW : 0,
                naturalH: sm.sourceNaturalH != null ? sm.sourceNaturalH : 0
              }
            };
            return ieCvProbeImageBlobSize(blob).then((wh) => {
              ieCvOpenLightbox(outUrl, srcUrl, {
                ...metaBase,
                preview: {
                  w: wh.w,
                  h: wh.h,
                  bytes: blob.size
                }
              });
              Toolbox.showToast(t("imageedit.t221"));
              Mdd.linePreset("success", { mood: "happy", msg: t("imageedit.t222") });
            });
          }).catch(() => {
            URL.revokeObjectURL(srcUrl);
            Toolbox.showToast(t("imageedit.t223"), "error");
          }).finally(() => {
            btn.disabled = false;
          });
        });
      };
      document.getElementById("ieCvDownload").onclick = () => {
        if (!requireImageForConvertCanvas()) return;
        const key = ieCvSettingsKeyFromPanel();
        const opts = ieCvOptsFromPanel(IC);
        const mime = opts.outputMime;
        const ext = IC.extFromMime(mime);
        const doDl = (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = ieDownloadFilenameFromDisplayName(ieImageSourceMeta.displayName, ext);
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 2e3);
          Toolbox.showToast(t("imageedit.t224"));
          Mdd.linePreset("success", { mood: "happy", msg: t("imageedit.t225") });
        };
        if (convertPreviewBlob && convertPreviewKey === key) {
          doDl(convertPreviewBlob);
          return;
        }
        withCanvasAsImage((img, srcUrl, _pngBlob) => {
          IC.convertImage(img, opts).then((blob) => {
            URL.revokeObjectURL(srcUrl);
            doDl(blob);
          }).catch(() => {
            URL.revokeObjectURL(srcUrl);
            Toolbox.showToast(t("imageedit.t223"), "error");
          });
        });
      };
      if (Batch) {
        const batchInput = document.getElementById("ieCvBatchInput");
        const batchPick = document.getElementById("ieCvBatchPick");
        const batchRun = document.getElementById("ieCvBatchRun");
        const batchCancel = document.getElementById("ieCvBatchCancel");
        const batchStatus = document.getElementById("ieCvBatchStatus");
        const batchIdle = () => {
          ieCvBatchAbort = null;
          syncIeCvBatchUiFromState();
          batchPick.disabled = false;
          batchCancel.disabled = true;
          batchCancel.style.display = "none";
          const p = document.getElementById("ieCvPreview");
          const d = document.getElementById("ieCvDownload");
          if (p) p.disabled = false;
          if (d) d.disabled = false;
        };
        batchPick.onclick = (e) => {
          e.stopPropagation();
          batchInput.click();
        };
        batchInput.onchange = () => {
          ieCvBatchState.files = batchInput.files ? Array.from(batchInput.files) : [];
          syncIeCvBatchUiFromState();
          batchInput.value = "";
        };
        batchCancel.onclick = (e) => {
          e.stopPropagation();
          if (ieCvBatchAbort) ieCvBatchAbort.abort();
        };
        syncIeCvBatchUiFromState();
        batchRun.onclick = (e) => {
          e.stopPropagation();
          if (!ieCvBatchState.files.length) return;
          ieCvPersistFromPanel();
          const opts = ieCvOptsFromPanel(IC);
          const mime = opts.outputMime;
          const recipe = Batch.recipeConvert(opts);
          ieCvBatchAbort = new AbortController();
          batchRun.disabled = true;
          batchPick.disabled = true;
          batchCancel.disabled = false;
          batchCancel.style.display = "inline-block";
          const prevBtn = document.getElementById("ieCvPreview");
          const dlBtn = document.getElementById("ieCvDownload");
          if (prevBtn) prevBtn.disabled = true;
          if (dlBtn) dlBtn.disabled = true;
          batchStatus.textContent = t("imageedit.t226") + ieCvBatchState.files.length;
          Batch.processFilesSequential(IC, ieCvBatchState.files, recipe, {
            signal: ieCvBatchAbort.signal,
            onItemStart(idx, file, total) {
              batchStatus.textContent = t("imageedit.t227") + (idx + 1) + " / " + total + ", " + (file.name || "");
            }
          }).then((out) => {
            const results = out.results;
            const okc = results.filter((r) => r.ok).length;
            const failed = results.length - okc;
            if (out.aborted) {
              Toolbox.showToast(t("imageedit.t228"));
              batchStatus.textContent = t("imageedit.t229") + results.length + t("imageedit.t230") + okc + t("imageedit.t231") + failed;
              return;
            }
            batchStatus.textContent = t("imageedit.t232") + okc + t("imageedit.t231") + failed + (okc ? t("imageedit.t233") : "");
            if (!okc) {
              Toolbox.showToast(t("imageedit.t234"), "error");
              return;
            }
            return Batch.downloadResultsSequential(results, IC, mime).then(() => {
              Toolbox.showToast(t("imageedit.t235"));
              Mdd.linePreset("success", { mood: "happy", msg: t("imageedit.t236") });
            });
          }).catch(() => {
            Toolbox.showToast(t("imageedit.t237"), "error");
          }).finally(() => {
            batchIdle();
            syncIeCvBatchUiFromState();
          });
        };
      }
      Mdd.linePreset("tool_run", { mood: "idle", msg: t("imageedit.t238") });
    }
    function selectTool(toolId) {
      if (hasPendingPreview && toolId !== activeTool) {
        if (!confirm(t("imageedit.t239"))) return;
        if (activeTool === "adjust" && adjustSnapshot && ctx) {
          ctx.putImageData(adjustSnapshot, 0, 0);
        }
      }
      if (ieCvBatchAbort) {
        try {
          ieCvBatchAbort.abort();
        } catch (_) {
        }
        ieCvBatchAbort = null;
      }
      if (activeTool === "convert" && toolId !== "convert") {
        ieCvBatchState.files = [];
      }
      ieCvCloseLightbox();
      activeTool = toolId;
      if (toolId !== "adjust") {
        if (adjustPreviewRaf) {
          cancelAnimationFrame(adjustPreviewRaf);
          adjustPreviewRaf = 0;
        }
        adjustSnapshot = null;
      }
      canvas.style.filter = "";
      canvas.style.transform = "";
      hasPendingPreview = false;
      freeRotateDeg = 0;
      destroyCrop();
      destroyBrush();
      destroyCaptionOverlay();
      destroyStickerOverlay();
      destroyMaskPreview();
      document.querySelectorAll(".ie-tool-btn").forEach((b) => b.classList.toggle("active", b.dataset.tool === toolId));
      const optPanel = document.getElementById("ieOptions");
      if (!optPanel) return;
      switch (toolId) {
        case "crop":
          buildCropOptions(optPanel);
          if (hasImage()) initCrop();
          break;
        case "resize":
          buildResizeOptions(optPanel);
          break;
        case "rotate":
          buildRotateOptions(optPanel);
          break;
        case "adjust":
          buildAdjustOptions(optPanel);
          break;
        case "filter":
          buildFilterOptions(optPanel);
          break;
        case "rembg":
          buildRembgOptions(optPanel);
          break;
        case "mask":
          buildMaskOptions(optPanel);
          break;
        case "caption":
          buildCaptionOptions(optPanel);
          break;
        case "sticker":
          buildStickerOptions(optPanel);
          break;
        case "convert":
          buildConvertOptions(optPanel);
          break;
        default:
          optPanel.innerHTML = "";
      }
      updateIePlaceholderForTool();
    }
    function showUrlDialog() {
      const d = document.getElementById("ieUrlDialog");
      if (d) {
        d.classList.add("open");
        document.getElementById("ieUrlInput").value = "";
        document.getElementById("ieUrlInput").focus();
      }
    }
    function showLibDialog() {
      const d = document.getElementById("ieLibDialog");
      if (!d) return;
      d.classList.add("open");
      const grid = document.getElementById("ieLibGrid");
      grid.innerHTML = t("imageedit.t240");
      globalThis.ImageDB.getAll().then((items) => {
        if (items.length === 0) {
          grid.innerHTML = t("imageedit.t241");
          return;
        }
        grid.innerHTML = "";
        items.forEach((item) => {
          const card = document.createElement("div");
          card.className = "ie-lib-thumb-card";
          card.innerHTML = '<img src="' + Toolbox.escapeHtml(item.url) + '" alt="" loading="lazy">';
          card.onclick = () => {
            const p = item.prompt != null ? String(item.prompt) : "";
            const g = ++ieImageLoadGen;
            ieImageSourceMeta = {
              displayName: p ? p.length > 48 ? p.slice(0, 47) + "..." : p : t("imageedit.t242"),
              sourceBytes: null,
              bytesKind: null,
              sourceNaturalW: null,
              sourceNaturalH: null,
              exifLines: null
            };
            loadImageFromSrc(item.url, g);
            fetch(item.url, { mode: "cors", credentials: "omit" }).then((r) => {
              if (g !== ieImageLoadGen || !r.ok) return null;
              return r.arrayBuffer();
            }).then((ab) => {
              if (g !== ieImageLoadGen) return;
              if (!ab) {
                ieImageSourceMeta.exifLines = [];
              } else {
                ieImageSourceMeta.exifLines = ieExtractExifLinesFromArrayBuffer(ab) || [];
              }
              updateExifOverlay();
            }).catch(() => {
              if (g !== ieImageLoadGen) return;
              ieImageSourceMeta.exifLines = [];
              updateExifOverlay();
            });
            d.classList.remove("open");
          };
          grid.appendChild(card);
        });
      }).catch(() => {
        grid.innerHTML = t("imageedit.t243");
      });
    }
    function buildEditor(container) {
      Mdd.linePreset("tool_run", { mood: "happy", msg: t("imageedit.t244") });
      container.innerHTML = `
            <div class="ie-layout">
                <div class="ie-toolbar">
                    <div class="ie-toolbar-group">
                        <button class="ie-tb-btn" id="ieUndoBtn" disabled title="${esc(t("imageedit.title.ieUndoBtn"))}">${esc(t("imageedit.btn.ieUndoBtn"))}</button>
                        <button class="ie-tb-btn" id="ieRedoBtn" disabled title="${esc(t("imageedit.title.ieRedoBtn"))}">${esc(t("imageedit.btn.ieRedoBtn"))}</button>
                        <button class="ie-tb-btn" id="ieResetBtn" title="${esc(t("imageedit.title.ieResetBtn"))}">${esc(t("imageedit.btn.ieResetBtn"))}</button>
                    </div>
                    <span class="ie-size-label" id="ieSizeLabel"></span>
                    <span class="ie-exif-locate-hint" id="ieExifLocateHint" hidden title="${esc(t("imageedit.title.ieExifLocateHint"))}">${esc(t("imageedit.label.ieExifLocateHint"))}</span>
                    <span class="ie-spacer"></span>
                    <div class="ie-toolbar-group">
                        <div class="ie-dropdown">
                            <button class="ie-tb-btn" id="ieImportBtn">${esc(t("imageedit.btn.ieImportBtn"))}</button>
                            <div class="ie-dropdown-menu" id="ieImportMenu">
                                <button class="ie-dropdown-item" id="ieImportFile">${esc(t("imageedit.btn.ieImportFile"))}</button>
                                <button class="ie-dropdown-item" id="ieImportUrl">${esc(t("imageedit.btn.ieImportUrl"))}</button>
                                <button class="ie-dropdown-item" id="ieImportLib">${esc(t("imageedit.btn.ieImportLib"))}</button>
                            </div>
                        </div>
                        <div class="ie-dropdown">
                            <button class="ie-tb-btn accent" id="ieExportBtn">${esc(t("imageedit.btn.ieExportBtn"))}</button>
                            <div class="ie-dropdown-menu" id="ieExportMenu">
                                <button class="ie-dropdown-item" id="ieExDlPng">${esc(t("imageedit.btn.ieExDlPng"))}</button>
                                <button class="ie-dropdown-item" id="ieExDlJpg">${esc(t("imageedit.btn.ieExDlJpg"))}</button>
                                <div style="padding:4px 16px 8px 46px;display:flex;align-items:center;gap:10px;">
                                    <span style="font-size:var(--font-size-2xs);color:var(--text-tertiary);">${esc(t("imageedit.t45"))}</span>
                                    <input type="range" id="ieJpegQuality" min="10" max="100" value="92" style="width:80px;accent-color:var(--accent);">
                                    <span id="ieJpegQualityVal" style="font-size:var(--font-size-2xs);color:var(--text-tertiary);font-variant-numeric:tabular-nums;min-width:28px;">92%</span>
                                </div>
                                <button class="ie-dropdown-item" id="ieExClip">${esc(t("imageedit.btn.ieExClip"))}</button>
                                <button class="ie-dropdown-item" id="ieExLib">${esc(t("imageedit.btn.ieExLib"))}</button>
                            </div>
                        </div>
                    </div>
                    <input type="file" id="ieFileInput" accept="image/*" style="display:none">
                </div>

                <div class="ie-body">
                    <div class="ie-tools" role="toolbar" aria-label="${esc(t("imageedit.t01"))}" aria-orientation="vertical">
                        <button type="button" class="ie-tool-btn active" data-tool="crop" title="${esc(t("imageedit.t02"))}">
                            <span class="ie-tool-icon" aria-hidden="true"></span>
                            <span class="ie-tool-label">${esc(t("imageedit.t02"))}</span>
                        </button>
                        <button type="button" class="ie-tool-btn" data-tool="resize" title="${esc(t("imageedit.t03"))}">
                            <span class="ie-tool-icon" aria-hidden="true"></span>
                            <span class="ie-tool-label">${esc(t("imageedit.t03"))}</span>
                        </button>
                        <button type="button" class="ie-tool-btn" data-tool="rotate" title="${esc(t("imageedit.t04"))}">
                            <span class="ie-tool-icon" aria-hidden="true"></span>
                            <span class="ie-tool-label">${esc(t("imageedit.t46"))}</span>
                        </button>
                        <button type="button" class="ie-tool-btn" data-tool="adjust" title="${esc(t("imageedit.t05"))}">
                            <span class="ie-tool-icon" aria-hidden="true"></span>
                            <span class="ie-tool-label">${esc(t("imageedit.t47"))}</span>
                        </button>
                        <button type="button" class="ie-tool-btn" data-tool="filter" title="${esc(t("imageedit.t06"))}">
                            <span class="ie-tool-icon" aria-hidden="true"></span>
                            <span class="ie-tool-label">${esc(t("imageedit.t06"))}</span>
                        </button>
                        <button type="button" class="ie-tool-btn" data-tool="rembg" title="${esc(t("imageedit.t07"))}">
                            <span class="ie-tool-icon" aria-hidden="true"></span>
                            <span class="ie-tool-label">${esc(t("imageedit.t48"))}</span>
                        </button>
                        <button type="button" class="ie-tool-btn" data-tool="mask" title="${esc(t("imageedit.t08"))}">
                            <span class="ie-tool-icon" aria-hidden="true"></span>
                            <span class="ie-tool-label">${esc(t("imageedit.t49"))}</span>
                        </button>
                        <button type="button" class="ie-tool-btn" data-tool="caption" title="${esc(t("imageedit.t09"))}">
                            <span class="ie-tool-icon" aria-hidden="true"></span>
                            <span class="ie-tool-label">${esc(t("imageedit.t09"))}</span>
                        </button>
                        <button type="button" class="ie-tool-btn" data-tool="sticker" title="${esc(t("imageedit.t10"))}">
                            <span class="ie-tool-icon" aria-hidden="true"></span>
                            <span class="ie-tool-label">${esc(t("imageedit.t10"))}</span>
                        </button>
                        <button type="button" class="ie-tool-btn" data-tool="convert" title="${esc(t("imageedit.t11"))}">
                            <span class="ie-tool-icon" aria-hidden="true"></span>
                            <span class="ie-tool-label">${esc(t("imageedit.t50"))}</span>
                        </button>
                    </div>
                    <div class="ie-canvas-area">
                        <div class="ie-canvas-wrap" id="ieCanvasWrap">
                            <div class="ie-placeholder" id="iePlaceholder">
                                <div class="ie-placeholder-icon"></div>
                                <div class="ie-placeholder-text">${esc(t("imageedit.t51"))}</div>
                                <div class="ie-placeholder-sub">${esc(t("imageedit.t52"))}<br><span style="opacity:0.75">${esc(t("imageedit.t53"))}</span></div>
                            </div>
                            <pre class="ie-exif-overlay" id="ieExifOverlay" role="note" aria-label="EXIF"></pre>
                            <div class="ie-pan-zoom" id="iePanZoom">
                                <div class="ie-pan-inner" id="iePanInner">
                                    <canvas id="ieCanvas"></canvas>
                                    <canvas class="ie-brush-overlay" id="ieBrushOverlay" style="display:none;"></canvas>
                                    <canvas class="ie-caption-overlay" id="ieCaptionOverlay" style="display:none;"></canvas>
                                    <canvas class="ie-sticker-overlay" id="ieStickerOverlay" style="display:none;"></canvas>
                                    <div class="ie-crop-overlay" id="ieCropOverlay">
                                        <div class="ie-crop-region" id="ieCropRegion">
                                            <div class="ie-crop-handle nw" data-dir="nw"></div>
                                            <div class="ie-crop-handle ne" data-dir="ne"></div>
                                            <div class="ie-crop-handle sw" data-dir="sw"></div>
                                            <div class="ie-crop-handle se" data-dir="se"></div>
                                        </div>
                                    </div>
                                    <div class="ie-mask-preview-overlay" id="ieMaskPreviewOverlay">
                                        <div class="ie-mask-preview-box" id="ieMaskPreviewBox">
                                            <div class="ie-mask-preview-imgwrap" id="ieMaskPreviewImgwrap">
                                                <div class="ie-mask-preview-inner" id="ieMaskPreviewInner">
                                                    <div class="ie-mask-preview-layer" id="ieMaskLayerBefore">
                                                        <canvas id="ieMaskBefore"></canvas>
                                                    </div>
                                                    <div class="ie-mask-preview-layer" id="ieMaskLayerAfter">
                                                        <canvas id="ieMaskAfter"></canvas>
                                                    </div>
                                                    <div class="ie-mask-preview-divider" id="ieMaskPreviewDivider"></div>
                                                </div>
                                            </div>
                                            <div class="ie-mask-preview-sliderrow" id="ieMaskPreviewSliderrow">
                                                <span>${esc(t("imageedit.t54"))}</span>
                                                <input type="range" id="ieMaskPreviewRange" min="0" max="100" value="50">
                                                <span>${esc(t("imageedit.t55"))}</span>
                                                <button class="ie-mask-preview-close" id="ieMaskPreviewClose">${esc(t("imageedit.btn.ieMaskPreviewClose"))}</button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div class="ie-options" id="ieOptions" role="region" aria-label="${esc(t("imageedit.aria.ieOptions"))}"></div>
                    </div>
                </div>
            </div>

            <div class="ie-url-dialog" id="ieUrlDialog">
                <div class="ie-url-dialog-box">
                    <div class="ie-url-dialog-title">${esc(t("imageedit.t56"))}</div>
                    <input type="text" class="ie-url-dialog-input" id="ieUrlInput" placeholder="https://example.com/image.png">
                    <div class="ie-url-dialog-actions">
                        <button class="ie-tb-btn" id="ieUrlCancel">${esc(t("imageedit.btn.ieRembgCancel"))}</button>
                        <button class="ie-tb-btn accent" id="ieUrlConfirm">${esc(t("imageedit.btn.ieUrlConfirm"))}</button>
                    </div>
                </div>
            </div>

            <div class="ie-lib-dialog" id="ieLibDialog">
                <div class="ie-lib-dialog-box">
                    <div class="ie-lib-dialog-title">${esc(t("imageedit.t57"))}</div>
                    <div class="ie-lib-grid" id="ieLibGrid"></div>
                    <div style="text-align:right; margin-top:12px;">
                        <button class="ie-tb-btn" id="ieLibClose">${esc(t("imageedit.btn.ieMaskPreviewClose"))}</button>
                    </div>
                </div>
            </div>

            <div class="ie-warn-dialog" id="ieWarnDialog">
                <div class="ie-warn-dialog-box">
                    <div class="ie-warn-dialog-title">${esc(t("imageedit.t58"))}</div>
                    <div class="ie-warn-dialog-text" id="ieWarnText"></div>
                    <div class="ie-warn-dialog-actions">
                        <button class="ie-tb-btn" id="ieWarnCancel">${esc(t("imageedit.btn.ieRembgCancel"))}</button>
                        <button class="ie-tb-btn" id="ieWarnOriginal">${esc(t("imageedit.btn.ieWarnOriginal"))}</button>
                        <button class="ie-tb-btn accent" id="ieWarnDownscale">${esc(t("imageedit.btn.ieWarnDownscale"))}</button>
                    </div>
                </div>
            </div>`;
      requestAnimationFrame(() => {
        canvas = document.getElementById("ieCanvas");
        ctx = canvas.getContext("2d");
        canvas.width = 0;
        canvas.height = 0;
        document.getElementById("ieUndoBtn").onclick = undo;
        document.getElementById("ieRedoBtn").onclick = redo;
        document.getElementById("ieResetBtn").onclick = () => {
          if (!hasImage()) return;
          const first = history[0];
          if (!first) return;
          history = [];
          historyIdx = -1;
          canvas.width = first.w;
          canvas.height = first.h;
          ctx.putImageData(first.data, 0, 0);
          pushHistory();
          updateSizeLabel();
          canvas.style.filter = "";
          resetImageView();
          Toolbox.showToast(t("imageedit.title.ieResetBtn"));
          selectTool(activeTool);
        };
        const setupDropdown = (btnId, menuId) => {
          const btn = document.getElementById(btnId);
          const menu = document.getElementById(menuId);
          btn.onclick = (e) => {
            e.stopPropagation();
            const wasOpen = menu.classList.contains("open");
            closeAllDropdowns();
            if (!wasOpen) menu.classList.add("open");
          };
        };
        setupDropdown("ieImportBtn", "ieImportMenu");
        setupDropdown("ieExportBtn", "ieExportMenu");
        document.addEventListener("click", closeAllDropdowns);
        const jpegSlider = document.getElementById("ieJpegQuality");
        const jpegVal = document.getElementById("ieJpegQualityVal");
        jpegSlider.oninput = () => {
          jpegQuality = parseInt(jpegSlider.value) / 100;
          jpegVal.textContent = jpegSlider.value + "%";
        };
        jpegSlider.onclick = (e) => e.stopPropagation();
        const fileInput = document.getElementById("ieFileInput");
        document.getElementById("ieImportFile").onclick = () => fileInput.click();
        fileInput.onchange = () => {
          if (fileInput.files[0]) loadImageFromFile(fileInput.files[0]);
          fileInput.value = "";
        };
        document.getElementById("ieImportUrl").onclick = showUrlDialog;
        document.getElementById("ieImportLib").onclick = showLibDialog;
        document.getElementById("ieExDlPng").onclick = () => exportDownload("png");
        document.getElementById("ieExDlJpg").onclick = () => exportDownload("jpeg");
        document.getElementById("ieExClip").onclick = exportClipboard;
        document.getElementById("ieExLib").onclick = exportToLibrary;
        document.querySelectorAll(".ie-tool-btn").forEach((btn) => {
          btn.onclick = () => selectTool(btn.dataset.tool);
        });
        document.getElementById("iePlaceholder").onclick = (e) => {
          e.stopPropagation();
          fileInput.click();
        };
        document.getElementById("ieUrlCancel").onclick = () => document.getElementById("ieUrlDialog").classList.remove("open");
        document.getElementById("ieUrlConfirm").onclick = () => {
          const url = document.getElementById("ieUrlInput").value.trim();
          if (!url) {
            Toolbox.showToast(t("imageedit.t245"), "error");
            return;
          }
          let disp = "URL";
          try {
            const u = new URL(url);
            const seg = u.pathname.split("/").filter(Boolean).pop();
            if (seg) disp = decodeURIComponent(seg);
          } catch (_) {
            disp = url.length > 48 ? url.slice(0, 47) + "..." : url;
          }
          const g = ++ieImageLoadGen;
          ieImageSourceMeta = {
            displayName: disp,
            sourceBytes: null,
            bytesKind: null,
            sourceNaturalW: null,
            sourceNaturalH: null,
            exifLines: null
          };
          loadImageFromSrc(url, g);
          fetch(url, { mode: "cors", credentials: "omit" }).then((r) => {
            if (g !== ieImageLoadGen || !r.ok) return null;
            return r.arrayBuffer();
          }).then((ab) => {
            if (g !== ieImageLoadGen) return;
            if (!ab) {
              ieImageSourceMeta.exifLines = [];
            } else {
              ieImageSourceMeta.exifLines = ieExtractExifLinesFromArrayBuffer(ab) || [];
            }
            updateExifOverlay();
          }).catch(() => {
            if (g !== ieImageLoadGen) return;
            ieImageSourceMeta.exifLines = [];
            updateExifOverlay();
          });
          document.getElementById("ieUrlDialog").classList.remove("open");
        };
        document.getElementById("ieUrlInput").onkeydown = (e) => {
          if (e.key === "Enter") document.getElementById("ieUrlConfirm").click();
        };
        document.getElementById("ieUrlDialog").onclick = (e) => {
          if (e.target.id === "ieUrlDialog") document.getElementById("ieUrlDialog").classList.remove("open");
        };
        document.getElementById("ieLibClose").onclick = () => document.getElementById("ieLibDialog").classList.remove("open");
        document.getElementById("ieLibDialog").onclick = (e) => {
          if (e.target.id === "ieLibDialog") document.getElementById("ieLibDialog").classList.remove("open");
        };
        const wrap = document.getElementById("ieCanvasWrap");
        wrap.ondragover = (e) => {
          e.preventDefault();
          wrap.classList.add("dragover");
        };
        wrap.ondragleave = () => wrap.classList.remove("dragover");
        wrap.ondrop = (e) => {
          e.preventDefault();
          wrap.classList.remove("dragover");
          const dt = e.dataTransfer && e.dataTransfer.files;
          if (!dt || !dt.length) return;
          const list = Array.from(dt).filter((f) => f.type.startsWith("image/"));
          if (activeTool === "convert" && window.KarmoLabImageBatch && list.length >= 2) {
            ieCvBatchState.files = list;
            syncIeCvBatchUiFromState();
            Toolbox.showToast(list.length + t("imageedit.t246"));
            return;
          }
          const file = list[0] || dt[0];
          if (file) loadImageFromFile(file);
        };
        applyImageViewTransform();
        function onViewPanPointerDown(e) {
          const page = document.getElementById("page-imageedit");
          if (!page || !page.classList.contains("active")) return;
          if (e.button === 1) e.preventDefault();
          if (e.button !== 1 && !(e.button === 0 && viewSpaceDown)) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          viewDragging = true;
          viewDragPointerId = e.pointerId;
          viewDragStartClientX = e.clientX;
          viewDragStartClientY = e.clientY;
          viewStartPanX = viewPanX;
          viewStartPanY = viewPanY;
          wrap.classList.add("ie-view-grabbing");
          wrap.classList.remove("ie-view-grab");
          try {
            wrap.setPointerCapture(e.pointerId);
          } catch (_) {
          }
        }
        function onViewPanPointerMove(e) {
          if (!viewDragging || e.pointerId !== viewDragPointerId) return;
          viewPanX = viewStartPanX + (e.clientX - viewDragStartClientX);
          viewPanY = viewStartPanY + (e.clientY - viewDragStartClientY);
          applyImageViewTransform();
        }
        function onViewPanPointerUp(e) {
          if (!viewDragging || e.pointerId !== viewDragPointerId) return;
          viewDragging = false;
          try {
            wrap.releasePointerCapture(e.pointerId);
          } catch (_) {
          }
          wrap.classList.remove("ie-view-grabbing");
          if (viewSpaceDown) wrap.classList.add("ie-view-grab");
        }
        wrap.addEventListener("pointerdown", onViewPanPointerDown, true);
        wrap.addEventListener("pointermove", onViewPanPointerMove);
        wrap.addEventListener("pointerup", onViewPanPointerUp);
        wrap.addEventListener("pointercancel", onViewPanPointerUp);
        wrap.addEventListener(
          "wheel",
          (e) => {
            const page = document.getElementById("page-imageedit");
            if (!page || !page.classList.contains("active")) return;
            if (!wrap.contains(e.target)) return;
            e.preventDefault();
            const rect = wrap.getBoundingClientRect();
            const cx = rect.width * 0.5;
            const cy = rect.height * 0.5;
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            let delta = e.deltaY;
            if (e.deltaMode === 1) delta *= 16;
            const factor = delta < 0 ? 1.08 : 1 / 1.08;
            let newZoom = viewZoom * factor;
            newZoom = Math.min(VIEW_ZOOM_MAX, Math.max(VIEW_ZOOM_MIN, newZoom));
            if (Math.abs(newZoom - viewZoom) < 1e-6) return;
            const wx = (mx - cx - viewPanX) / viewZoom;
            const wy = (my - cy - viewPanY) / viewZoom;
            viewPanX = mx - cx - wx * newZoom;
            viewPanY = my - cy - wy * newZoom;
            viewZoom = newZoom;
            applyImageViewTransform();
          },
          { passive: false }
        );
        window.addEventListener("blur", () => {
          viewSpaceDown = false;
          const w = document.getElementById("ieCanvasWrap");
          if (w) w.classList.remove("ie-view-grab", "ie-view-grabbing");
        });
        document.addEventListener("paste", (e) => {
          const page = document.getElementById("page-imageedit");
          if (!page || !page.classList.contains("active")) return;
          const items = e.clipboardData?.items;
          if (!items) return;
          for (let i = 0; i < items.length; i++) {
            if (items[i].type.startsWith("image/")) {
              loadImageFromFile(items[i].getAsFile());
              e.preventDefault();
              return;
            }
          }
        });
        document.addEventListener("keydown", (e) => {
          const page = document.getElementById("page-imageedit");
          if (!page || !page.classList.contains("active")) return;
          const inField = !!e.target.closest(
            'a[href], button, input, textarea, select, [contenteditable="true"]'
          );
          if (e.code === "Space" && !e.repeat && !inField) {
            viewSpaceDown = true;
            wrap.classList.add("ie-view-grab");
            e.preventDefault();
          }
          if (inField) return;
          if (e.ctrlKey && e.key === "z") {
            e.preventDefault();
            undo();
          }
          if (e.ctrlKey && e.key === "y") {
            e.preventDefault();
            redo();
          }
        });
        document.addEventListener("keyup", (e) => {
          if (e.code !== "Space") return;
          viewSpaceDown = false;
          const page = document.getElementById("page-imageedit");
          if (!page || !page.classList.contains("active")) return;
          wrap.classList.remove("ie-view-grab", "ie-view-grabbing");
        });
        const overlay = document.getElementById("ieCropOverlay");
        overlay.onpointerdown = onCropPointerDown;
        overlay.onpointermove = onCropPointerMove;
        overlay.onpointerup = onCropPointerUp;
        wrap.addEventListener("click", onCanvasClickForChroma);
        window.addEventListener("resize", () => {
          if (activeTool === "crop" && hasImage()) {
            destroyCrop();
            setTimeout(() => initCrop(), 100);
          }
          if (activeTool === "rembg" && rembgMode === "brush" && hasImage()) {
            destroyBrush();
            setTimeout(() => initBrushOverlay(), 100);
          }
          if (activeTool === "caption" && hasImage()) {
            destroyCaptionOverlay();
            setTimeout(() => initCaptionOverlay(), 100);
          }
          if (activeTool === "sticker" && hasImage()) {
            destroyStickerOverlay();
            setTimeout(() => initStickerOverlay(), 100);
          }
        });
        selectTool("crop");
      });
    }
    Toolbox.register({
      ...Toolbox.getLazyWidgetPublicMeta("imageedit"),
      tabs: [
        {
          id: "imageedit-main",
          label: t("imageedit.tab.editor", void 0, "\uD3B8\uC9D1"),
          /* 그리기 전에 말 묶음을 받는다. 화면 글자가 전부 이 안에서 만들어진다. */
          build: function(container) {
            void loadNamespace("imageedit").then(function() {
              buildEditor(container);
            });
          }
        }
      ]
    });
  })();
})();
