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

  // src/tool-meta.ts
  void loadNamespace("widgets");
  void loadNamespace("widgets-desc");
  window.KARMOLAB_LAZY_META = [
    {
      id: "image",
      get title() {
        return t("widgets.image.title", void 0, "\uC774\uBBF8\uC9C0");
      },
      category: "image",
      get desc() {
        return t("widgets-desc.image.desc", void 0, "\uD3B8\uC9D1, \uD615\uC2DD \uBCC0\uD658, \uC544\uC2A4\uD0A4 \uC544\uD2B8, AI \uC0DD\uC131\uACFC \uBCF4\uAD00\uD568\uC744 \uD55C \uACF3\uC5D0\uC11C");
      },
      layout: "full",
      icon: '<rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><circle cx="8.5" cy="9" r="1.6" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M4 17l4.5-4.5 3 3L15 12l5 5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      produces: ["image/*"],
      lazyScriptPaths: ["tools/image"]
    },
    {
      id: "imageedit",
      get title() {
        return t("widgets.imageedit.title", void 0, "\uC774\uBBF8\uC9C0 \uD3B8\uC9D1");
      },
      category: "image",
      get desc() {
        return t("widgets-desc.imageedit.desc", void 0, "\uD3B8\uC9D1, \uD615\uC2DD, \uD574\uC0C1\uB3C4 \uBCC0\uD658(PNG, JPEG, WebP \uB4F1)\uC744 \uD55C \uD654\uBA74\uC5D0\uC11C");
      },
      layout: "full",
      icon: '<rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M9 3v18" stroke="currentColor" stroke-width="1.5"/><path d="M3 15h18" stroke="currentColor" stroke-width="1.5"/><circle cx="15" cy="9" r="2" stroke="currentColor" stroke-width="1.5" fill="none"/>',
      produces: ["image/*"],
      lazyScriptPaths: ["root/gemini", "imageconvert/imageconvert", "imageedit"]
    },
    {
      id: "meok",
      get title() {
        return t("widgets.meok.title", void 0, "\uBA39");
      },
      category: "image",
      get desc() {
        return t("widgets-desc.meok.desc", void 0, "\uAC08\uC544\uC11C \uCE60\uD558\uACE0 \uCE78\uC73C\uB85C \uC6C0\uC9C1\uC778\uB2E4. \uB808\uC774\uC5B4, \uBD93, \uB3C4\uD2B8 \uC560\uB2C8\uBA54\uC774\uC158");
      },
      layout: "full",
      icon: '<rect x="3" y="3" width="18" height="18" rx="2.5" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M7 15l3.2-4.2 2.4 3 2-2.4L18 15" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><circle cx="9" cy="8" r="1.4" fill="currentColor"/>',
      accepts: ["image/*", "application/json"],
      produces: ["image/png", "application/json"],
      lazyScriptPaths: ["meok/meok"]
    },
    {
      id: "audiospeed",
      accepts: ["audio/*", "video/*"],
      get title() {
        return t("widgets.audiospeed.title", void 0, "\uC18C\uB9AC \uC18D\uB3C4");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.audiospeed.desc", void 0, "\uB179\uC74C\uC744 \uBE60\uB974\uAC8C, \uB290\uB9AC\uAC8C \uB9CC\uB4ED\uB2C8\uB2E4. \uBAA9\uC18C\uB9AC\uB294 \uADF8\uB300\uB85C \uB450\uACE0 \uAE38\uC774\uB9CC \uBC14\uAFC9\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<path d="M4 9v6h4l5 4V5L8 9H4z" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><path d="M16 8l4 4-4 4" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      produces: ["audio/*"],
      lazyScriptPaths: ["tools/audiospeed"]
    },
    {
      id: "audiofade",
      accepts: ["audio/*", "video/*"],
      get title() {
        return t("widgets.audiofade.title", void 0, "\uC18C\uB9AC \uD398\uC774\uB4DC");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.audiofade.desc", void 0, "\uC2DC\uC791, \uB05D\uC758 \uD22D \uD558\uB294 \uB04A\uAE40\uC744 \uC5C6\uC571\uB2C8\uB2E4. \uC5B4\uB514\uAC00 \uB04A\uAE30\uB294\uC9C0 \uBA3C\uC800 \uC9DA\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<path d="M3 19L21 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M3 19h18" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M7 19v-3M11 19v-6M15 19v-9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity="0.7"/>',
      produces: ["audio/*"],
      lazyScriptPaths: ["tools/audiofade"]
    },
    {
      id: "audiojoin",
      accepts: ["audio/*"],
      get title() {
        return t("widgets.audiojoin.title", void 0, "\uC624\uB514\uC624 \uC774\uC5B4\uBD99\uC774\uAE30");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.audiojoin.desc", void 0, "\uC5EC\uB7EC \uC74C\uC6D0\uC744 \uD558\uB098\uB85C \uC787\uC2B5\uB2C8\uB2E4. \uD45C\uBCF8\uC728\uC774 \uB2EC\uB77C\uB3C4 \uB9DE\uCDB0\uC11C \uC787\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<path d="M4 12h3l2-4 2 8 2-6 2 4h3" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 4v3M12 17v3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" opacity="0.5"/>',
      produces: ["audio/*"],
      lazyScriptPaths: ["tools/audiojoin"]
    },
    {
      id: "imgbatch",
      get title() {
        return t("widgets.imgbatch.title", void 0, "\uC774\uBBF8\uC9C0 \uC77C\uAD04 \uBCC0\uD658");
      },
      category: "image",
      get desc() {
        return t("widgets-desc.imgbatch.desc", void 0, "\uC0AC\uC9C4 \uC5EC\uB7EC \uC7A5\uC758 \uD06C\uAE30\uC640 \uD615\uC2DD\uC744 \uD55C \uBC88\uC5D0 \uBC14\uAFD4 ZIP \uC73C\uB85C \uBC1B\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      produces: ["image/png", "image/jpeg", "image/webp"],
      accepts: ["image/*"],
      icon: '<rect x="3" y="6" width="13" height="11" rx="1.5" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M3 14l3.5-3.5 2.5 2.5 3-3 4 4" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round"/><path d="M7 3h11a2 2 0 0 1 2 2v11" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round" opacity="0.6"/>',
      lazyScriptPaths: ["tools/imgbatch"]
    },
    {
      id: "audiocut",
      accepts: ["audio/*"],
      get title() {
        return t("widgets.audiocut.title", void 0, "\uC624\uB514\uC624 \uC790\uB974\uAE30");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.audiocut.desc", void 0, "\uC74C\uC6D0\uC758 \uC6D0\uD558\uB294 \uAD6C\uAC04\uB9CC \uC798\uB77C \uB0C5\uB2C8\uB2E4. \uD30C\uC77C\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<path d="M3 12h2l2-5 3 12 3-16 3 14 2-5h3" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      produces: ["audio/*"],
      lazyScriptPaths: ["tools/audiocut"]
    },
    {
      id: "favicon",
      get title() {
        return t("widgets.favicon.title", void 0, "\uD30C\uBE44\uCF58 \uB9CC\uB4E4\uAE30");
      },
      category: "image",
      get desc() {
        return t("widgets-desc.favicon.desc", void 0, "\uADF8\uB9BC \uD55C \uC7A5\uC73C\uB85C \uC0AC\uC774\uD2B8 \uC544\uC774\uCF58 \uC5EC\uB7EC \uD06C\uAE30\uC640 ico \uB97C \uB9CC\uB4ED\uB2C8\uB2E4. \uBD99\uC77C \uCF54\uB4DC\uAE4C\uC9C0 \uC90D\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M3 9h18" stroke="currentColor" stroke-width="1.3" opacity="0.6"/><circle cx="6" cy="7" r="0.9" fill="currentColor"/><path d="M9 15l2-2.5L13 15l2-3 2.5 3" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      lazyScriptPaths: ["tools/favicon"]
    },
    {
      id: "imgmerge",
      accepts: ["image/*"],
      get title() {
        return t("widgets.imgmerge.title", void 0, "\uC0AC\uC9C4 \uC774\uC5B4 \uBD99\uC774\uAE30");
      },
      category: "image",
      get desc() {
        return t("widgets-desc.imgmerge.desc", void 0, "\uC5EC\uB7EC \uC7A5\uC744 \uC138\uB85C\uB098 \uAC00\uB85C\uB85C \uD55C \uC7A5\uC5D0 \uC774\uC5B4 \uBD99\uC785\uB2C8\uB2E4. \uC0AC\uC9C4\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<rect x="3" y="3" width="18" height="8" rx="1.5" stroke="currentColor" stroke-width="1.6" fill="none"/><rect x="3" y="13" width="18" height="8" rx="1.5" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M7 7l2-2 2 2M7 17l2-2 2 2" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0.6"/>',
      produces: ["image/*"],
      lazyScriptPaths: ["tools/imgmerge"]
    },
    {
      id: "exifclean",
      accepts: ["image/jpeg"],
      get title() {
        return t("widgets.exifclean.title", void 0, "\uC0AC\uC9C4 \uC815\uBCF4 \uC9C0\uC6B0\uAE30");
      },
      category: "image",
      get desc() {
        return t("widgets-desc.exifclean.desc", void 0, "\uC0AC\uC9C4\uC5D0 \uB4E0 \uC704\uCE58, \uCE74\uBA54\uB77C \uC815\uBCF4\uB97C \uBCF4\uC5EC \uC8FC\uACE0 \uC9C0\uC6C1\uB2C8\uB2E4. \uD654\uC9C8\uC744 \uAC74\uB4DC\uB9AC\uC9C0 \uC54A\uACE0, \uC0AC\uC9C4\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<rect x="3" y="6" width="18" height="14" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M8 6l1.5-2h5L16 6" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.2" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M18.5 4.5 5.5 21" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
      produces: ["image/*"],
      lazyScriptPaths: ["tools/exifclean"]
    },
    {
      id: "audiolevel",
      accepts: ["audio/*", "video/*"],
      get title() {
        return t("widgets.audiolevel.title", void 0, "\uC18C\uB9AC \uD06C\uAE30 \uB9DE\uCD94\uAE30");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.audiolevel.desc", void 0, "\uB4E4\uCB49\uB0A0\uCB49\uD55C \uB179\uC74C\uC758 \uD06C\uAE30\uB97C \uACE0\uB974\uAC8C \uB9CC\uB4ED\uB2C8\uB2E4. \uC804\uD6C4\uB97C \uD30C\uD615\uACFC \uC22B\uC790\uB85C \uBE44\uAD50\uD558\uACE0, \uD30C\uC77C\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<path d="M4 14V10M8 17V7M12 19V5M16 16V8M20 13v-2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
      produces: ["audio/*"],
      lazyScriptPaths: ["tools/audiolevel"]
    },
    {
      id: "sound",
      get title() {
        return t("widgets.sound.title", void 0, "\uC18C\uB9AC \uB3C4\uAD6C");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.sound.desc", void 0, "\uB179\uC74C\uD558\uACE0 \uC790\uB974\uACE0 \uD06C\uAE30\uB97C \uB9DE\uCD94\uACE0 \uC787\uC2B5\uB2C8\uB2E4. MP3, WAV \uB85C \uC800\uC7A5\uD558\uBA70 \uD30C\uC77C\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      lazyTabs: true,
      icon: '<path d="M4 12h2l2-5 3 12 3-16 3 14 2-5h3" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      lazyScriptPaths: ["tools/sound"]
    },
    {
      id: "video2gif",
      accepts: ["video/*"],
      get title() {
        return t("widgets.video2gif.title", void 0, "\uC601\uC0C1 \u2192 GIF");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.video2gif.desc", void 0, "\uC601\uC0C1\uC758 \uC6D0\uD558\uB294 \uAD6C\uAC04\uC744 GIF \uB85C \uB9CC\uB4ED\uB2C8\uB2E4. \uAD6C\uAC04, \uD654\uC9C8\uC744 \uBCF4\uBA74\uC11C \uACE0\uB974\uACE0, \uBC1B\uAE30 \uC804\uC5D0 \uACB0\uACFC\uB97C \uBA3C\uC800 \uBD05\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M10 9.5v5l4-2.5z" fill="currentColor"/>',
      produces: ["image/gif"],
      lazyScriptPaths: ["tools/gifenc", "tools/video2gif"]
      // 압축기가 먼저 있어야 한다
    },
    {
      id: "video2audio",
      accepts: ["video/*"],
      get title() {
        return t("widgets.video2audio.title", void 0, "\uC601\uC0C1\uC5D0\uC11C \uC18C\uB9AC \uCD94\uCD9C");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.video2audio.desc", void 0, "\uC601\uC0C1 \uD30C\uC77C\uC758 \uC18C\uB9AC\uB9CC \uBF51\uC544 \uC74C\uC6D0\uC73C\uB85C \uBC1B\uC2B5\uB2C8\uB2E4. \uD30C\uC77C\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<rect x="3" y="5" width="13" height="14" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M16 10l5-3v10l-5-3z" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><path d="M7 14c0-2 1.5-3 2.5-3s2.5 1 2.5 3" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round"/>',
      produces: ["audio/*"],
      lazyScriptPaths: ["tools/video2audio"]
    },
    {
      id: "videotrim",
      accepts: ["video/*"],
      get title() {
        return t("widgets.videotrim.title", void 0, "\uC601\uC0C1 \uC790\uB974\uAE30");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.videotrim.desc", void 0, "\uC601\uC0C1\uC5D0\uC11C \uC6D0\uD558\uB294 \uAD6C\uAC04\uB9CC \uC798\uB77C \uB0C5\uB2C8\uB2E4. \uC18C\uB9AC\uB3C4 \uD568\uAED8 \uB0A8\uACE0, \uC601\uC0C1\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<path d="M6 4v13a3 3 0 1 0 2 2.8" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M18 4v13a3 3 0 1 1-2 2.8" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M9 9h6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
      produces: ["video/*"],
      lazyScriptPaths: ["tools/videotrim"]
    },
    {
      id: "videorotate",
      accepts: ["video/*"],
      get title() {
        return t("widgets.videorotate.title", void 0, "\uC601\uC0C1 \uB3CC\uB9AC\uAE30");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.videorotate.desc", void 0, "\uB204\uC6CC\uC11C \uCC0D\uD78C \uC601\uC0C1\uC744 \uC138\uC6C1\uB2C8\uB2E4. \uB3CC\uB9AC\uBA74 \uAC00\uB85C\uC138\uB85C\uB3C4 \uD568\uAED8 \uBC14\uB01D\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<rect x="3" y="7" width="12" height="10" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M17 8a5 5 0 0 1 0 8" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M19.5 5.5L17 8l2.5 2.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      produces: ["video/*"],
      lazyScriptPaths: ["tools/videorotate"]
    },
    {
      id: "videocompress",
      accepts: ["video/*"],
      get title() {
        return t("widgets.videocompress.title", void 0, "\uC601\uC0C1 \uC6A9\uB7C9 \uC904\uC774\uAE30");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.videocompress.desc", void 0, "\uC601\uC0C1 \uC6A9\uB7C9\uC744 \uC904\uC785\uB2C8\uB2E4. \uD574\uC0C1\uB3C4\uC640 \uD654\uC9C8\uC744 \uACE0\uB974\uACE0, \uC601\uC0C1\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M8 12h8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M10.5 9.5 8 12l2.5 2.5M13.5 9.5 16 12l-2.5 2.5" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      produces: ["video/*"],
      lazyScriptPaths: ["tools/videocompress"]
    },
    {
      id: "video2img",
      accepts: ["video/*"],
      get title() {
        return t("widgets.video2img.title", void 0, "\uC601\uC0C1\uC5D0\uC11C \uC0AC\uC9C4 \uBF51\uAE30");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.video2img.desc", void 0, "\uC601\uC0C1\uC758 \uD55C \uC7A5\uBA74\uC774\uB098 \uC77C\uC815 \uAC04\uACA9 \uC7A5\uBA74\uC744 \uC6D0\uBCF8 \uD654\uC9C8\uB85C \uBF51\uC2B5\uB2C8\uB2E4. \uC601\uC0C1\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      produces: ["image/png", "image/jpeg"],
      icon: '<rect x="3" y="5" width="12" height="10" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M15 9l6-3v9l-6-3z" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linejoin="round"/><rect x="7" y="12" width="12" height="8" rx="1.5" stroke="currentColor" stroke-width="1.5" fill="var(--bg-primary)"/><path d="M7 18l3-3 2 2 2.5-2.5L19 18" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linecap="round"/>',
      lazyScriptPaths: ["tools/video2img"]
    },
    {
      id: "videotool",
      get title() {
        return t("widgets.videotool.title", void 0, "\uC601\uC0C1 \uB3C4\uAD6C");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.videotool.desc", void 0, "\uC601\uC0C1\uC744 GIF \uB85C \uB9CC\uB4E4\uACE0, \uAD6C\uAC04\uC744 \uC790\uB974\uACE0, \uC18C\uB9AC\uB97C \uBF51\uACE0, \uD654\uBA74\uC744 \uB179\uD654\uD569\uB2C8\uB2E4. \uC601\uC0C1\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      lazyTabs: true,
      icon: '<rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M10 9.5v5l4-2.5z" fill="currentColor"/><path d="M3 9h18" stroke="currentColor" stroke-width="1.2" opacity="0.5"/>',
      lazyScriptPaths: ["tools/videotool"]
    },
    {
      id: "imgresize",
      accepts: ["image/*"],
      get title() {
        return t("widgets.imgresize.title", void 0, "\uC0AC\uC9C4 \uD06C\uAE30 \uB9DE\uCD94\uAE30");
      },
      category: "image",
      get desc() {
        return t("widgets-desc.imgresize.desc", void 0, "\uAC00\uB85C \uBA87 px, \uBA87 MB \uC774\uD558 \uAC19\uC740 \uAE30\uC900\uC5D0 \uB9DE\uCDB0 \uC904\uC785\uB2C8\uB2E4. \uC6A9\uB7C9\uC740 \uC790\uB3D9\uC73C\uB85C \uCC3E\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M8 16l3-3 2 2 3-4" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 7h3v3" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      produces: ["image/*"],
      lazyScriptPaths: ["tools/imgresize"]
    },
    {
      id: "bgremove",
      get title() {
        return t("widgets.bgremove.title", void 0, "\uBC30\uACBD \uC9C0\uC6B0\uAE30");
      },
      category: "ai",
      get desc() {
        return t("widgets-desc.bgremove.desc", void 0, "\uBC30\uACBD\uC744 \uC9C0\uC6CC \uD22C\uBA85 PNG \uB85C \uB9CC\uB4ED\uB2C8\uB2E4. \uC0C9\uC73C\uB85C \uC9C0\uC6B0\uAC70\uB098, \uBAA8\uC591\uC744 \uC54C\uC544\uBCF4\uACE0 \uC624\uB824\uB0C5\uB2C8\uB2E4. \uC0AC\uC9C4\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      lazyScriptPaths: ["tools/bgremove"]
    },
    {
      id: "idphoto",
      get title() {
        return t("widgets.idphoto.title", void 0, "\uC99D\uBA85\uC0AC\uC9C4");
      },
      category: "image",
      get desc() {
        return t("widgets-desc.idphoto.desc", void 0, "\uC5EC\uAD8C, \uC8FC\uBBFC\uC99D, \uC774\uB825\uC11C \uADDC\uACA9\uC5D0 \uB9DE\uCDB0 \uC790\uB974\uACE0, \uBC30\uACBD\uC744 \uBC14\uAFB8\uACE0, \uC778\uD654\uC9C0 \uD55C \uC7A5\uC5D0 \uC5EC\uB7EC \uC7A5\uC744 \uB193\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      lazyScriptPaths: ["tools/idphoto"]
    },
    {
      id: "docscan",
      get title() {
        return t("widgets.docscan.title", void 0, "\uC11C\uB958 \uC2A4\uCE94");
      },
      category: "image",
      get desc() {
        return t("widgets-desc.docscan.desc", void 0, "\uBE44\uC2A4\uB4EC\uD788 \uCC0D\uC740 \uC11C\uB958\uB97C \uBC18\uB4EF\uD558\uAC8C \uD3B4\uACE0 \uC2A4\uCE94\uCC98\uB7FC \uB2E4\uB4EC\uC5B4 PNG, PDF \uB85C \uB0C5\uB2C8\uB2E4. \uC0AC\uC9C4\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      lazyScriptPaths: ["tools/docscan"]
    },
    {
      id: "redact",
      get title() {
        return t("widgets.redact.title", void 0, "\uAC00\uB9AC\uAC1C");
      },
      category: "image",
      get desc() {
        return t("widgets-desc.redact.desc", void 0, "\uCEA1\uCC98\uC5D0\uC11C \uACC4\uC88C\uBC88\uD638, \uC774\uB984 \uAC19\uC740 \uAC83\uC744 \uC9C0\uC6C1\uB2C8\uB2E4. \uB36E\uB294 \uAC8C \uC544\uB2C8\uB77C \uADF8 \uC790\uB9AC\uB97C \uC5C6\uC571\uB2C8\uB2E4");
      },
      layout: "wide",
      produces: ["image/png"],
      accepts: ["image/*"],
      icon: '<rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><rect x="6" y="9" width="7" height="4" rx="1" fill="currentColor"/><path d="M15 15h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
      lazyScriptPaths: ["tools/redact"]
    },
    {
      id: "asciiart",
      get title() {
        return t("widgets.asciiart.title", void 0, "\uC774\uBBF8\uC9C0 \u2192 \uC544\uC2A4\uD0A4 \uC544\uD2B8");
      },
      category: "image",
      get desc() {
        return t("widgets-desc.asciiart.desc", void 0, "\uC0AC\uC9C4\uC774\uB098 \uADF8\uB9BC\uC744 \uAE00\uC790\uB85C \uADF8\uB9B0 \uC544\uC2A4\uD0A4 \uC544\uD2B8\uB85C \uBC14\uAFC9\uB2C8\uB2E4. \uD3ED, \uBB38\uC790 \uC138\uD2B8, \uBC18\uC804 \uC870\uC808");
      },
      layout: "wide",
      accepts: ["image/*", "video/*"],
      icon: '<rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M6 9h3M6 12h6M6 15h4M14 9h4M15 12h3M13 15h5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
      lazyScriptPaths: ["tools/gifenc", "tools/asciiart"]
      // 압축기가 먼저 있어야 GIF 로 뽑는다
    },
    {
      id: "subtitle",
      get title() {
        return t("widgets.subtitle.title", void 0, "\uC790\uB9C9 \uC2DC\uAC04 \uB9DE\uCD94\uAE30");
      },
      category: "av",
      get desc() {
        return t("widgets-desc.subtitle.desc", void 0, "\uC5B4\uAE0B\uB09C \uC790\uB9C9\uC744 \uBC00\uAC70\uB098 \uB298\uB824 \uB9DE\uCDA5\uB2C8\uB2E4. SRT, VTT \uB97C \uC11C\uB85C \uBC14\uAFC9\uB2C8\uB2E4");
      },
      layout: "wide",
      produces: ["text/plain"],
      accepts: ["text/plain"],
      icon: '<rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M6 14h5M13 14h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
      lazyScriptPaths: ["tools/subtitle"]
    },
    {
      id: "heung",
      title: "\uD765",
      category: "",
      desc: "\uBA40\uD2F0\uD2B8\uB799 \uB179\uC74C, MIDI \uD3B8\uACE1, \uBBF9\uC2F1, WAV \uCD9C\uB825\uC744 \uD55C \uD504\uB85C\uC81D\uD2B8\uC5D0\uC11C \uC644\uC131\uD558\uB294 \uBE0C\uB77C\uC6B0\uC800 DAW",
      layout: "full",
      noHero: true,
      accepts: ["audio/*", "application/json"],
      produces: ["audio/wav", "application/json"],
      icon: '<path d="M3 17V7M7 20V4M11 15V9M15 19V5M19 14V10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M2 12h20" stroke="currentColor" stroke-width="1" opacity=".35"/>',
      lazyScriptPaths: ["heung/heung"]
    },
    {
      id: "cleanup",
      get title() {
        return t("widgets.cleanup.title", void 0, "\uC9C0\uC6B0\uAC1C");
      },
      category: "file",
      get desc() {
        return t("widgets-desc.cleanup.desc", void 0, "\uC0AC\uC9C4\uC5D0\uC11C \uAC70\uC2AC\uB9AC\uB294 \uAC83\uC744 \uCE60\uD574\uC11C \uC9C0\uC6C1\uB2C8\uB2E4. \uC8FC\uBCC0 \uC0C9\uC73C\uB85C \uB36E\uC2B5\uB2C8\uB2E4. \uC0AC\uC9C4\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<path d="M8 20H5a1 1 0 0 1-.7-1.7l9-9a2 2 0 0 1 2.8 0l2.6 2.6a2 2 0 0 1 0 2.8L13 20" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/><path d="M8 20h12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M10.5 12.5l4 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
      lazyScriptPaths: ["tools/cleanup"]
    },
    {
      id: "videobg",
      get title() {
        return t("widgets.videobg.title", void 0, "\uC601\uC0C1 \uBC30\uACBD \uBE7C\uAE30");
      },
      category: "ai",
      get desc() {
        return t("widgets-desc.videobg.desc", void 0, "\uC9E7\uC740 \uC601\uC0C1\uC5D0\uC11C \uC0AC\uB78C\uC774\uB098 \uBB3C\uCCB4\uB9CC \uB0A8\uAE41\uB2C8\uB2E4. \uC601\uC0C1\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4");
      },
      layout: "wide",
      icon: '<rect x="2.5" y="5" width="19" height="14" rx="2" stroke="currentColor" stroke-width="1.6" fill="none" stroke-dasharray="3 3"/><circle cx="12" cy="10" r="2.2" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M7.5 16.5c1.2-2.2 7.8-2.2 9 0" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round"/>',
      lazyScriptPaths: ["tools/videobg"]
    }
  ];
})();
