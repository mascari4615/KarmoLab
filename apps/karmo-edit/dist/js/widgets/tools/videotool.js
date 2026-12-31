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

  // ../karmolab/src/widgets/tools/shared/video.ts
  function seekTo(video, time, timeoutMs = 3e3) {
    return new Promise((resolve) => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      const target = Math.min(Math.max(0, time), Math.max(0, dur - 0.02));
      if (Math.abs(video.currentTime - target) < 0.01) return resolve();
      let timer = 0;
      const done = () => {
        window.clearTimeout(timer);
        video.removeEventListener("seeked", done);
        resolve();
      };
      video.addEventListener("seeked", done);
      timer = window.setTimeout(done, timeoutMs);
      video.currentTime = target;
    });
  }
  function loadVideo(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement("video");
      v.preload = "metadata";
      v.muted = true;
      v.playsInline = true;
      const fail = () => {
        URL.revokeObjectURL(url);
        reject(new Error("\uC774 \uC601\uC0C1\uC740 \uBABB \uC77D\uC2B5\uB2C8\uB2E4"));
      };
      v.onerror = fail;
      v.onloadedmetadata = () => {
        if (!Number.isFinite(v.duration) || v.duration === 0) {
          v.currentTime = 1e101;
          v.ontimeupdate = () => {
            v.ontimeupdate = null;
            v.currentTime = 0;
            resolve(v);
          };
          return;
        }
        resolve(v);
      };
      v.src = url;
    });
  }
  function metaOf(v) {
    return {
      duration: Number.isFinite(v.duration) ? v.duration : 0,
      width: v.videoWidth,
      height: v.videoHeight
    };
  }
  async function frameAt(v, time, maxW = 320) {
    await seekTo(v, time);
    const k = Math.min(1, maxW / (v.videoWidth || maxW));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round((v.videoWidth || maxW) * k));
    c.height = Math.max(1, Math.round((v.videoHeight || maxW) * k));
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("\uCE94\uBC84\uC2A4\uB97C \uBABB \uC501\uB2C8\uB2E4");
    ctx.drawImage(v, 0, 0, c.width, c.height);
    return c;
  }
  async function filmstrip(v, count = 8, maxW = 220, each) {
    const dur = metaOf(v).duration;
    const out = [];
    for (let i = 0; i < count; i++) {
      const at = dur > 0 ? dur * (i + 0.5) / count : 0;
      try {
        const c = await frameAt(v, at, maxW);
        out.push(c);
        each?.(i, c, at);
      } catch {
      }
    }
    return out;
  }

  // src/widgets/tools/videotool.ts
  (function() {
    const GROUPS = () => [
      {
        label: t("videotool.group.cut", void 0, "\uC790\uB974\uAE30, \uC904\uC774\uAE30"),
        jobs: [
          ["videotrim", t("videotool.part.videotrim", void 0, "\uAD6C\uAC04 \uC790\uB974\uAE30")],
          ["videocompress", t("videotool.part.videocompress", void 0, "\uC6A9\uB7C9 \uC904\uC774\uAE30")],
          ["videorotate", t("videotool.part.videorotate", void 0, "\uB3CC\uB9AC\uAE30")]
        ]
      },
      {
        label: t("videotool.group.out", void 0, "\uBF51\uC544\uB0B4\uAE30"),
        jobs: [
          ["video2gif", t("videotool.part.video2gif", void 0, "GIF \uB9CC\uB4E4\uAE30")],
          ["video2img", t("videotool.part.video2img", void 0, "\uC0AC\uC9C4 \uBF51\uAE30")],
          ["video2audio", t("videotool.part.video2audio", void 0, "\uC18C\uB9AC \uCD94\uCD9C")],
          ["subtitle", t("videotool.part.subtitle", void 0, "\uC790\uB9C9")],
          ["videobg", t("videotool.part.videobg", void 0, "\uBC30\uACBD \uBE7C\uAE30")]
        ]
      }
    ];
    const NO_VIDEO_NEEDED = /* @__PURE__ */ new Set();
    const FRAMES = 8;
    Toolbox.register({
      id: "videotool",
      title: t("widgets.videotool.title", void 0, "\uC601\uC0C1 \uB3C4\uAD6C"),
      category: "av",
      desc: t(
        "widgets-desc.videotool.desc",
        void 0,
        "\uC601\uC0C1\uC744 GIF \uB85C \uB9CC\uB4E4\uACE0, \uAD6C\uAC04\uC744 \uC790\uB974\uACE0, \uC18C\uB9AC\uB97C \uBF51\uC2B5\uB2C8\uB2E4. \uC601\uC0C1\uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4"
      ),
      layout: "wide",
      icon: '<rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M10 9.5v5l4-2.5z" fill="currentColor"/><path d="M3 9h18" stroke="currentColor" stroke-width="1.2" opacity="0.5"/>',
      tabs: [
        {
          id: "app",
          label: t("videotool.tab", void 0, "\uC601\uC0C1"),
          build: function(container) {
            void loadNamespace("videotool").then(function() {
              draw(container);
            });
          }
        }
      ]
    });
    function draw(container) {
      injectStyles2();
      materialShell(container, {
        id: "videotool",
        accept: "video/*",
        groups: GROUPS,
        noInputNeeded: NO_VIDEO_NEEDED,
        accepts: /^video\//i,
        drop: {
          title: t("videotool.drop.title", void 0, "\uC601\uC0C1\uC744 \uC5EC\uAE30\uC5D0 \uB193\uAC70\uB098 \uB20C\uB7EC\uC11C \uACE0\uB974\uC138\uC694"),
          hint: t("videotool.drop.hint", void 0, "\uC601\uC0C1\uC774 \uC774 \uBE0C\uB77C\uC6B0\uC800\uB97C \uBC97\uC5B4\uB098\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4")
        },
        labels: {
          change: t("videotool.btn.change", void 0, "\uBC14\uAFB8\uAE30"),
          recent: t("videotool.btn.recent", void 0, "\uBC29\uAE08 \uD558\uB358 \uAC83"),
          back: t("videotool.btn.back", void 0, "\uD560 \uC77C \uACE0\uB974\uAE30"),
          chain: t("videotool.btn.chain", void 0, "\uC774 \uACB0\uACFC\uB85C \uC774\uC5B4\uC11C"),
          fail: t("videotool.preview.fail", void 0, "\uC774 \uC601\uC0C1\uC740 \uBBF8\uB9AC \uBABB \uBD05\uB2C8\uB2E4")
        },
        preview: drawStrip
      });
    }
    async function drawStrip(file, box, alive) {
      const probe = await loadVideo(file);
      if (!alive()) return "";
      const m = metaOf(probe);
      const player = document.createElement("video");
      player.className = "vd-player";
      player.id = "vdPlayer";
      player.controls = true;
      player.preload = "metadata";
      attachMedia(player, file);
      box.appendChild(player);
      const strip = document.createElement("div");
      strip.className = "vd-strip";
      strip.id = "vdStrip";
      box.appendChild(strip);
      void filmstrip(probe, FRAMES, 220, (i, canvas, at) => {
        if (!alive()) return;
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "vd-frame";
        cell.dataset.at = at.toFixed(2);
        canvas.style.width = "100%";
        canvas.style.height = "auto";
        cell.appendChild(canvas);
        const tag = document.createElement("span");
        tag.textContent = mmss(at);
        cell.appendChild(tag);
        cell.onclick = () => {
          player.currentTime = at;
          void player.play();
        };
        strip.appendChild(cell);
      });
      return t(
        "videotool.meta",
        { time: mmss(m.duration), w: m.width, h: m.height, size: fileSize(file.size) },
        `${mmss(m.duration)}, ${m.width}\xD7${m.height}, ${fileSize(file.size)}`
      );
    }
    let styled2 = false;
    function injectStyles2() {
      if (styled2) return;
      styled2 = true;
      const el = document.createElement("style");
      el.textContent = `
.vd-player{max-width:100%;max-height:max(300px,calc(100vh - 460px));display:block;margin-bottom:8px;}
.vd-strip{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:6px;}
.vd-frame{position:relative;appearance:none;padding:0;border:0;cursor:pointer;background:#000;line-height:0;overflow:hidden;}
.vd-frame:hover{box-shadow:0 0 0 3px var(--k-line);}
.vd-frame span{position:absolute;right:3px;bottom:3px;font-size:var(--font-size-4xs);line-height:1;padding:2px 4px;
  background:rgba(13,14,17,.7);color:var(--k-n5);}
`;
      document.head.appendChild(el);
    }
  })();
})();
