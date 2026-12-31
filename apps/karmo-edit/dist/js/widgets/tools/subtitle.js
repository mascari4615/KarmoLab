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

  // src/lib/videosum.ts
  function parseTime(s) {
    const m = String(s ?? "").trim().match(/(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/);
    if (!m) return NaN;
    return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, "0")) / 1e3;
  }
  function parseCues(text) {
    const cues = [];
    const blocks = String(text ?? "").replace(/\r/g, "").replace(/^WEBVTT.*?\n/s, "").split(/\n{2,}/);
    for (const b of blocks) {
      const lines = b.split("\n").filter((l) => l.trim() !== "");
      const at = lines.findIndex((l) => l.includes("-->"));
      if (at < 0) continue;
      const [a, z] = lines[at].split("-->");
      const start = parseTime(a);
      const end = parseTime(z);
      if (Number.isNaN(start) || Number.isNaN(end)) continue;
      cues.push({ start, end, text: lines.slice(at + 1).join("\n").trim() });
    }
    return cues;
  }
  function clock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor(s % 3600 / 60);
    const ss = s % 60;
    const p = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${p(m)}:${p(ss)}` : `${m}:${p(ss)}`;
  }
  function plainText(cues) {
    const out = [];
    for (const c of cues) {
      const line = c.text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      if (line === "") continue;
      if (out.length > 0 && (out[out.length - 1] === line || line.startsWith(out[out.length - 1]))) {
        out[out.length - 1] = line;
        continue;
      }
      out.push(line);
    }
    return out.join(" ");
  }
  var STOP = /* @__PURE__ */ new Set([
    "the",
    "a",
    "an",
    "and",
    "or",
    "of",
    "to",
    "in",
    "is",
    "are",
    "that",
    "this",
    "it",
    "you",
    "we",
    "so",
    "but",
    "for",
    "on",
    "with",
    "as",
    "be",
    "not",
    "have",
    "has",
    "do",
    "does",
    "just",
    "like",
    "okay",
    "right",
    "yeah",
    "um",
    "uh",
    "gonna",
    "really",
    "\uADF8\uB9AC\uACE0",
    "\uADF8\uB798\uC11C",
    "\uADFC\uB370",
    "\uC774\uC81C",
    "\uC800\uB294",
    "\uC6B0\uB9AC",
    "\uAC70\uAE30",
    "\uADF8\uAC70",
    "\uC774\uAC70",
    "\uC788\uB294",
    "\uD558\uB294",
    "\uD574\uC11C"
  ]);
  var words = (s) => s.toLowerCase().split(/[^a-z0-9가-힣]+/).filter((w) => w.length > 1 && !STOP.has(w));
  function chapters(cues, targetSec = 300) {
    if (cues.length === 0) return [];
    const total = cues[cues.length - 1].end - cues[0].start;
    const size = total <= targetSec ? Math.max(60, total / 3) : targetSec;
    const out = [];
    let bucket = [];
    let from = cues[0].start;
    let prevEnd = cues[0].start;
    for (const cue of cues) {
      const long = cue.start - from >= size;
      const gap = cue.start - prevEnd >= 3;
      if (bucket.length > 0 && (long && gap || cue.start - from >= size * 1.6)) {
        out.push({ start: from, end: prevEnd, label: labelOf(bucket), cues: bucket });
        bucket = [];
        from = cue.start;
      }
      bucket.push(cue);
      prevEnd = cue.end;
    }
    if (bucket.length > 0) out.push({ start: from, end: prevEnd, label: labelOf(bucket), cues: bucket });
    return out;
  }
  function labelOf(cues) {
    const freq = /* @__PURE__ */ new Map();
    for (const c of cues) for (const w of words(c.text)) freq.set(w, (freq.get(w) ?? 0) + 1);
    let best = "";
    let bestScore = -1;
    for (const c of cues) {
      const line = c.text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      const w = words(line);
      if (w.length < 3) continue;
      const uniq = new Set(w);
      let score = 0;
      for (const word of uniq) score += freq.get(word) ?? 0;
      score /= Math.sqrt(w.length);
      if (score > bestScore) {
        bestScore = score;
        best = line;
      }
    }
    return best.slice(0, 120);
  }
  function outline(cues, targetSec = 300) {
    if (cues.length === 0) return null;
    return {
      duration: cues[cues.length - 1].end - cues[0].start,
      chapters: chapters(cues, targetSec),
      chars: plainText(cues).length
    };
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

  // src/widgets/tools/subtitle.ts
  var parse = parseCues;
  function fmt(sec, vtt) {
    const s = Math.max(0, sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor(s % 3600 / 60);
    const ss = Math.floor(s % 60);
    const ms = Math.round((s - Math.floor(s)) * 1e3);
    const p = (n, w = 2) => String(n).padStart(w, "0");
    return `${p(h)}:${p(m)}:${p(ss)}${vtt ? "." : ","}${p(ms, 3)}`;
  }
  function build(cues, vtt) {
    const body = cues.map((c, i) => `${vtt ? "" : i + 1 + "\n"}${fmt(c.start, vtt)} --> ${fmt(c.end, vtt)}
${c.text}`).join("\n\n");
    return (vtt ? "WEBVTT\n\n" : "") + body + "\n";
  }
  function setup({ root: container, $, say, publish, open }) {
    const input = $("#sbIn");
    const out = $("#sbOut");
    const stats = $("#sbStats");
    const compare = $("#sbCompare");
    let outFmt = "srt";
    let baseName = t("subtitle.file.base");
    function run() {
      const cues = parse(input.value);
      if (!cues.length) {
        out.value = "";
        stats.innerHTML = "";
        compare.innerHTML = "";
        publish(null);
        say(
          t(input.value.trim() ? "subtitle.err.noCues" : "subtitle.say.paste"),
          input.value.trim() ? "error" : ""
        );
        return;
      }
      const shift = parseInt($("#sbShift").value, 10) / 10;
      const rate = parseFloat($("#sbRate").value);
      const moved = cues.map((c) => ({ ...c, start: c.start * rate + shift, end: c.end * rate + shift }));
      out.value = build(moved, outFmt === "vtt");
      open();
      const clipped = moved.filter((c) => c.start < 0).length;
      stats.innerHTML = statCell(t("subtitle.stat.lines"), t("subtitle.value.lines", { n: cues.length }), true) + statCell(
        t("subtitle.stat.shift"),
        (shift >= 0 ? "+" : "") + t("subtitle.value.sec", { n: shift.toFixed(1) })
      ) + statCell(t("subtitle.stat.format"), outFmt.toUpperCase());
      const row = (k, a, b) => `<div class="tool-list-row"><span class="tool-list-key">${k}</span><span class="tool-list-val">${fmt(a, false)} \u2192 ${fmt(b, false)}</span></div>`;
      compare.innerHTML = row(t("subtitle.row.first"), cues[0].start, moved[0].start) + row(t("subtitle.row.last"), cues[cues.length - 1].start, moved[moved.length - 1].start);
      if (clipped) say(t("subtitle.say.clipped", { n: clipped }), "error");
      else say(t("subtitle.say.done", { n: cues.length }), "ok");
      Toolbox.trackUse?.("subtitle");
      const name = `${baseName}.${outFmt}`;
      publish({
        blob: new Blob([out.value], { type: "text/plain;charset=utf-8" }),
        name,
        savedMessage: t("subtitle.say.saved", { name })
      });
    }
    async function load(files) {
      const f = files[0];
      baseName = (f.name || t("subtitle.file.base")).replace(/\.[^.]+$/, "");
      const text = await f.text();
      input.value = text;
      if (/^WEBVTT/.test(text.trim())) {
        outFmt = "vtt";
        container.querySelectorAll("[data-out]").forEach((c) => c.classList.toggle("active", c.dataset.out === "vtt"));
      }
      run();
      return parse(text).length > 0;
    }
    input.addEventListener("input", run);
    $("#sbShift").addEventListener("input", () => {
      $("#sbShiftVal").textContent = t("subtitle.value.sec", {
        n: (parseInt($("#sbShift").value, 10) / 10).toFixed(1)
      });
      run();
    });
    $("#sbRate").addEventListener("change", run);
    container.querySelectorAll("[data-out]").forEach((chip) => {
      chip.onclick = () => {
        container.querySelectorAll("[data-out]").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        outFmt = chip.dataset.out || "srt";
        run();
      };
    });
    $("#sbCopy").onclick = () => {
      void Toolbox.copyText?.(out.value, { message: t("subtitle.copy.done") });
    };
    run();
    return { load };
  }
  function drawSum(container) {
    container.innerHTML = `
    <div class="tool-drop" id="svDrop">
      <input type="file" id="svFile" accept=".srt,.vtt,text/plain" hidden>
      <span>${escapeHtml(t("subtitle.sum.drop"))}</span>
    </div>
    <div class="tool-section field-group">
      <label class="field-label" for="svIn">${escapeHtml(t("subtitle.sum.label"))}</label>
      <textarea id="svIn" name="captions" class="mono-input" style="min-height:140px;" placeholder="00:00:00,000 --> 00:00:04,000"></textarea>
    </div>
    <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin:10px 0 var(--space-lg);">
      <label class="tool-sublabel" for="svEvery">${escapeHtml(t("subtitle.sum.every"))}</label>
      <select id="svEvery" name="every">
        <option value="120">2</option>
        <option value="300" selected>5</option>
        <option value="600">10</option>
      </select>
      <button class="btn btn-ghost" id="svCopy">${escapeHtml(t("subtitle.sum.copy"))}</button>
      <button class="btn btn-ghost" id="svText">${escapeHtml(t("subtitle.sum.text"))}</button>
    </div>
    <div class="tool-display" id="svMeta">. </div>
    <div class="tool-list" id="svOut"></div>
    <div class="tool-status" id="svStatus">${escapeHtml(t("subtitle.sum.idle"))}</div>
  `;
    const $ = (sel) => container.querySelector(sel);
    const input = $("#svIn");
    const every = $("#svEvery");
    const out = $("#svOut");
    const meta = $("#svMeta");
    const say = statusLine($("#svStatus"));
    let lines = [];
    function render() {
      const cues = parse(input.value);
      if (cues.length === 0) {
        out.innerHTML = "";
        meta.textContent = ". ";
        lines = [];
        say(input.value.trim() ? t("subtitle.err.noCues") : t("subtitle.sum.idle"), input.value.trim() ? "error" : "");
        return;
      }
      const o = outline(cues, parseInt(every.value, 10));
      if (o === null) return;
      lines = o.chapters.map((c) => `${clock(c.start)} ${c.label}`);
      out.innerHTML = o.chapters.map(
        (c) => `<div class="tool-list-row"><span class="tool-list-key">${escapeHtml(clock(c.start))}</span><span class="tool-list-val">${escapeHtml(c.label || t("subtitle.sum.noLabel"))}</span></div>`
      ).join("");
      meta.textContent = t("subtitle.sum.meta", {
        n: String(o.chapters.length),
        len: clock(o.duration),
        chars: o.chars.toLocaleString()
      });
      say(t("subtitle.sum.done", { n: String(o.chapters.length) }), "ok");
    }
    input.addEventListener("input", render);
    every.addEventListener("change", render);
    wireDrop({
      drop: $("#svDrop"),
      input: $("#svFile"),
      scope: container,
      onFiles: (files) => void files[0].text().then((text) => {
        input.value = text;
        render();
      })
    });
    $("#svCopy").onclick = () => {
      if (lines.length === 0) return;
      void Toolbox.copyText?.(lines.join(String.fromCharCode(10)), { message: t("subtitle.sum.copied") });
    };
    $("#svText").onclick = () => {
      const cues = parse(input.value);
      if (cues.length === 0) return;
      void Toolbox.copyText?.(plainText(cues), { message: t("subtitle.sum.copiedText") });
    };
    render();
  }
  defineTool({
    id: "subtitle",
    namespace: "subtitle",
    tabLabel: () => t("subtitle.tab", void 0, "\uC790\uB9C9"),
    ids: { drop: "sbDrop", file: "sbFile", status: "sbStatus", save: "sbSave" },
    accept: ".srt,.vtt,text/plain",
    live: true,
    dropLabel: () => t("subtitle.drop"),
    dropHint: () => t("subtitle.status.idle"),
    saveLabel: () => t("subtitle.btn.save"),
    receive: () => `
    <div class="field-group">
    <label class="field-label" for="sbIn">${escapeHtml(t("subtitle.label.in"))}</label>
    <textarea class="full" id="sbIn" rows="7" spellcheck="false" placeholder="${escapeHtml(t("subtitle.ph.in")).replace(/\n/g, "&#10;")}"></textarea>
    </div>`,
    body: () => `
    <div class="field-group">
    <div class="tool-grid-2">
      <div>
        <div class="tool-sublabel">${escapeHtml(t("subtitle.label.shift"))} <span id="sbShiftVal" class="range-value">${escapeHtml(
      t("subtitle.value.sec", { n: "0" })
    )}</span></div>
        <input type="range" id="sbShift" aria-label="${escapeHtml(t("subtitle.label.shift"))}" min="-100" max="100" value="0">
      </div>
      <div>
        <div class="tool-sublabel">${escapeHtml(t("subtitle.label.rate"))}</div>
        <select id="sbRate" aria-label="${escapeHtml(t("subtitle.aria.rate"))}">
          <option value="1">${escapeHtml(t("subtitle.rate.none"))}</option>
          <option value="1.0427">23.976 \u2192 25 (\uBE68\uB77C\uC9D0)</option>
          <option value="0.959">25 \u2192 23.976 (\uB290\uB824\uC9D0)</option>
          <option value="1.0010">23.976 \u2192 24</option>
          <option value="0.999">24 \u2192 23.976</option>
        </select>
      </div>
    </div>
    <div class="tool-chips">
      <button type="button" class="tool-chip active" data-out="srt">${escapeHtml(t("subtitle.out.srt"))}</button>
      <button type="button" class="tool-chip" data-out="vtt">${escapeHtml(t("subtitle.out.vtt"))}</button>
    </div>
    </div>
    <div class="cc-stats" id="sbStats"></div>
    <div class="tool-list" id="sbCompare"></div>`,
    result: () => `
    <div class="field-group">
    <label class="field-label" for="sbOut">${escapeHtml(t("subtitle.label.out"))}</label>
    <textarea class="full" id="sbOut" rows="8" spellcheck="false" readonly></textarea>
    </div>`,
    resultActions: () => `<button class="btn btn-ghost" id="sbCopy">${escapeHtml(t("subtitle.btn.copy"))}</button>`,
    extraTabs: [{ id: "sum", label: () => t("subtitle.tab.sum", void 0, "\uC904\uC774\uAE30"), build: drawSum }],
    setup
  });
})();
