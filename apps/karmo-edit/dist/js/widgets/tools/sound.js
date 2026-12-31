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

  // ../karmolab/src/widgets/tools/shared/audio-rate.ts
  var ascii = (b, at, s) => {
    for (let i = 0; i < s.length; i++) if (b[at + i] !== s.charCodeAt(i)) return false;
    return true;
  };
  var u32le = (b, at) => b[at] | b[at + 1] << 8 | b[at + 2] << 16 | b[at + 3] << 24;
  function find(b, s, limit) {
    const end = Math.min(b.length - s.length, limit);
    for (let i = 0; i <= end; i++) if (ascii(b, i, s)) return i;
    return -1;
  }
  var MP3_RATES = {
    3: [44100, 48e3, 32e3],
    // MPEG-1
    2: [22050, 24e3, 16e3],
    // MPEG-2
    0: [11025, 12e3, 8e3]
    // MPEG-2.5
  };
  function sniffSampleRate(input) {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (b.length < 16) return null;
    if (ascii(b, 0, "RIFF") && ascii(b, 8, "WAVE")) {
      let at = 12;
      while (at + 8 <= b.length) {
        const size = u32le(b, at + 4);
        if (ascii(b, at, "fmt ")) return u32le(b, at + 12) || null;
        at += 8 + size + (size & 1);
      }
      return null;
    }
    if (ascii(b, 0, "fLaC") && b.length > 21) {
      const s = 8;
      return b[s + 10] << 12 | b[s + 11] << 4 | b[s + 12] >> 4 || null;
    }
    if (ascii(b, 0, "OggS")) {
      const opus = find(b, "OpusHead", 4096);
      if (opus >= 0) return u32le(b, opus + 12) || null;
      const vorbis = find(b, "vorbis", 4096);
      if (vorbis >= 0) return u32le(b, vorbis + 11) || null;
      return null;
    }
    if (ascii(b, 4, "ftyp")) {
      const at = find(b, "mp4a", 1 << 20);
      if (at >= 0 && at + 34 <= b.length) return b[at + 24] << 8 | b[at + 25] || null;
      return null;
    }
    {
      let at = 0;
      if (ascii(b, 0, "ID3") && b.length > 10) {
        at = 10 + (b[6] << 21 | b[7] << 14 | b[8] << 7 | b[9]);
      }
      const end = Math.min(b.length - 4, at + (1 << 16));
      for (let i = at; i <= end; i++) {
        if (b[i] !== 255 || (b[i + 1] & 224) !== 224) continue;
        const ver = b[i + 1] >> 3 & 3;
        const idx = b[i + 2] >> 2 & 3;
        const table = MP3_RATES[ver];
        if (table && idx < 3) return table[idx];
      }
    }
    return null;
  }

  // ../karmolab/src/widgets/tools/shared/media.ts
  function fileSize(n) {
    if (n >= 1048576) return `${(n / 1048576).toFixed(2)}MB`;
    if (n >= 1024) return `${(n / 1024).toFixed(0)}KB`;
    return `${n}B`;
  }
  function mmss(sec) {
    const s = Number.isFinite(sec) ? Math.max(0, Math.floor(sec)) : 0;
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
  function audioCtx() {
    const w = window;
    const Ctor = w.AudioContext || w.webkitAudioContext;
    if (!w.__karmoAudioCtx || w.__karmoAudioCtx.state === "closed") w.__karmoAudioCtx = new Ctor();
    return w.__karmoAudioCtx;
  }
  async function loadAudioInfo(file) {
    const bytes = await file.arrayBuffer();
    const buffer = await audioCtx().decodeAudioData(bytes.slice(0));
    return { buffer, rate: sniffSampleRate(bytes) ?? buffer.sampleRate };
  }
  function peaks(buffer, buckets = 240) {
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel));
    const out = [];
    for (let i = 0; i < buckets; i++) {
      let max = 0;
      const from = Math.floor(i * buffer.length / buckets);
      const to = Math.min(buffer.length, Math.max(from + 1, Math.floor((i + 1) * buffer.length / buckets)));
      for (const ch of channels) {
        for (let j = from; j < to; j++) {
          const v = Math.abs(ch[j]);
          if (v > max) max = v;
        }
      }
      out.push(max);
    }
    return out;
  }
  function drawWave(canvas, values, color = "#6aa9ff") {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    const bw = w / values.length;
    for (let i = 0; i < values.length; i++) {
      const bh = Math.max(1, values[i] * h * 0.92);
      ctx.fillRect(i * bw, (h - bh) / 2, Math.max(1, bw - 1), bh);
    }
  }
  function attachMedia(el, src) {
    const prev = el.dataset.karmoObjectUrl;
    if (prev) URL.revokeObjectURL(prev);
    const url = URL.createObjectURL(src);
    el.dataset.karmoObjectUrl = url;
    el.src = url;
    return url;
  }

  // ../karmolab/src/widgets/tools/shared/material-shell.ts
  function t2(tpl, vars) {
    const base = tpl || "{name} \uC678 {n}\uAC1C";
    return base.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
  }
  function textBoxIn(host) {
    const all = Array.from(host.querySelectorAll("textarea"));
    return all.find((x) => !x.readOnly && !x.disabled) || all[0] || null;
  }
  function materialShell(container, o) {
    const esc = (v) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    injectStyles();
    container.classList.add("pf-shell");
    container.innerHTML = `
    <div class="pf-head" id="pfHead">
      ${o.intake === "text" ? `<div class="pf-paste" id="pfDrop">
               <textarea id="pfText" rows="${o.live ? 12 : 6}" spellcheck="false" placeholder="${esc(o.drop.title)}"></textarea>
               <span class="pf-paste-hint">${esc(o.drop.hint)}</span>
             </div>` : `<div class="pf-drop" id="pfDrop">
               <strong>${esc(o.drop.title)}</strong>
               <span>${esc(o.drop.hint)}</span>
       <input type="file" id="pfFile" accept="${esc(o.accept)}"${o.multiple ? " multiple" : ""} hidden>
             </div>`}
      <div class="pf-file" id="pfFileBar" hidden>
        <span class="pf-name" id="pfName"></span>
        <span class="pf-meta" id="pfMeta"></span>
        <button type="button" class="btn" id="pfChange">${esc(o.labels.change)}</button>
      </div>
    </div>

    <div class="pf-body">
      <div class="pf-left">
        <div class="pf-preview" id="pfPreview"></div>
      </div>
      <div class="pf-right">
        <div class="pf-jobs" id="pfJobs">
          <div class="pf-recent" id="pfRecent" hidden></div>
          <div class="pf-tip" id="pfTip" hidden></div>
          ${o.groups().map(
      (g) => `
            <div class="pf-group">
              <div class="pf-group-label">${esc(g.label)}</div>
              <div class="pf-grid">
                ${g.jobs.map(
        ([id, label]) => `<button type="button" class="pf-job" data-job="${esc(id)}">${esc(label)}</button>`
      ).join("")}
              </div>
            </div>`
    ).join("")}
        </div>
        <div class="pf-mount" id="pfMount" hidden>
          <button type="button" class="pf-back" id="pfBack">\u2190 ${esc(o.labels.back)}</button>
          <div class="pf-chain" id="pfChain" hidden>
            <span id="pfChainName"></span>
            <button type="button" class="btn" id="pfChainUse">${esc(o.labels.chain)}</button>
          </div>
          <div id="pfHost"></div>
        </div>
      </div>
    </div>
  `;
    const $ = (s) => container.querySelector(s);
    const asText = o.intake === "text";
    const fileInput = $("#pfFile");
    const preview = $("#pfPreview");
    const host = $("#pfHost");
    let file = null;
    let bag = [];
    let token = 0;
    let openJob = null;
    function clearPreview() {
      for (const el of preview.querySelectorAll("[data-karmo-object-url]")) {
        if (el instanceof HTMLMediaElement) {
          el.pause();
          el.removeAttribute("src");
          el.load();
        }
        const url = el.dataset.karmoObjectUrl;
        if (url) URL.revokeObjectURL(url);
        delete el.dataset.karmoObjectUrl;
      }
      preview.textContent = "";
    }
    Toolbox.onDispose?.(() => {
      token++;
      clearPreview();
    });
    async function setFile(f) {
      file = f;
      $("#pfDrop").hidden = !o.live;
      $("#pfFileBar").hidden = false;
      $("#pfName").textContent = asText ? o.labels.pasted || f.name : bag.length > 1 ? t2(o.labels.more, { name: f.name, n: bag.length - 1 }) : f.name;
      const mine = ++token;
      clearPreview();
      try {
        const meta = await o.preview(f, preview, () => mine === token);
        if (mine !== token) return;
        $("#pfMeta").textContent = meta || fileSize(f.size);
        if (o.suggest) {
          const hit = await o.suggest(f);
          if (mine !== token) return;
          container.querySelectorAll(".pf-job").forEach((b) => b.classList.remove("pf-hot"));
          const tip = $("#pfTip");
          if (hit.ids.length) {
            hit.ids.forEach((id) => container.querySelector(`.pf-job[data-job="${id}"]`)?.classList.add("pf-hot"));
            tip.textContent = hit.why;
            tip.hidden = false;
          } else {
            tip.hidden = true;
          }
        }
      } catch {
        if (mine !== token) return;
        clearPreview();
        $("#pfMeta").textContent = fileSize(f.size);
        preview.innerHTML = `<div class="pf-empty">${esc(o.labels.fail)}</div>`;
      }
      if (openJob) handOver();
    }
    if (asText) {
      const box = $("#pfText");
      let timer = 0;
      box.addEventListener("input", () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          const v = box.value;
          if (!v.trim()) return;
          void setFile(new File([v], o.labels.pasted || "text.txt", { type: "text/plain" }));
        }, o.live ? 70 : 400);
      });
      Toolbox.onDispose?.(() => window.clearTimeout(timer));
      $("#pfChange").onclick = () => {
        $("#pfDrop").hidden = false;
        $("#pfFileBar").hidden = true;
        box.focus();
      };
    } else {
      fileInput.onchange = () => {
        const list = Array.from(fileInput.files || []);
        if (!list.length) return;
        bag = list;
        void setFile(list[0]);
      };
      $("#pfDrop").onclick = () => fileInput.click();
      $("#pfChange").onclick = () => fileInput.click();
    }
    const head = $("#pfHead");
    head.addEventListener("dragover", (e) => {
      e.preventDefault();
      head.classList.add("pf-over");
    });
    head.addEventListener("dragleave", () => head.classList.remove("pf-over"));
    head.addEventListener("drop", (e) => {
      e.preventDefault();
      head.classList.remove("pf-over");
      const list = Array.from(e.dataTransfer?.files || []);
      if (!list.length) return;
      bag = list;
      void setFile(list[0]);
    });
    if (asText) {
      head.addEventListener("drop", (e) => {
        const f = e.dataTransfer?.files?.[0];
        if (!f) return;
        void f.text().then((v) => {
          const box = container.querySelector("#pfText");
          if (box) box.value = v;
        });
      });
    }
    function handOver(tries = 12) {
      if (!file) return;
      if (asText) {
        const box = textBoxIn(host);
        if (!box) {
          if (tries > 0) setTimeout(() => handOver(tries - 1), 120);
          return;
        }
        void file.text().then((v) => {
          const put = () => {
            box.value = v;
            box.dispatchEvent(new Event("input", { bubbles: true }));
            box.dispatchEvent(new Event("change", { bubbles: true }));
          };
          put();
          for (const at of [140, 350, 700]) {
            window.setTimeout(() => {
              if (box.isConnected && box.value !== v) put();
            }, at);
          }
        });
        return;
      }
      const input = host.querySelector("input[type=file]");
      if (!input) {
        if (tries > 0) setTimeout(() => handOver(tries - 1), 120);
        return;
      }
      try {
        const dt = new DataTransfer();
        if (input.multiple && bag.length > 1) bag.forEach((x) => dt.items.add(x));
        else dt.items.add(file);
        input.files = dt.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      } catch {
      }
    }
    const RECENT_KEY = `mat_recent_${o.id || "x"}`;
    const readRecent = () => (Toolbox.getPref?.(RECENT_KEY, "") || "").split(",").filter(Boolean);
    const noteRecent = (id) => {
      const list = [id, ...readRecent().filter((x) => x !== id)].slice(0, 3);
      Toolbox.setPref?.(RECENT_KEY, list.join(","));
    };
    function paintRecent() {
      const row = $("#pfRecent");
      const ids = readRecent().filter((id) => container.querySelector(`.pf-job[data-job="${id}"]`));
      row.textContent = "";
      if (!ids.length) {
        row.hidden = true;
        return;
      }
      row.hidden = false;
      const label = document.createElement("span");
      label.className = "pf-recent-label";
      label.textContent = o.labels.recent || "\uBC29\uAE08 \uD558\uB358 \uAC83";
      row.appendChild(label);
      for (const id of ids) {
        const src = container.querySelector(`.pf-job[data-job="${id}"]`);
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pf-recent-job";
        b.dataset.job = id;
        b.textContent = src?.textContent || id;
        b.onclick = () => openJobById(id);
        row.appendChild(b);
      }
    }
    function openJobById(id) {
      noteRecent(id);
      openJob = id;
      container.classList.toggle("is-solo", !!o.noInputNeeded?.has(id));
      $("#pfJobs").hidden = true;
      $("#pfMount").hidden = false;
      $("#pfChain").hidden = true;
      host.textContent = "";
      if (o.mountOperation && asText) {
        void (file ? file.text() : Promise.resolve("")).then((text) => {
          if (o.mountOperation?.(id, host, text)) return;
          const ok2 = Toolbox.mountTool?.(id, host);
          if (ok2) setTimeout(() => handOver(), 60);
        });
        return;
      }
      const ok = Toolbox.mountTool?.(id, host);
      if (!ok) {
        host.innerHTML = `<div class="tool-status error">${esc(o.labels.fail)}</div>`;
        return;
      }
      if (!o.noInputNeeded?.has(id)) setTimeout(() => handOver(), 60);
    }
    container.querySelectorAll("[data-job]").forEach((b) => {
      b.onclick = () => openJobById(b.dataset.job);
    });
    paintRecent();
    const jobIds = new Set(o.groups().flatMap((g) => g.jobs.map(([id]) => id)));
    const openIfMine = (id) => {
      if (id && jobIds.has(id)) openJobById(id);
    };
    openIfMine(Toolbox.takeBundleRequest?.());
    if (typeof location !== "undefined") {
      const tailChunk = (location.hash || "").replace(/^#/, "");
      openIfMine(tailChunk);
    }
    const onBundleOpen = (e) => {
      const d = e.detail;
      openIfMine(d?.tool);
    };
    window.addEventListener("karmolab-open-in-bundle", onBundleOpen);
    Toolbox.onDispose?.(() => window.removeEventListener("karmolab-open-in-bundle", onBundleOpen));
    function backToJobs() {
      openJob = null;
      container.classList.remove("is-solo");
      $("#pfMount").hidden = true;
      $("#pfJobs").hidden = false;
      $("#pfChain").hidden = true;
    }
    $("#pfBack").onclick = backToJobs;
    const onResult = (e) => {
      if (!openJob) return;
      const d = e.detail;
      if (!d || !o.accepts.test(d.type || "")) return;
      $("#pfChain").hidden = false;
      $("#pfChainName").textContent = `${d.name || ""}`;
    };
    window.addEventListener("karmolab-result", onResult);
    Toolbox.onDispose?.(() => window.removeEventListener("karmolab-result", onResult));
    $("#pfChainUse").onclick = () => {
      const item = Toolbox.peekResult?.();
      if (!item || !item.blob) return;
      bag = [];
      void setFile(new File([item.blob], item.name || "result", { type: item.blob.type }));
      backToJobs();
    };
  }
  var styled = false;
  function injectStyles() {
    if (styled) return;
    styled = true;
    const el = document.createElement("style");
    el.textContent = `
/* \uB113\uC740 \uD654\uBA74\uC740 \uB450 \uCE78 (2026-08-30). \uC67C\uCABD \uC7AC\uB8CC(\uBD99\uC5EC\uB123\uAE30, \uD30C\uC77C), \uC624\uB978\uCABD \uD560 \uC77C \uBAA9\uB85D
   \uD55C \uCE78\uC77C \uB54C\uB294 1330px \uC785\uB825\uCE78 \uC544\uB798 \uAC19\uC740 \uD06C\uAE30 \uC0C1\uC790 19\uAC1C\uAC00 \uAE54\uB824 \uC704\uACC4\uAC00 \uC5C6\uC5C8\uB2E4
   it-tools, transform.tools \uAC00 \uC774 \uC9DC\uC784 */
@media (min-width:1100px){
  /* .tab-panel.active{display:block} (0,2,0) \uC744 \uC774\uAE30\uB824\uACE0 \uAC19\uC740 \uD2B9\uC774\uB3C4\uB85C \uB4A4\uC5D0 \uB460 */
  .pf-shell.pf-shell{display:grid;grid-template-columns:minmax(0,3fr) minmax(340px,2fr);gap:var(--space-xl);align-items:start;}
  /* \uACA9\uC790 \uCE78\uC758 \uC790\uB3D9 \uCD5C\uC18C \uD3ED\uC744 \uB048\uB2E4. \uC548\uC758 \uB113\uC740 \uD45C(\uB54C \uB3C4\uAD6C\uC758 24\uCE78 \uC904)\uAC00 \uCE78\uC744 \uBC00\uC5B4 \uBCF8\uBB38 \uBC16\uC73C\uB85C \uB098\uAC00\uB358 \uC790\uB9AC (2026-09-03 shell-layout \uC2E4\uCE21) */
  .pf-shell .pf-left,.pf-shell .pf-right{min-width:0;}
  .pf-shell .pf-head{margin-bottom:0;position:sticky;top:calc(var(--header-h,40px) + var(--space-md));}
  .pf-shell .pf-paste textarea{min-height:300px;}
  .pf-shell .pf-drop{padding:48px 16px;}
  .pf-shell .pf-body{grid-template-columns:1fr;}
  .pf-shell .pf-body:has(#pfPreview:empty){grid-template-columns:1fr;}
  .pf-shell.pf-shell.is-solo{grid-template-columns:1fr;}
}
.pf-shell.is-solo .pf-head{display:none;}
.pf-head{margin-bottom:var(--space-lg);}
.pf-head.pf-over .pf-drop,.pf-head.pf-over .pf-file{outline:2px dashed var(--accent);outline-offset:3px;}
.pf-drop{display:flex;flex-direction:column;gap:4px;align-items:center;justify-content:center;
  padding:26px 16px;border:1px dashed var(--border-strong);border-radius:var(--radius-xl);cursor:pointer;text-align:center;}
.pf-drop:hover{background:var(--bg-hover);}
.pf-paste{display:flex;flex-direction:column;gap:6px;}
.pf-paste textarea{width:100%;min-height:110px;resize:vertical;font-family:inherit;
  padding:12px 14px;border-radius:var(--radius-xl);border:1px solid var(--border);background:transparent;}
.pf-paste-hint{font-size:var(--font-size-2xs);opacity:.6;}
.pf-drop span{font-size:var(--font-size-2xs);opacity:.6;}
.pf-file[hidden]{display:none;}
.pf-file{display:flex;align-items:center;gap:10px;flex-wrap:wrap;
  padding:10px 14px;border:1px solid var(--border);border-radius:var(--radius-xl);}
.pf-name{font-weight:600;word-break:break-all;}
.pf-meta{font-size:var(--font-size-2xs);opacity:.65;}
.pf-file .btn{margin-left:auto;}
.pf-body{display:grid;grid-template-columns:minmax(200px,300px) 1fr;gap:var(--space-lg);align-items:start;}
/* \uBBF8\uB9AC\uBCF4\uAE30 \uBE48 \uB3C4\uAD6C(\uAE00 \uB2E4\uB8E8\uB294 \uAC83\uB4E4)\uB294 \uC67C\uCABD 300px \uC774 \uD1B5\uC9F8\uB85C \uBE48\uCE78. \uADF8\uB54C\uB294 \uC5F4 \uC81C\uAC70 */
.pf-body:has(#pfPreview:empty){grid-template-columns:1fr;}
.pf-body:has(#pfPreview:empty) .pf-left{display:none;}
@media (max-width:720px){.pf-body{grid-template-columns:1fr;}}
.pf-preview{min-height:120px;}
.pf-empty{font-size:var(--font-size-2xs);opacity:.5;}
.pf-group{margin-bottom:16px;}
.pf-group-label{font-size:var(--font-size-3xs);font-weight:700;letter-spacing:.06em;text-transform:uppercase;opacity:.55;margin-bottom:6px;}
/* \uD560 \uC77C\uC740 \uCE74\uB4DC\uAC00 \uC544\uB2C8\uB77C \uCE69. 60px \uC0C1\uC790 19\uAC1C\uBCF4\uB2E4 38px \uCE69\uC774 \uD55C\uB208\uC5D0 \uC7A1\uD78C\uB2E4 */
.pf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:6px;}
.pf-job{appearance:none;text-align:left;padding:9px 12px;border-radius:var(--radius-lg);cursor:pointer;
  border:1px solid var(--border);background:transparent;font-size:var(--font-size-2xs);line-height:1.3;}
.pf-job:hover{background:var(--accent-dim);border-color:var(--accent);}
.pf-job.pf-hot{border-color:var(--success);background:var(--success-subtle);font-weight:600;}
.pf-recent[hidden]{display:none;}
.pf-recent{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:10px;}
.pf-recent-label{font-size:var(--font-size-3xs);opacity:.6;margin-right:2px;}
.pf-recent-job{appearance:none;cursor:pointer;padding:6px 10px;font-size:var(--font-size-2xs);border-radius:var(--radius-lg);
  border:1px solid var(--accent);background:var(--accent-dim);color:inherit;}
.pf-recent-job:hover{background:var(--accent-subtle);}
.pf-tip{font-size:var(--font-size-2xs);margin-bottom:10px;padding:8px 12px;border-radius:var(--radius-xl);
  border:1px solid var(--success);background:var(--success-subtle);}
.pf-back{appearance:none;background:transparent;border:0;cursor:pointer;padding:4px 0;min-height:24px;
  font-size:var(--font-size-2xs);opacity:.7;margin-bottom:10px;}
.pf-back:hover{opacity:1;}
/* display:flex \uB294 hidden \uC18D\uC131\uC744 \uC774\uAE34\uB2E4. \uC774 \uD55C \uC904\uC774 \uC5C6\uC73C\uBA74 \uC774\uC5B4\uC11C \uC904\uC774 \uACB0\uACFC\uB3C4 \uC5C6\uB294\uB370
   \uB298 \uC11C \uC788\uB2E4 (2026-08-13 \uAC80\uC0AC\uAC00 \uC7A1\uC558\uB2E4, TASK-KL-282). \uC228\uAE40\uC774 \uD544\uC694\uD55C \uCE78\uB9C8\uB2E4 \uC9DD\uC73C\uB85C \uC801\uB294\uB2E4.
   (\uC5EC\uAE30\uB294 \uD15C\uD50C\uB9BF \uBB38\uC790\uC5F4 \uC548\uC774\uB77C \uD651\uB530\uC634\uD45C \uAE30\uC6B8\uC784\uD45C\uB97C \uC4F0\uBA74 \uBB38\uC790\uC5F4\uC774 \uB04A\uAE34\uB2E4.) */
.pf-chain[hidden]{display:none;}
.pf-chain{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;font-size:var(--font-size-2xs);
  padding:8px 12px;border-radius:var(--radius-xl);border:1px solid var(--success);background:var(--success-subtle);}
`;
    document.head.appendChild(el);
  }

  // src/widgets/tools/sound.ts
  (function() {
    const GROUPS = () => [
      {
        label: t("sound.group.edit", void 0, "\uB2E4\uB4EC\uAE30"),
        jobs: [
          ["audiocut", t("sound.part.audiocut", void 0, "\uC790\uB974\uAE30")],
          ["audiofade", t("sound.part.audiofade", void 0, "\uD398\uC774\uB4DC")],
          ["audiolevel", t("sound.part.audiolevel", void 0, "\uD06C\uAE30 \uB9DE\uCD94\uAE30")],
          ["audiospeed", t("sound.part.audiospeed", void 0, "\uC18D\uB3C4")]
        ]
      },
      {
        label: t("sound.group.join", void 0, "\uBD99\uC774\uAE30, \uBC14\uAFB8\uAE30"),
        jobs: [
          ["audiojoin", t("sound.part.audiojoin", void 0, "\uC787\uAE30")],
          ["video2audio", t("sound.part.video2audio", void 0, "\uC601\uC0C1\uC5D0\uC11C \uC18C\uB9AC \uBF51\uAE30")]
        ]
      },
      {
        label: t("sound.group.make", void 0, "\uB9CC\uB4E4\uAE30"),
        jobs: [
          ["heung", t("sound.part.heung", void 0, "\uD765")]
        ]
      }
    ];
    const NO_SOUND_NEEDED = /* @__PURE__ */ new Set(["heung"]);
    Toolbox.register({
      id: "sound",
      title: t("widgets.sound.title", void 0, "\uC18C\uB9AC \uB3C4\uAD6C"),
      category: "av",
      desc: t(
        "widgets-desc.sound.desc",
        void 0,
        "\uC790\uB974\uACE0 \uD06C\uAE30\uB97C \uB9DE\uCD94\uACE0 \uC787\uACE0 \uD765\uC73C\uB85C \uD3B8\uACE1\uD569\uB2C8\uB2E4. MP3, WAV \uB85C \uC800\uC7A5\uD558\uBA70 \uD30C\uC77C\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4"
      ),
      layout: "wide",
      icon: '<path d="M4 12h2l2-5 3 12 3-16 3 14 2-5h3" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      tabs: [
        {
          id: "app",
          label: t("sound.tab", void 0, "\uC18C\uB9AC"),
          build: function(container) {
            void loadNamespace("sound").then(function() {
              draw(container);
            });
          }
        }
      ]
    });
    function draw(container) {
      injectStyles2();
      materialShell(container, {
        id: "sound",
        accept: "audio/*",
        multiple: true,
        groups: GROUPS,
        noInputNeeded: NO_SOUND_NEEDED,
        accepts: /^audio\//i,
        drop: {
          title: t("sound.drop.title", void 0, "\uC18C\uB9AC \uD30C\uC77C\uC744 \uC5EC\uAE30\uC5D0 \uB193\uAC70\uB098 \uB20C\uB7EC\uC11C \uACE0\uB974\uC138\uC694"),
          hint: t("sound.drop.hint", void 0, "\uD30C\uC77C\uC774 \uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4")
        },
        labels: {
          change: t("sound.btn.change", void 0, "\uBC14\uAFB8\uAE30"),
          recent: t("sound.btn.recent", void 0, "\uBC29\uAE08 \uD558\uB358 \uAC83"),
          back: t("sound.btn.back", void 0, "\uD560 \uC77C \uACE0\uB974\uAE30"),
          chain: t("sound.btn.chain", void 0, "\uC774 \uACB0\uACFC\uB85C \uC774\uC5B4\uC11C"),
          more: t("sound.more", void 0, "{name} \uC678 {n}\uAC1C"),
          fail: t("sound.preview.fail", void 0, "\uC774 \uC18C\uB9AC\uB294 \uBBF8\uB9AC \uBABB \uBD05\uB2C8\uB2E4")
        },
        preview: drawWaveform
      });
    }
    async function drawWaveform(file, box, alive) {
      const player = document.createElement("audio");
      player.className = "sd-player";
      player.id = "sdPlayer";
      player.controls = true;
      attachMedia(player, file);
      box.appendChild(player);
      const wrap = document.createElement("div");
      wrap.className = "sd-wave-wrap";
      const canvas = document.createElement("canvas");
      canvas.className = "sd-wave";
      canvas.id = "sdWave";
      canvas.width = 480;
      canvas.height = 120;
      wrap.appendChild(canvas);
      const cursor = document.createElement("div");
      cursor.className = "sd-cursor";
      cursor.id = "sdCursor";
      wrap.appendChild(cursor);
      box.appendChild(wrap);
      const { buffer, rate } = await loadAudioInfo(file);
      if (!alive()) return "";
      drawWave(canvas, peaks(buffer, 240), "#97a0a6");
      canvas.setAttribute("aria-valuemin", "0");
      canvas.setAttribute("aria-valuemax", String(buffer.duration));
      const syncPosition = () => {
        const time = Math.max(0, Math.min(buffer.duration, player.currentTime));
        const p = buffer.duration ? time / buffer.duration : 0;
        cursor.style.left = `${p * 100}%`;
        canvas.setAttribute("aria-valuenow", String(time));
        canvas.setAttribute("aria-valuetext", `${mmss(time)} / ${mmss(buffer.duration)}`);
      };
      player.ontimeupdate = syncPosition;
      syncPosition();
      canvas.onclick = (e) => {
        const rect = canvas.getBoundingClientRect();
        player.currentTime = (e.clientX - rect.left) / rect.width * buffer.duration;
        syncPosition();
        void player.play();
      };
      canvas.tabIndex = 0;
      canvas.setAttribute("role", "slider");
      canvas.setAttribute("aria-label", t("sound.wave.aria", void 0, "\uC18C\uB9AC \uADF8\uB9BC. \uD654\uC0B4\uD45C\uB85C \uC62E\uACA8 \uAC00\uACE0 \uC2A4\uD398\uC774\uC2A4\uB85C \uB4E3\uC2B5\uB2C8\uB2E4"));
      canvas.addEventListener("keydown", (e) => {
        const k = e.key;
        if (k === "ArrowRight" || k === "ArrowLeft" || k === "ArrowUp" || k === "ArrowDown") {
          e.preventDefault();
          player.currentTime = Math.min(buffer.duration, Math.max(0, player.currentTime + (k === "ArrowRight" || k === "ArrowUp" ? 5 : -5)));
          syncPosition();
        } else if (k === "Home" || k === "End") {
          e.preventDefault();
          player.currentTime = k === "Home" ? 0 : buffer.duration;
          syncPosition();
        } else if (k === " " || k === "Enter") {
          e.preventDefault();
          if (player.paused) void player.play();
          else player.pause();
        }
      });
      const kHz = Math.round(rate / 100) / 10;
      return t(
        "sound.meta",
        {
          time: mmss(buffer.duration),
          ch: buffer.numberOfChannels,
          khz: kHz,
          size: fileSize(file.size)
        },
        `${mmss(buffer.duration)}, ${buffer.numberOfChannels === 1 ? "\uBAA8\uB178" : "\uC2A4\uD14C\uB808\uC624"}, ${kHz}kHz, ${fileSize(file.size)}`
      );
    }
    let styled2 = false;
    function injectStyles2() {
      if (styled2) return;
      styled2 = true;
      const el = document.createElement("style");
      el.textContent = `
.sd-player{width:100%;display:block;margin-bottom:10px;}
.sd-wave-wrap{position:relative;background:rgba(0,0,0,.44);overflow:hidden;}
.sd-wave{display:block;width:100%;height:120px;cursor:pointer;}
.sd-cursor{position:absolute;top:0;bottom:0;left:0;width:3px;background:var(--k-line);
  pointer-events:none;transition:left .1s linear;}
`;
      document.head.appendChild(el);
    }
  })();
})();
