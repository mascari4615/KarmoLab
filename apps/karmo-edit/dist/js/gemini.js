(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // ../../packages/ai/dist/usage.js
  var require_usage = __commonJS({
    "../../packages/ai/dist/usage.js"(exports) {
      "use strict";
      Object.defineProperty(exports, "__esModule", { value: true });
      exports.setUsageRecorder = setUsageRecorder;
      exports.recordUsage = recordUsage;
      exports.parseGeminiUsageMetadata = parseGeminiUsageMetadata;
      var NOOP = () => {
      };
      function defaultRecorder(usage, meta) {
        const enabled = typeof process !== "undefined" && process.env && process.env.KARMOLAB_AI_USAGE_LOG === "1";
        if (!enabled)
          return;
        try {
          const line = JSON.stringify({ ...meta, usage });
          console.log(`[@karmo/ai/usage] ${line}`);
        } catch {
        }
      }
      var currentRecorder = defaultRecorder;
      function setUsageRecorder(fn) {
        currentRecorder = fn ?? NOOP;
      }
      function recordUsage(usage, meta, perCall) {
        try {
          currentRecorder(usage, meta);
        } catch {
        }
        if (perCall) {
          try {
            perCall(usage, meta);
          } catch {
          }
        }
      }
      function parseGeminiUsageMetadata(meta) {
        const m = meta ?? {};
        const prompt2 = m.promptTokenCount ?? 0;
        const completion = m.candidatesTokenCount ?? 0;
        const total = m.totalTokenCount ?? prompt2 + completion;
        const cached = m.cachedContentTokenCount;
        const thoughts = m.thoughtsTokenCount;
        const out = {
          promptTokens: prompt2,
          completionTokens: completion,
          totalTokens: total
        };
        if (cached !== void 0 && cached > 0)
          out.cachedPromptTokens = cached;
        if (thoughts !== void 0 && thoughts > 0)
          out.thoughtsTokens = thoughts;
        return out;
      }
    }
  });

  // ../../packages/ai/dist/index.js
  var require_dist = __commonJS({
    "../../packages/ai/dist/index.js"(exports) {
      "use strict";
      Object.defineProperty(exports, "__esModule", { value: true });
      exports.GEMINI_SAFETY_CATEGORIES = exports.GEMINI_SAFETY_LEVELS = exports.DEFAULT_GEMINI_SAFETY_THRESHOLD = exports.parseGeminiUsageMetadata = exports.recordUsage = exports.setUsageRecorder = exports.DEFAULT_TEXT_MODEL_ID = exports.MODEL_CATALOG = exports.ENV_GOOGLE_AI = exports.DOC_URL_VERTEX_API_KEYS = exports.DOC_URL_AI_STUDIO_API_KEY = exports.DEFAULT_VERTEX_LOCATION = exports.AI_STUDIO_GENERATIVE_BASE = exports.AI_STUDIO_GENERATIVE_HOST = void 0;
      exports.buildAiStudioGenerateContentUrl = buildAiStudioGenerateContentUrl2;
      exports.buildAiStudioStreamGenerateContentUrl = buildAiStudioStreamGenerateContentUrl2;
      exports.buildAiStudioPredictUrl = buildAiStudioPredictUrl2;
      exports.buildVertexPublisherModelUrl = buildVertexPublisherModelUrl2;
      exports.getDefaultModelId = getDefaultModelId2;
      exports.getGeminiModelIdForTier = getGeminiModelIdForTier;
      exports.isGeminiSafetyThreshold = isGeminiSafetyThreshold;
      exports.buildGeminiSafetySettings = buildGeminiSafetySettings2;
      exports.AI_STUDIO_GENERATIVE_HOST = "generativelanguage.googleapis.com";
      exports.AI_STUDIO_GENERATIVE_BASE = `https://${exports.AI_STUDIO_GENERATIVE_HOST}/v1beta`;
      function buildAiStudioGenerateContentUrl2(modelId, apiKey) {
        return `${exports.AI_STUDIO_GENERATIVE_BASE}/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      }
      function buildAiStudioStreamGenerateContentUrl2(modelId, apiKey) {
        return `${exports.AI_STUDIO_GENERATIVE_BASE}/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
      }
      function buildAiStudioPredictUrl2(modelId, apiKey) {
        return `${exports.AI_STUDIO_GENERATIVE_BASE}/models/${encodeURIComponent(modelId)}:predict?key=${encodeURIComponent(apiKey)}`;
      }
      exports.DEFAULT_VERTEX_LOCATION = "us-central1";
      function buildVertexPublisherModelUrl2(opts) {
        const loc = (opts.location || exports.DEFAULT_VERTEX_LOCATION).trim() || exports.DEFAULT_VERTEX_LOCATION;
        const pid = encodeURIComponent(opts.projectId.trim());
        const locEnc = encodeURIComponent(loc);
        const mid = encodeURIComponent(opts.modelId);
        const key = encodeURIComponent(opts.apiKey);
        const q = opts.method === "streamGenerateContent" ? `?alt=sse&key=${key}` : `?key=${key}`;
        return `https://${locEnc}-aiplatform.googleapis.com/v1/projects/${pid}/locations/${locEnc}/publishers/google/models/${mid}:${opts.method}${q}`;
      }
      exports.DOC_URL_AI_STUDIO_API_KEY = "https://aistudio.google.com/app/apikey";
      exports.DOC_URL_VERTEX_API_KEYS = "https://cloud.google.com/vertex-ai/generative-ai/docs/start/api-keys";
      exports.ENV_GOOGLE_AI = {
        /** AI Studio 스타일 API 키 (KarmoLab 봇, 카카오 스크립트 등) */
        apiKey: "GEMINI_API_KEY",
        modelOverride: "GEMINI_MODEL",
        /** `aiStudio`(기본) 또는 `vertex`. `KARMO_AI_SURFACE` 우선, 없으면 `GEMINI_SURFACE` */
        surfacePrimary: "KARMO_AI_SURFACE",
        surfaceAlt: "GEMINI_SURFACE",
        vertexApiKey: "VERTEX_API_KEY",
        vertexProjectId: "VERTEX_PROJECT_ID",
        vertexLocation: "VERTEX_LOCATION"
      };
      exports.MODEL_CATALOG = {
        gemini: [
          { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", isDefault: true, tier: "standard" },
          { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", tier: "pro" },
          { id: "gemini-2.0-flash", name: "Gemini 2 Flash" },
          { id: "gemini-2.0-flash-lite", name: "Gemini 2 Flash Lite" },
          { id: "gemini-2.5-flash-lite", name: "Gemini 2.5 Flash Lite", tier: "lite" },
          { id: "gemini-3-flash-preview", name: "Gemini 3 Flash" },
          { id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro" },
          { id: "gemini-3.1-flash-lite-preview", name: "Gemini 3.1 Flash Lite" }
        ],
        geminiImage: [
          { id: "gemini-2.5-flash-image", name: "Nano Banana (Gemini 2.5 Flash Image)", isDefault: true },
          { id: "gemini-3-pro-image-preview", name: "Nano Banana Pro (Gemini 3 Pro Image)" },
          { id: "gemini-3.1-flash-image-preview", name: "Nano Banana 2 (Gemini 3.1 Flash Image)" }
        ],
        imagen: [
          { id: "imagen-4.0-generate-001", name: "Imagen 4 Generate", isDefault: true },
          { id: "imagen-4.0-ultra-generate-001", name: "Imagen 4 Ultra Generate" },
          { id: "imagen-4.0-fast-generate-001", name: "Imagen 4 Fast Generate" }
        ],
        /**
         * 임베딩 모델.
         * - AI Studio 기본: gemini-embedding-001 (3072d)
         * - Vertex 기본:    text-embedding-004 (768d, task-type 지원)
         * `EMBEDDING_MODEL_ID` 환경변수로 오버라이드 가능.
         */
        embedding: [
          { id: "gemini-embedding-001", name: "Gemini Embedding 001 (AI Studio)", isDefault: true },
          { id: "gemini-embedding-2-preview", name: "Gemini Embedding 2 Preview (AI Studio)" },
          { id: "text-embedding-004", name: "Text Embedding 004 (Vertex)" },
          { id: "text-embedding-005", name: "Text Embedding 005 (Vertex)" }
        ]
      };
      function getDefaultModelId2(provider) {
        const models = exports.MODEL_CATALOG[provider];
        if (!models?.length)
          return "";
        const def = models.find((m) => m.isDefault);
        return def ? def.id : models[0].id;
      }
      exports.DEFAULT_TEXT_MODEL_ID = getDefaultModelId2("gemini");
      function getGeminiModelIdForTier(tier, env) {
        if (env) {
          const overrideKey = tier === "lite" ? "GEMINI_MODEL_LITE" : tier === "pro" ? "GEMINI_MODEL_PRO" : "GEMINI_MODEL_STANDARD";
          const ov = env[overrideKey]?.trim();
          if (ov)
            return ov;
        }
        const match = exports.MODEL_CATALOG.gemini.find((m) => m.tier === tier);
        if (match)
          return match.id;
        return exports.DEFAULT_TEXT_MODEL_ID;
      }
      var usage_1 = require_usage();
      Object.defineProperty(exports, "setUsageRecorder", { enumerable: true, get: function() {
        return usage_1.setUsageRecorder;
      } });
      Object.defineProperty(exports, "recordUsage", { enumerable: true, get: function() {
        return usage_1.recordUsage;
      } });
      Object.defineProperty(exports, "parseGeminiUsageMetadata", { enumerable: true, get: function() {
        return usage_1.parseGeminiUsageMetadata;
      } });
      exports.DEFAULT_GEMINI_SAFETY_THRESHOLD = "BLOCK_ONLY_HIGH";
      exports.GEMINI_SAFETY_LEVELS = [
        { value: "OFF", label: "\uB044\uAE30 (OFF)" },
        { value: "BLOCK_NONE", label: "\uCC28\uB2E8 \uC5C6\uC74C (BLOCK_NONE)" },
        { value: "BLOCK_ONLY_HIGH", label: "\uB192\uC74C\uB9CC \uCC28\uB2E8 (BLOCK_ONLY_HIGH)" },
        { value: "BLOCK_MEDIUM_AND_ABOVE", label: "\uC911\uAC04 \uC774\uC0C1 \uCC28\uB2E8 (BLOCK_MEDIUM_AND_ABOVE)" },
        { value: "BLOCK_LOW_AND_ABOVE", label: "\uB0AE\uC74C \uC774\uC0C1 \uCC28\uB2E8 (BLOCK_LOW_AND_ABOVE)" }
      ];
      exports.GEMINI_SAFETY_CATEGORIES = [
        "HARM_CATEGORY_HARASSMENT",
        "HARM_CATEGORY_HATE_SPEECH",
        "HARM_CATEGORY_SEXUALLY_EXPLICIT",
        "HARM_CATEGORY_DANGEROUS_CONTENT",
        "HARM_CATEGORY_CIVIC_INTEGRITY"
      ];
      function isGeminiSafetyThreshold(value) {
        return exports.GEMINI_SAFETY_LEVELS.some((level) => level.value === value);
      }
      function buildGeminiSafetySettings2(threshold) {
        const raw = threshold?.trim();
        if (!raw || !isGeminiSafetyThreshold(raw))
          return [];
        return exports.GEMINI_SAFETY_CATEGORIES.map((category) => ({ category, threshold: raw }));
      }
    }
  });

  // ../karmolab/src/gemini.ts
  var import_ai = __toESM(require_dist());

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

  // ../karmolab/src/gemini.ts
  if (typeof document !== "undefined") void loadNamespace("gemini");
  var esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  var Gemini = /* @__PURE__ */ (() => {
    const STORAGE_KEY = "toolbox_gemini_api_key";
    const KEYS_STORE_KEY = "toolbox_gemini_api_keys_v2";
    const VERTEX_API_KEY_STORAGE = "toolbox_vertex_api_key";
    function getKeyStore() {
      try {
        const parsed = JSON.parse(localStorage.getItem(KEYS_STORE_KEY) || "null");
        if (parsed && typeof parsed === "object") {
          const obj = parsed;
          if (Array.isArray(obj.profiles)) {
            const profiles = obj.profiles;
            if (!profiles.length) {
              profiles.push({ id: "default", name: t("gemini.t15", void 0, "\uAE30\uBCF8"), key: "" });
            }
            const activeId = typeof obj.activeId === "string" && obj.activeId || profiles[0].id;
            return { activeId, profiles };
          }
          const keys = obj.keys;
          if (keys) {
            const profiles = [];
            if (keys.free) profiles.push({ id: "free", name: t("gemini.t16", void 0, "\uBB34\uB8CC"), key: keys.free });
            if (keys.paid) profiles.push({ id: "paid", name: t("gemini.t17", void 0, "\uC720\uB8CC"), key: keys.paid });
            if (!profiles.length) profiles.push({ id: "default", name: t("gemini.t15", void 0, "\uAE30\uBCF8"), key: "" });
            const activeId = profiles.find((p) => p.id === obj.active)?.id || profiles[0].id;
            const migrated = { activeId, profiles };
            localStorage.setItem(KEYS_STORE_KEY, JSON.stringify(migrated));
            return migrated;
          }
        }
      } catch (_) {
      }
      const legacy = localStorage.getItem(STORAGE_KEY) || "";
      const baseProfile = legacy ? { id: "default", name: t("gemini.t15", void 0, "\uAE30\uBCF8"), key: legacy } : { id: "default", name: t("gemini.t15", void 0, "\uAE30\uBCF8"), key: "" };
      const store2 = { activeId: baseProfile.id, profiles: [baseProfile] };
      localStorage.setItem(KEYS_STORE_KEY, JSON.stringify(store2));
      return store2;
    }
    function saveKeyStore(store2) {
      localStorage.setItem(KEYS_STORE_KEY, JSON.stringify(store2));
    }
    function getProfiles() {
      const store2 = getKeyStore();
      return store2.profiles || [];
    }
    function getActiveProfileId() {
      const store2 = getKeyStore();
      return store2.activeId;
    }
    function setActiveProfileId(id) {
      const store2 = getKeyStore();
      if (!store2.profiles?.some((p) => p.id === id)) return;
      store2.activeId = id;
      saveKeyStore(store2);
    }
    function getActiveProfileName() {
      const store2 = getKeyStore();
      const p = store2.profiles?.find((p2) => p2.id === store2.activeId);
      return p ? p.name : "";
    }
    function getApiKey(id = null) {
      const store2 = getKeyStore();
      const pid = id || store2.activeId;
      const p = store2.profiles?.find((p2) => p2.id === pid);
      return p ? p.key || "" : "";
    }
    function setApiKey(key, id = null, nameOverride) {
      const store2 = getKeyStore();
      let pid = id || store2.activeId;
      if (!pid) {
        pid = "profile_" + Date.now();
        store2.profiles = store2.profiles || [];
        store2.profiles.push({ id: pid, name: nameOverride || t("gemini.profileName"), key: "" });
        store2.activeId = pid;
      }
      const idx = (store2.profiles || []).findIndex((p) => p.id === pid);
      if (idx >= 0) {
        store2.profiles[idx].key = key;
        if (nameOverride) store2.profiles[idx].name = nameOverride;
      } else {
        store2.profiles.push({ id: pid, name: nameOverride || t("gemini.profileName"), key });
      }
      saveKeyStore(store2);
    }
    function requireApiKey() {
      const key = getApiKey();
      if (!key) {
        Toolbox.showToast(t("gemini.t18"), "error");
        return null;
      }
      return key;
    }
    function getVertexApiKey() {
      try {
        return localStorage.getItem(VERTEX_API_KEY_STORAGE) || "";
      } catch (_) {
        return "";
      }
    }
    function setVertexApiKey(key) {
      try {
        if (key) localStorage.setItem(VERTEX_API_KEY_STORAGE, key);
        else localStorage.removeItem(VERTEX_API_KEY_STORAGE);
        window.dispatchEvent(new CustomEvent("vertex-api-key-changed"));
      } catch (_) {
      }
    }
    function requireVertexApiKey() {
      const key = getVertexApiKey();
      if (!key) {
        Toolbox.showToast(t("gemini.t19"), "error");
        return null;
      }
      return key;
    }
    function getDefaultModel(provider = "gemini") {
      return (0, import_ai.getDefaultModelId)(provider);
    }
    const VERTEX_CHAT_PROJECT_PREF = "ig_vertex_project_id";
    const VERTEX_CHAT_LOCATION_PREF = "ig_vertex_location";
    function getVertexChatContext(options = {}) {
      const projectId = String(
        options.projectId != null ? options.projectId : Toolbox.getPref?.(VERTEX_CHAT_PROJECT_PREF, "") || ""
      ).trim();
      const locRaw = options.location != null ? options.location : Toolbox.getPref?.(VERTEX_CHAT_LOCATION_PREF, "") || import_ai.DEFAULT_VERTEX_LOCATION;
      const location2 = String(locRaw || import_ai.DEFAULT_VERTEX_LOCATION).trim() || import_ai.DEFAULT_VERTEX_LOCATION;
      return { projectId, location: location2 };
    }
    const apiHistory = [];
    const API_HISTORY_MAX = 20;
    function recordApiCall(entry) {
      const copy = { ...entry, ts: (/* @__PURE__ */ new Date()).toISOString() };
      if (copy.requestBody && typeof copy.requestBody === "object") {
        try {
          const reqClone = JSON.parse(JSON.stringify(copy.requestBody));
          reqClone.contents?.forEach((c) => {
            c.parts?.forEach((p) => {
              if (p.inlineData?.data) {
                const len = String(p.inlineData.data).length;
                p.inlineData.data = `[base64 ${len} chars]`;
              }
            });
          });
          copy.requestBody = reqClone;
        } catch (_) {
        }
      }
      const respBody = copy.responseBody;
      if (respBody && respBody.candidates) {
        const respClone = JSON.parse(JSON.stringify(respBody));
        respClone.candidates?.forEach((c) => {
          c.content?.parts?.forEach((p) => {
            if (p.inlineData?.data) p.inlineData.data = `[base64 ${p.inlineData.data.length} chars]`;
          });
        });
        copy.responseBody = respClone;
      }
      const respBody2 = copy.responseBody;
      if (respBody2?.predictions) {
        const respClone = JSON.parse(JSON.stringify(respBody2));
        respClone.predictions?.forEach((p) => {
          const pred = p;
          if (pred.bytesBase64Encoded) pred.bytesBase64Encoded = `[base64 ${pred.bytesBase64Encoded.length} chars]`;
        });
        copy.responseBody = respClone;
      }
      if (copy.url) copy.url = maskUrl(copy.url);
      apiHistory.unshift(copy);
      if (apiHistory.length > API_HISTORY_MAX) apiHistory.pop();
    }
    function getApiHistory() {
      return [...apiHistory];
    }
    function clearApiHistory() {
      apiHistory.length = 0;
    }
    function applySafetySettings(body, threshold) {
      const safetySettings = (0, import_ai.buildGeminiSafetySettings)(threshold);
      if (safetySettings.length > 0) body.safetySettings = safetySettings;
    }
    function maskKey(key) {
      if (!key || key.length < 8) return "----";
      return key.slice(0, 6) + "..." + key.slice(-4);
    }
    function maskUrl(url) {
      try {
        const u = new URL(url);
        const k = u.searchParams.get("key");
        if (k) u.searchParams.set("key", maskKey(k));
        return u.toString();
      } catch (_) {
        return url.replace(/key=[^&]+/, "key=----");
      }
    }
    async function fetchWithRetry(url, body, options = {}) {
      try {
        const fetchOpts = {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        };
        if (options.signal) fetchOpts.signal = options.signal;
        const response = await fetch(url, fetchOpts);
        if (!response.ok) {
          let errorDetails = t("gemini.t20");
          let fullError = null;
          try {
            fullError = await response.json();
            errorDetails = fullError?.error?.message || JSON.stringify(fullError);
          } catch (e) {
            errorDetails = await response.text();
          }
          if (body && (url.includes("generateContent") || url.includes("predict"))) {
            const type = url.includes("predict") ? "imagen" : "geminiImage";
            recordApiCall({
              type,
              url,
              method: "POST",
              requestBody: body,
              responseBody: fullError || { error: errorDetails },
              status: response.status
            });
          }
          let userMessage = errorDetails;
          if (response.status === 401) userMessage = t("gemini.t21");
          else if (response.status === 403) userMessage = t("gemini.t22");
          else if (response.status === 429) userMessage = t("gemini.t23");
          else if (response.status === 500) userMessage = t("gemini.t24");
          console.warn(`[Gemini API] ${response.status} ${url ? maskUrl(url) : ""}`);
          throw new Error(`[HTTP ${response.status}] ${userMessage}`);
        }
        return response;
      } catch (e) {
        if (e instanceof Error) {
          if (e.name === "AbortError") throw new Error(t("gemini.err.25"));
          if (e.message.includes("Failed to fetch") || e.message.includes("NetworkError")) {
            throw new Error(t("gemini.err.26"));
          }
        }
        throw e;
      }
    }
    async function callText(userText, systemPrompt, modelId) {
      const key = requireApiKey();
      if (!key) return null;
      const model = modelId || getDefaultModel("gemini");
      const url = (0, import_ai.buildAiStudioGenerateContentUrl)(model, key);
      const body = {
        contents: [{ parts: [{ text: userText }] }],
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: { maxOutputTokens: 8192 }
      };
      const res = await fetchWithRetry(url, body);
      const data = await res.json();
      if (!data.candidates || !data.candidates[0]) {
        throw new Error(t("gemini.err.27") + JSON.stringify(data));
      }
      return {
        text: data.candidates[0].content?.parts?.[0]?.text ?? "",
        usage: data.usageMetadata
      };
    }
    async function callChat(history, systemPrompt, modelId, options = {}) {
      const key = requireApiKey();
      if (!key) return null;
      const model = modelId || getDefaultModel("gemini");
      const url = (0, import_ai.buildAiStudioGenerateContentUrl)(model, key);
      const body = {
        contents: history,
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: {
          temperature: options.temperature || 0.8,
          maxOutputTokens: options.maxTokens || 8192
        }
      };
      applySafetySettings(body, options.safetyThreshold);
      if (options.webSearch) {
        body.tools = [{ googleSearch: {} }];
      }
      const res = await fetchWithRetry(url, body);
      const data = await res.json();
      if (!data.candidates || !data.candidates[0]?.content) {
        throw new Error(t("gemini.err.28"));
      }
      return {
        text: data.candidates[0].content?.parts?.[0]?.text ?? "",
        usage: data.usageMetadata
      };
    }
    async function callChatStream(history, systemPrompt, modelId, options = {}) {
      const key = requireApiKey();
      if (!key) return null;
      const model = modelId || getDefaultModel("gemini");
      const url = (0, import_ai.buildAiStudioStreamGenerateContentUrl)(model, key);
      const body = {
        contents: history,
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: {
          temperature: options.temperature || 0.8,
          maxOutputTokens: options.maxTokens || 8192
        }
      };
      applySafetySettings(body, options.safetyThreshold);
      if (options.webSearch) body.tools = [{ googleSearch: {} }];
      const fetchOpts = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      };
      if (options.signal) fetchOpts.signal = options.signal;
      const response = await fetch(url, fetchOpts);
      if (!response.ok) {
        let msg = `[HTTP ${response.status}]`;
        try {
          const e = await response.json();
          msg += " " + (e.error?.message || JSON.stringify(e));
        } catch (_) {
        }
        throw new Error(msg);
      }
      return {
        async *chunks() {
          const reader = response.body?.getReader();
          if (!reader) return;
          const decoder = new TextDecoder();
          let buffer = "";
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";
            for (const line of lines) {
              if (!line.startsWith("data: ")) continue;
              const jsonStr = line.slice(6).trim();
              if (!jsonStr || jsonStr === "[DONE]") continue;
              try {
                const parsed = JSON.parse(jsonStr);
                const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
                if (text) yield { text, usage: parsed.usageMetadata || null };
              } catch (_) {
              }
            }
          }
        }
      };
    }
    async function callVertexText(userText, systemPrompt, modelId, options = {}) {
      const key = requireVertexApiKey();
      if (!key) return null;
      const { projectId, location: location2 } = getVertexChatContext(options);
      if (!projectId) {
        throw new Error(t("gemini.err.29"));
      }
      const model = modelId || getDefaultModel("gemini");
      const url = (0, import_ai.buildVertexPublisherModelUrl)({
        projectId,
        location: location2,
        modelId: model,
        method: "generateContent",
        apiKey: key
      });
      const body = {
        contents: [{ parts: [{ text: userText }] }],
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: { maxOutputTokens: 8192 }
      };
      const res = await fetchWithRetry(url, body, { signal: options.signal });
      const data = await res.json();
      if (data.error) {
        throw new Error(data.error.message || data.error.status || t("gemini.vertexError"));
      }
      if (!data.candidates || !data.candidates[0]) {
        throw new Error(t("gemini.err.27") + JSON.stringify(data));
      }
      return {
        text: data.candidates[0].content?.parts?.[0]?.text ?? "",
        usage: data.usageMetadata
      };
    }
    async function callVertexChat(history, systemPrompt, modelId, options = {}) {
      const key = requireVertexApiKey();
      if (!key) return null;
      const { projectId, location: location2 } = getVertexChatContext(options);
      if (!projectId) {
        throw new Error(t("gemini.err.29"));
      }
      const model = modelId || getDefaultModel("gemini");
      const url = (0, import_ai.buildVertexPublisherModelUrl)({
        projectId,
        location: location2,
        modelId: model,
        method: "generateContent",
        apiKey: key
      });
      const body = {
        contents: history,
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: {
          temperature: options.temperature || 0.8,
          maxOutputTokens: options.maxTokens || 8192
        }
      };
      applySafetySettings(body, options.safetyThreshold);
      const res = await fetchWithRetry(url, body, { signal: options.signal });
      const data = await res.json();
      if (data.error) {
        throw new Error(data.error.message || data.error.status || t("gemini.vertexError"));
      }
      if (!data.candidates || !data.candidates[0]?.content) {
        throw new Error(t("gemini.err.28"));
      }
      return {
        text: data.candidates[0].content?.parts?.[0]?.text ?? "",
        usage: data.usageMetadata
      };
    }
    async function callVertexChatStream(history, systemPrompt, modelId, options = {}) {
      const key = requireVertexApiKey();
      if (!key) return null;
      const { projectId, location: location2 } = getVertexChatContext(options);
      if (!projectId) {
        throw new Error(t("gemini.err.29"));
      }
      const model = modelId || getDefaultModel("gemini");
      const url = (0, import_ai.buildVertexPublisherModelUrl)({
        projectId,
        location: location2,
        modelId: model,
        method: "streamGenerateContent",
        apiKey: key
      });
      const body = {
        contents: history,
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: {
          temperature: options.temperature || 0.8,
          maxOutputTokens: options.maxTokens || 8192
        }
      };
      applySafetySettings(body, options.safetyThreshold);
      const fetchOpts = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      };
      if (options.signal) fetchOpts.signal = options.signal;
      const response = await fetch(url, fetchOpts);
      if (!response.ok) {
        let msg = `[HTTP ${response.status}]`;
        try {
          const e = await response.json();
          msg += " " + (e.error?.message || JSON.stringify(e));
        } catch (_) {
        }
        throw new Error(msg);
      }
      return {
        async *chunks() {
          const reader = response.body?.getReader();
          if (!reader) return;
          const decoder = new TextDecoder();
          let buffer = "";
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";
            for (const line of lines) {
              if (!line.startsWith("data: ")) continue;
              const jsonStr = line.slice(6).trim();
              if (!jsonStr || jsonStr === "[DONE]") continue;
              try {
                const parsed = JSON.parse(jsonStr);
                const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
                if (text) yield { text, usage: parsed.usageMetadata || null };
              } catch (_) {
              }
            }
          }
        }
      };
    }
    async function callGeminiImage(prompt2, modelId, options = {}) {
      const key = requireApiKey();
      if (!key) throw new Error(t("gemini.err.34"));
      const model = modelId || getDefaultModel("geminiImage");
      const url = (0, import_ai.buildAiStudioGenerateContentUrl)(model, key);
      const genConfig = {
        maxOutputTokens: 8192,
        responseModalities: ["TEXT", "IMAGE"]
      };
      if (options.aspectRatio) {
        genConfig.imageConfig = { aspectRatio: options.aspectRatio };
      }
      const parts = [{ text: prompt2 }];
      if (options.referenceImage) {
        let b64 = options.referenceImage;
        if (typeof b64 === "string" && b64.includes(",")) b64 = b64.split(",")[1];
        if (typeof b64 !== "string" || !b64.length) throw new Error(t("gemini.err.35"));
        parts.push({
          inlineData: {
            mimeType: options.referenceMimeType || "image/png",
            data: b64
          }
        });
      }
      const threshold = options.safetyThreshold || "BLOCK_ONLY_HIGH";
      const body = {
        contents: [{ parts }],
        generationConfig: genConfig,
        safetySettings: [
          { category: "HARM_CATEGORY_HARASSMENT", threshold },
          { category: "HARM_CATEGORY_HATE_SPEECH", threshold },
          { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold },
          { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold },
          { category: "HARM_CATEGORY_CIVIC_INTEGRITY", threshold }
        ]
      };
      const res = await fetchWithRetry(url, body, { signal: options.signal });
      const data = await res.json();
      recordApiCall({
        type: "geminiImage",
        url,
        method: "POST",
        requestBody: body,
        responseBody: data,
        status: res.status
      });
      if (data.error) {
        const msg = data.error.message || data.error.status || "API \uC624\uB958";
        throw new Error(msg);
      }
      if (data.candidates && data.candidates[0]?.finishReason === "SAFETY") {
        throw new Error(t("gemini.err.36"));
      }
      if (!data.candidates || data.candidates.length === 0) {
        throw new Error(t("gemini.err.37"));
      }
      const cand = data.candidates[0];
      if (!cand.content || !cand.content.parts?.length) {
        const reason = cand.finishReason || "content \uC5C6\uC74C";
        throw new Error(`\uC774\uBBF8\uC9C0 \uB370\uC774\uD130\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4. (finishReason: ${reason})`);
      }
      const imageData = cand.content.parts.find((p) => p.inlineData);
      if (!imageData?.inlineData) {
        const hasText = cand.content.parts.some((p) => p.text);
        throw new Error(hasText ? t("gemini.t38") : t("gemini.t39"));
      }
      return {
        dataUrl: `data:image/png;base64,${imageData.inlineData.data}`,
        usage: data.usageMetadata
      };
    }
    async function callVertexGeminiImage(prompt2, modelId, options = {}) {
      const key = requireVertexApiKey();
      if (!key) throw new Error(t("gemini.err.40"));
      const model = modelId || getDefaultModel("geminiImage");
      const projectId = (options.projectId || "").trim();
      if (!projectId) {
        throw new Error(t("gemini.err.41"));
      }
      const location2 = (options.location || import_ai.DEFAULT_VERTEX_LOCATION).trim() || import_ai.DEFAULT_VERTEX_LOCATION;
      const url = (0, import_ai.buildVertexPublisherModelUrl)({
        projectId,
        location: location2,
        modelId: model,
        method: "generateContent",
        apiKey: key
      });
      const genConfig = {
        maxOutputTokens: 8192,
        responseModalities: ["TEXT", "IMAGE"]
      };
      if (options.aspectRatio) {
        genConfig.imageConfig = { aspectRatio: options.aspectRatio };
      }
      const parts = [{ text: prompt2 }];
      if (options.referenceImage) {
        let b64 = options.referenceImage;
        if (typeof b64 === "string" && b64.includes(",")) b64 = b64.split(",")[1];
        if (typeof b64 !== "string" || !b64.length) throw new Error(t("gemini.err.35"));
        parts.push({
          inlineData: {
            mimeType: options.referenceMimeType || "image/png",
            data: b64
          }
        });
      }
      const threshold = options.safetyThreshold || "BLOCK_ONLY_HIGH";
      const body = {
        contents: [{ parts }],
        generationConfig: genConfig,
        safetySettings: [
          { category: "HARM_CATEGORY_HARASSMENT", threshold },
          { category: "HARM_CATEGORY_HATE_SPEECH", threshold },
          { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold },
          { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold },
          { category: "HARM_CATEGORY_CIVIC_INTEGRITY", threshold }
        ]
      };
      const res = await fetchWithRetry(url, body, { signal: options.signal });
      const data = await res.json();
      recordApiCall({
        type: "vertexGeminiImage",
        url,
        method: "POST",
        requestBody: body,
        responseBody: data,
        status: res.status
      });
      if (data.error) {
        const msg = data.error.message || data.error.status || "API \uC624\uB958";
        throw new Error(msg);
      }
      if (data.candidates && data.candidates[0]?.finishReason === "SAFETY") {
        throw new Error(t("gemini.err.36"));
      }
      if (!data.candidates || data.candidates.length === 0) {
        throw new Error(t("gemini.err.37"));
      }
      const cand = data.candidates[0];
      if (!cand.content || !cand.content.parts?.length) {
        const reason = cand.finishReason || "content \uC5C6\uC74C";
        throw new Error(`\uC774\uBBF8\uC9C0 \uB370\uC774\uD130\uAC00 \uC5C6\uC2B5\uB2C8\uB2E4. (finishReason: ${reason})`);
      }
      const imageData = cand.content.parts.find((p) => p.inlineData);
      if (!imageData?.inlineData) {
        const hasText = cand.content.parts.some((p) => p.text);
        throw new Error(hasText ? t("gemini.t38") : t("gemini.t39"));
      }
      return {
        dataUrl: `data:image/png;base64,${imageData.inlineData.data}`,
        usage: data.usageMetadata || null
      };
    }
    async function callImagen(prompt2, modelId, count = 1, options = {}) {
      const key = requireApiKey();
      if (!key) throw new Error(t("gemini.err.34"));
      const model = modelId || getDefaultModel("imagen");
      const url = (0, import_ai.buildAiStudioPredictUrl)(model, key);
      const params = { sampleCount: count };
      if (options.aspectRatio) params.aspectRatio = options.aspectRatio;
      if (options.safetyFilterLevel) params.safetyFilterLevel = options.safetyFilterLevel;
      if (options.personGeneration) params.personGeneration = options.personGeneration;
      const instance = { prompt: prompt2 };
      if (options.negativePrompt) instance.negativePrompt = options.negativePrompt;
      const body = { instances: [instance], parameters: params };
      const res = await fetchWithRetry(url, body, { signal: options.signal });
      const data = await res.json();
      recordApiCall({
        type: "imagen",
        url,
        method: "POST",
        requestBody: body,
        responseBody: data,
        status: res.status
      });
      if (!data.predictions || data.predictions.length === 0) {
        throw new Error(t("gemini.err.46"));
      }
      return data.predictions.map((p) => {
        const pred = p;
        if (!pred.bytesBase64Encoded) throw new Error(t("gemini.err.47"));
        return `data:image/png;base64,${pred.bytesBase64Encoded}`;
      });
    }
    function extractImagenPredictionBase64(p) {
      if (!p) return null;
      if (p.bytesBase64Encoded) return p.bytesBase64Encoded;
      const fields = p.structValue?.fields;
      const b64 = fields?.bytesBase64Encoded?.stringValue;
      return b64 || null;
    }
    async function callVertexImagen(prompt2, modelId, count = 1, options = {}) {
      const key = requireVertexApiKey();
      if (!key) throw new Error(t("gemini.err.40"));
      const projectId = (options.projectId || "").trim();
      if (!projectId) {
        throw new Error(t("gemini.err.49"));
      }
      const location2 = (options.location || import_ai.DEFAULT_VERTEX_LOCATION).trim() || import_ai.DEFAULT_VERTEX_LOCATION;
      const model = modelId || getDefaultModel("imagen");
      const url = (0, import_ai.buildVertexPublisherModelUrl)({
        projectId,
        location: location2,
        modelId: model,
        method: "predict",
        apiKey: key
      });
      const params = { sampleCount: count };
      if (options.aspectRatio) params.aspectRatio = options.aspectRatio;
      if (options.safetyFilterLevel) params.safetyFilterLevel = options.safetyFilterLevel;
      if (options.personGeneration) params.personGeneration = options.personGeneration;
      const instance = { prompt: prompt2 };
      if (options.negativePrompt) instance.negativePrompt = options.negativePrompt;
      const body = { instances: [instance], parameters: params };
      const res = await fetchWithRetry(url, body, { signal: options.signal });
      const data = await res.json();
      recordApiCall({
        type: "vertexImagen",
        url,
        method: "POST",
        requestBody: body,
        responseBody: data,
        status: res.status
      });
      if (data.error) {
        const msg = data.error.message || data.error.status || "API \uC624\uB958";
        throw new Error(msg);
      }
      if (!data.predictions || data.predictions.length === 0) {
        throw new Error(t("gemini.err.46"));
      }
      return data.predictions.map((p) => {
        const b64 = extractImagenPredictionBase64(p);
        if (!b64) throw new Error(t("gemini.err.51"));
        return `data:image/png;base64,${b64}`;
      });
    }
    function buildApiKeyUI(idPrefix) {
      const store2 = getKeyStore();
      const profiles = store2.profiles || [];
      const activeId = store2.activeId;
      const html = `
            <div class="field-group">
                <label class="field-label">${esc(t("gemini.t02"))}</label>
                <div id="${idPrefix}ApiProfileList" style="display:flex;flex-direction:column;gap:6px;margin-bottom:8px;"></div>
                <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
                    <button type="button" class="btn btn-ghost" id="${idPrefix}ApiAdd" style="font-size:var(--font-size-xs);padding:4px 10px;">${esc(t("gemini.btn.idPrefixApiAdd"))}</button>
                    <span style="font-size:var(--font-size-2xs);color:var(--text-tertiary);">${esc(t("gemini.t03"))}</span>
                </div>
                <div style="font-size:var(--font-size-2xs);margin-top:4px;color:var(--text-tertiary);">
                    ${esc(t("gemini.t04"))} <a href="${import_ai.DOC_URL_AI_STUDIO_API_KEY}" target="_blank" rel="noopener" style="color:var(--accent-ink);">${esc(t("gemini.t05"))}</a>
                </div>
                <div style="font-size:var(--font-size-2xs);margin-top:4px;color:var(--warning);">
                    ${esc(t("gemini.t06"))}
                </div>
            </div>
            <div class="field-group">
                <label class="field-label">${esc(t("gemini.t07"))}</label>
                <p style="font-size:var(--font-size-2xs);color:var(--text-tertiary);margin:0 0 8px 0;">
                    ${esc(t("gemini.t08"))} <strong>${esc(t("gemini.t09"))}</strong>${esc(t("gemini.t10"))} <code>AIza</code>${esc(t("gemini.t11"))}
                </p>
                <div id="${idPrefix}VertexKeyRow" style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px;border:1px solid var(--border);border-radius:var(--radius-md);margin-bottom:8px;">
                    <span id="${idPrefix}VertexKeyStatus" style="font-size:var(--font-size-2xs);flex:1;min-width:120px;"></span>
                    <button type="button" class="btn btn-ghost" id="${idPrefix}VertexKeyEdit" style="font-size:var(--font-size-2xs);padding:3px 10px;">${esc(t("gemini.btn.idPrefixVertexKeyEdit"))}</button>
                    <button type="button" class="btn btn-ghost" id="${idPrefix}VertexKeyClear" style="font-size:var(--font-size-2xs);padding:3px 10px;color:var(--error);">${esc(t("gemini.btn.idPrefixVertexKeyClear"))}</button>
                </div>
                <div style="font-size:var(--font-size-2xs);color:var(--text-tertiary);">
                    ${esc(t("gemini.t12"))} <a href="${import_ai.DOC_URL_VERTEX_API_KEYS}" target="_blank" rel="noopener" style="color:var(--accent-ink);">${esc(t("gemini.t13"))}</a>
                </div>
                <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
                    <div>
                        <label class="field-label" for="${idPrefix}VertexProjectId" style="font-size:var(--font-size-xs);">${esc(t("gemini.label.idPrefixVertexProjectId"))}</label>
                        <input type="text" id="${idPrefix}VertexProjectId" class="settings-control" style="width:100%;box-sizing:border-box;" placeholder="my-gcp-project-id" autocomplete="off">
                    </div>
                    <div>
                        <label class="field-label" for="${idPrefix}VertexLocation" style="font-size:var(--font-size-xs);">${esc(t("gemini.label.idPrefixVertexLocation"))}</label>
                        <input type="text" id="${idPrefix}VertexLocation" class="settings-control" style="width:100%;box-sizing:border-box;" placeholder="${import_ai.DEFAULT_VERTEX_LOCATION}" autocomplete="off">
                    </div>
                </div>
                <p style="font-size:var(--font-size-2xs);color:var(--text-tertiary);margin:8px 0 0 0;line-height:1.4;">
                    ${esc(t("gemini.t14"))}
                </p>
            </div>`;
      return {
        html,
        init(container) {
          const root = container || document;
          const listEl = root.querySelector(`#${idPrefix}ApiProfileList`);
          const addBtn = root.querySelector(`#${idPrefix}ApiAdd`);
          const vertexStatusEl = root.querySelector(`#${idPrefix}VertexKeyStatus`);
          const vertexEditBtn = root.querySelector(`#${idPrefix}VertexKeyEdit`);
          const vertexClearBtn = root.querySelector(`#${idPrefix}VertexKeyClear`);
          const vertexProjectEl = root.querySelector(`#${idPrefix}VertexProjectId`);
          const vertexLocationEl = root.querySelector(`#${idPrefix}VertexLocation`);
          const VERTEX_PREF_PROJECT = "ig_vertex_project_id";
          const VERTEX_PREF_LOCATION = "ig_vertex_location";
          function syncVertexContextInputs() {
            if (vertexProjectEl instanceof HTMLInputElement) {
              const v = Toolbox.getPref?.(VERTEX_PREF_PROJECT, "") || "";
              vertexProjectEl.value = typeof v === "string" ? v : "";
            }
            if (vertexLocationEl instanceof HTMLInputElement) {
              const v = Toolbox.getPref?.(VERTEX_PREF_LOCATION, "") || import_ai.DEFAULT_VERTEX_LOCATION;
              vertexLocationEl.value = typeof v === "string" && v.trim() ? v.trim() : import_ai.DEFAULT_VERTEX_LOCATION;
            }
          }
          function renderVertexRow() {
            if (!vertexStatusEl) return;
            const has = !!getVertexApiKey();
            vertexStatusEl.textContent = has ? t("gemini.t52") : t("gemini.t53");
            vertexStatusEl.style.color = has ? "var(--success)" : "var(--text-tertiary)";
          }
          function render() {
            const store3 = getKeyStore();
            const profiles2 = store3.profiles || [];
            const activeId2 = store3.activeId;
            if (!listEl) return;
            listEl.innerHTML = profiles2.map((p) => {
              const hasKey = !!p.key;
              return `
                            <div class="api-prof-row" data-id="${p.id}" style="display:flex;align-items:center;gap:6px;padding:4px 6px;border:1px solid var(--border);border-radius:var(--radius-md);background:${p.id === activeId2 ? "var(--accent-subtle)" : "transparent"};">
                                <input type="text" class="api-prof-name" value="${Toolbox.escapeHtml(p.name || "")}" placeholder="${esc(t("gemini.t01"))}" style="flex:1;min-width:80px;font-size:var(--font-size-xs);padding:4px 6px;border-radius:var(--radius-sm);border:1px solid var(--border);background:var(--bg-primary);color:var(--text-primary);">
                                <span class="api-prof-status" style="font-size:var(--font-size-2xs);color:${hasKey ? "var(--success)" : "var(--text-tertiary)"};">${hasKey ? t("gemini.t52") : t("gemini.t53")}</span>
                                <button type="button" class="btn btn-ghost api-prof-active" data-role="active" style="font-size:var(--font-size-2xs);padding:3px 8px;${p.id === activeId2 ? "color:var(--accent-ink);" : ""}">${p.id === activeId2 ? t("gemini.t54") : t("gemini.t55")}</button>
                                <button type="button" class="btn btn-ghost api-prof-edit" data-role="edit" style="font-size:var(--font-size-2xs);padding:3px 8px;">${esc(t("gemini.btn.idPrefixVertexKeyEdit"))}</button>
                                <button type="button" class="btn btn-ghost api-prof-del" data-role="delete" style="font-size:var(--font-size-2xs);padding:3px 8px;color:var(--error);">${esc(t("gemini.btn.idPrefixVertexKeyClear"))}</button>
                            </div>`;
            }).join("");
          }
          render();
          renderVertexRow();
          syncVertexContextInputs();
          if (vertexProjectEl instanceof HTMLInputElement) {
            vertexProjectEl.addEventListener("change", () => {
              Toolbox.setPref(VERTEX_PREF_PROJECT, vertexProjectEl.value.trim());
              window.dispatchEvent(new CustomEvent("vertex-context-changed"));
            });
          }
          if (vertexLocationEl instanceof HTMLInputElement) {
            vertexLocationEl.addEventListener("change", () => {
              const loc = vertexLocationEl.value.trim() || import_ai.DEFAULT_VERTEX_LOCATION;
              Toolbox.setPref(VERTEX_PREF_LOCATION, loc);
              window.dispatchEvent(new CustomEvent("vertex-context-changed"));
            });
          }
          if (vertexEditBtn) {
            vertexEditBtn.addEventListener("click", () => {
              const current2 = getVertexApiKey();
              const val = prompt(
                t("gemini.t56"),
                current2 ? "----------" : ""
              );
              if (val === null) return;
              const trimmed = val.trim();
              if (!trimmed || trimmed === "----------") {
                if (!current2) return;
                setVertexApiKey("");
                Toolbox.showToast(t("gemini.t57"));
                renderVertexRow();
                return;
              }
              setVertexApiKey(trimmed);
              Toolbox.showToast(t("gemini.t58"));
              renderVertexRow();
            });
          }
          if (vertexClearBtn) {
            vertexClearBtn.addEventListener("click", () => {
              if (!getVertexApiKey()) return;
              if (!confirm(t("gemini.t59"))) return;
              setVertexApiKey("");
              Toolbox.showToast(t("gemini.t57"));
              renderVertexRow();
            });
          }
          if (addBtn) {
            addBtn.addEventListener("click", () => {
              const store3 = getKeyStore();
              const profiles2 = store3.profiles || [];
              const newId = "profile_" + Date.now();
              const newName = t("gemini.t60") + (profiles2.length + 1);
              profiles2.push({ id: newId, name: newName, key: "" });
              store3.profiles = profiles2;
              store3.activeId = newId;
              saveKeyStore(store3);
              window.dispatchEvent(new CustomEvent("gemini-active-profile-changed"));
              render();
            });
          }
          if (listEl) {
            listEl.addEventListener("input", (e) => {
              const target = e.target;
              if (!(target instanceof HTMLInputElement) || !target.classList.contains("api-prof-name")) return;
              const row = target.closest(".api-prof-row");
              const id = row?.getAttribute("data-id");
              if (!id) return;
              const store3 = getKeyStore();
              const idx = (store3.profiles || []).findIndex((p) => p.id === id);
              if (idx >= 0) {
                store3.profiles[idx].name = target.value.trim() || "\uD504\uB85C\uD544";
                saveKeyStore(store3);
              }
            });
            listEl.addEventListener("click", (e) => {
              const target = e.target;
              if (!(target instanceof Element)) return;
              const btn = target.closest("button");
              if (!btn) return;
              const role = btn.getAttribute("data-role");
              const row = btn.closest(".api-prof-row");
              const id = row?.getAttribute("data-id");
              if (!id) return;
              const store3 = getKeyStore();
              const profiles2 = store3.profiles || [];
              const idx = profiles2.findIndex((p) => p.id === id);
              if (idx < 0) return;
              if (role === "active") {
                store3.activeId = id;
                saveKeyStore(store3);
                window.dispatchEvent(new CustomEvent("gemini-active-profile-changed"));
                Toolbox.showToast(t("gemini.t61"));
                render();
              } else if (role === "edit") {
                const current2 = profiles2[idx];
                const val = prompt(t("gemini.t62"), current2.key ? "----------" : "");
                if (val === null) return;
                const trimmed = val.trim();
                if (!trimmed || trimmed === "----------") {
                  profiles2[idx].key = "";
                  saveKeyStore(store3);
                  Toolbox.showToast(t("gemini.t63"));
                  render();
                  return;
                }
                if (!trimmed.startsWith("AIza")) {
                  Toolbox.showToast(t("gemini.t64"), "error");
                  return;
                }
                profiles2[idx].key = trimmed;
                saveKeyStore(store3);
                Toolbox.showToast(t("gemini.t65"));
                render();
              } else if (role === "delete") {
                if (profiles2.length === 1) {
                  Toolbox.showToast(t("gemini.t66"), "error");
                  return;
                }
                if (!confirm(t("gemini.t67"))) return;
                profiles2.splice(idx, 1);
                if (store3.activeId === id) {
                  store3.activeId = profiles2[0]?.id || "";
                  window.dispatchEvent(new CustomEvent("gemini-active-profile-changed"));
                }
                store3.profiles = profiles2;
                saveKeyStore(store3);
                Toolbox.showToast(t("gemini.t68"));
                render();
              }
            });
          }
        }
      };
    }
    async function enhancePrompt(originalPrompt) {
      const systemPrompt = `You are a prompt enhancement expert for AI image generation.
Improve the given prompt to produce higher quality, more detailed, and more visually striking images.
Keep the same subject and intent, but add details about lighting, composition, art style, colors, and atmosphere.
Reply ONLY with the enhanced prompt in English, nothing else. Do not add any explanation.`;
      const result = await callText(originalPrompt, systemPrompt, void 0);
      if (!result) throw new Error(t("gemini.err.69"));
      return result.text.trim();
    }
    return {
      MODELS: import_ai.MODEL_CATALOG,
      GEMINI_SAFETY_LEVELS: import_ai.GEMINI_SAFETY_LEVELS,
      DEFAULT_GEMINI_SAFETY_THRESHOLD: import_ai.DEFAULT_GEMINI_SAFETY_THRESHOLD,
      getApiKey,
      setApiKey,
      getProfiles,
      getActiveProfileId,
      setActiveProfileId,
      getActiveProfileName,
      requireApiKey,
      getVertexApiKey,
      setVertexApiKey,
      requireVertexApiKey,
      getDefaultModel,
      fetchWithRetry,
      callText,
      callChat,
      callChatStream,
      callVertexText,
      callVertexChat,
      callVertexChatStream,
      callGeminiImage,
      callImagen,
      callVertexImagen,
      callVertexGeminiImage,
      getApiHistory,
      clearApiHistory,
      buildApiKeyUI,
      enhancePrompt
    };
  })();
  var ImageDB = /* @__PURE__ */ (() => {
    const DB_NAME = "toolbox_imagegen";
    const STORE_NAME = "images";
    const DB_VERSION = 1;
    function open() {
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store2 = db.createObjectStore(STORE_NAME, { keyPath: "id" });
            store2.createIndex("timestamp", "timestamp", { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    function notify(action, detail) {
      window.dispatchEvent(new CustomEvent("imagedb-change", { detail: { action, ...detail } }));
    }
    async function save(item) {
      const db = await open();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).put(item);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        notify("save", { id: item.id });
      } finally {
        db.close();
      }
    }
    async function getAll() {
      const db = await open();
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readonly");
          const req = tx.objectStore(STORE_NAME).index("timestamp").getAll();
          req.onsuccess = () => resolve(req.result.reverse());
          req.onerror = () => reject(req.error);
        });
      } finally {
        db.close();
      }
    }
    async function remove(id) {
      const db = await open();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        notify("remove", { id });
      } finally {
        db.close();
      }
    }
    async function clear() {
      const db = await open();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readwrite");
          tx.objectStore(STORE_NAME).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        notify("clear");
      } finally {
        db.close();
      }
    }
    return { save, getAll, remove, clear };
  })();
  Object.assign(window, { Gemini, ImageDB });
})();
