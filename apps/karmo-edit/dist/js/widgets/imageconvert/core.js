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

  // src/widgets/imageconvert/core.ts
  (function(global) {
    const MIME_PNG = "image/png";
    const MIME_JPEG = "image/jpeg";
    const MIME_WEBP = "image/webp";
    const RASTER_TYPES = /^image\/(png|jpe?g|pjpeg|webp|gif|bmp|x-ms-bmp)$/i;
    function extFromMime(mime) {
      if (mime === MIME_JPEG) return "jpg";
      if (mime === MIME_WEBP) return "webp";
      return "png";
    }
    function isRasterImageFile(file) {
      if (!file) return false;
      if (file.type && RASTER_TYPES.test(file.type)) return true;
      const n = (file.name || "").toLowerCase();
      return /\.(png|jpe?g|webp|gif|bmp)$/i.test(n);
    }
    function isSvgFile(file) {
      if (!file) return false;
      if (/^image\/svg\+xml$/i.test(file.type)) return true;
      return /\.svgz?$/i.test(file.name || "");
    }
    let webpOutputSupported = null;
    function supportsWebpOutput() {
      if (webpOutputSupported !== null) return webpOutputSupported;
      const c = document.createElement("canvas");
      c.width = 1;
      c.height = 1;
      try {
        const s = c.toDataURL(MIME_WEBP, 0.5);
        webpOutputSupported = s.indexOf("data:image/webp") === 0;
      } catch {
        webpOutputSupported = false;
      }
      return webpOutputSupported;
    }
    function computeDimensions(nw, nh, maxLong) {
      if (!nw || !nh) return { w: nw, h: nh };
      const ml = maxLong > 0 ? maxLong : 0;
      if (!ml) return { w: nw, h: nh };
      const longSide = Math.max(nw, nh);
      if (longSide <= ml) return { w: nw, h: nh };
      const scale = ml / longSide;
      return {
        w: Math.max(1, Math.round(nw * scale)),
        h: Math.max(1, Math.round(nh * scale))
      };
    }
    function imageToCanvas(img, opts) {
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      if (!nw || !nh) return null;
      const dim = computeDimensions(nw, nh, opts.maxLongSide || 0);
      const w = dim.w;
      const h = dim.h;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      const smooth = opts.smoothing || "high";
      if (smooth === "low") {
        ctx.imageSmoothingEnabled = false;
      } else {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = smooth === "medium" ? "medium" : "high";
      }
      const mime = opts.outputMime || MIME_PNG;
      const jpeg = mime === MIME_JPEG;
      const fillAlpha = !!opts.fillAlpha;
      const bg = opts.background || "#ffffff";
      if (jpeg) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
      } else if (fillAlpha && bg && bg !== "transparent") {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, nw, nh, 0, 0, w, h);
      return canvas;
    }
    function canvasToBlob(canvas, mime, quality) {
      return new Promise(function(resolve, reject) {
        let q;
        if (mime === MIME_PNG) q = void 0;
        else q = Math.min(1, Math.max(0.05, quality == null ? 0.92 : quality));
        canvas.toBlob(
          function(b) {
            if (b) resolve(b);
            else reject(new Error("toBlob failed"));
          },
          mime,
          q
        );
      });
    }
    function convertImage(img, opts) {
      const canvas = imageToCanvas(img, opts);
      if (!canvas) return Promise.reject(new Error("canvas"));
      return canvasToBlob(canvas, opts.outputMime, opts.quality);
    }
    function loadImageFromFile(file) {
      return new Promise(function(resolve, reject) {
        if (isSvgFile(file)) {
          reject(new Error(t("imageconvert.err.83")));
          return;
        }
        if (!isRasterImageFile(file)) {
          reject(new Error(t("imageconvert.err.84")));
          return;
        }
        const url = URL.createObjectURL(file);
        const im = new Image();
        im.onload = function() {
          resolve({ img: im, objectUrl: url, file });
        };
        im.onerror = function() {
          try {
            URL.revokeObjectURL(url);
          } catch {
          }
          reject(new Error(t("imageconvert.err.85")));
        };
        im.src = url;
      });
    }
    function baseNameFromFile(file) {
      const n = file && file.name || "image";
      return n.replace(/\.[^.]+$/, "") || "image";
    }
    function revokeObjectUrl(u) {
      try {
        if (u) URL.revokeObjectURL(u);
      } catch {
      }
    }
    const api = {
      MIME_PNG,
      MIME_JPEG,
      MIME_WEBP,
      extFromMime,
      isRasterImageFile,
      isSvgFile,
      supportsWebpOutput,
      computeDimensions,
      imageToCanvas,
      canvasToBlob,
      convertImage,
      loadImageFromFile,
      baseNameFromFile,
      revokeObjectUrl
    };
    global.KarmoLabImageConvert = api;
  })(typeof window !== "undefined" ? window : globalThis);
})();
