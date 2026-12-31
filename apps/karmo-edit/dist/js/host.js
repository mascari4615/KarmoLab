"use strict";
(() => {
  // ../karmolab/src/lib/desktop-save.ts
  function desktopInvoke() {
    const w2 = globalThis;
    return w2.__KARMOLAB_DESKTOP__ && typeof w2.__TAURI__?.core?.invoke === "function" ? w2.__TAURI__.core.invoke : null;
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

  // host/host.ts
  var w = window;
  var cfg = w.__KARMO_EDIT__;
  var tools = /* @__PURE__ */ new Map();
  var disposers = [];
  var held = null;
  var loaded = /* @__PURE__ */ new Map();
  var metaOf = (id) => (w.KARMOLAB_LAZY_META || []).find((m) => m.id === id);
  var accepts = (id) => metaOf(id)?.accepts || tools.get(id)?.accepts || [];
  var kindMatches = (p, t) => p === t || p.endsWith("/*") && t.startsWith(p.slice(0, -1));
  var scriptUrl = (rel) => {
    if (rel.startsWith("vendor/")) return `js/${rel}.js`;
    if (rel.startsWith("root/")) return `js/${rel.slice(5)}.js`;
    return `js/widgets/${rel}.js`;
  };
  function loadScript(rel) {
    const prev = loaded.get(rel);
    if (prev) return prev;
    const p = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = scriptUrl(rel);
      s.async = false;
      s.onload = () => res();
      s.onerror = () => rej(new Error("load failed: " + rel));
      document.body.appendChild(s);
    });
    loaded.set(rel, p);
    return p;
  }
  function showToast(msg, type = "success") {
    const el = document.getElementById("statusToast");
    if (!el) return;
    el.textContent = msg;
    el.dataset.type = type;
    el.classList.add("show");
    window.setTimeout(() => el.classList.remove("show"), 2600);
  }
  var back = document.getElementById("ktBack");
  var backTurn = 0;
  function paintBack(source, w2, h) {
    if (!w2 || !h) return;
    back.width = 96;
    back.height = Math.max(1, Math.round(96 * h / w2));
    back.getContext("2d")?.drawImage(source, 0, 0, back.width, back.height);
    back.hidden = false;
  }
  function backFrom(file) {
    const turn = ++backTurn;
    if (!file) {
      back.hidden = true;
      return;
    }
    const kind = file.type.split("/")[0];
    if (kind !== "image" && kind !== "video") return;
    const url = URL.createObjectURL(file);
    const el = document.createElement(kind === "image" ? "img" : "video");
    const finish = () => {
      URL.revokeObjectURL(url);
      if (el instanceof HTMLVideoElement) el.removeAttribute("src");
    };
    const draw = () => {
      if (turn === backTurn) {
        if (el instanceof HTMLVideoElement) paintBack(el, el.videoWidth, el.videoHeight);
        else paintBack(el, el.naturalWidth, el.naturalHeight);
      }
      finish();
    };
    el.onerror = finish;
    if (el instanceof HTMLVideoElement) {
      el.muted = true;
      el.preload = "auto";
      el.onloadeddata = draw;
    } else el.onload = draw;
    el.src = url;
  }
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.type === "file" && t.files?.length) backFrom(t.files[0]);
  }, true);
  document.addEventListener("drop", (e) => e.dataTransfer?.files.length && backFrom(e.dataTransfer.files[0]), true);
  document.addEventListener("paste", (e) => e.clipboardData?.files.length && backFrom(e.clipboardData.files[0]), true);
  function failure(container, message) {
    const el = document.createElement("div");
    el.className = "tool-status error";
    el.textContent = message;
    container.replaceChildren(el);
  }
  function syncLayout(container, spec) {
    const page = container.parentElement;
    if (!spec.layout || !page?.classList.contains("tool-page") || page.parentElement?.id !== "ktMain") return;
    page.className = `tool-page layout-${spec.layout} active`;
    page.parentElement.dataset.layout = spec.layout;
  }
  function buildTabs(container, spec) {
    const tabs = spec.tabs || [];
    if (tabs.length < 2) {
      tabs[0]?.build(container);
      return;
    }
    const bar = document.createElement("div");
    bar.className = "tool-tabs";
    bar.setAttribute("role", "tablist");
    const body = document.createElement("div");
    const show = (index) => {
      bar.querySelectorAll("button").forEach((b, i) => {
        b.classList.toggle("active", i === index);
        b.setAttribute("aria-selected", String(i === index));
      });
      body.innerHTML = "";
      tabs[index].build(body);
    };
    tabs.forEach((tab, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.textContent = tab.label || String(i + 1);
      b.onclick = () => show(i);
      bar.appendChild(b);
    });
    container.replaceChildren(bar, body);
    show(0);
  }
  function mountTool(id, container) {
    const spec = tools.get(id);
    if (spec?.tabs?.[0]) {
      syncLayout(container, spec);
      buildTabs(container, spec);
      return true;
    }
    const list = cfg.paths[id];
    if (!list) {
      failure(container, `${id} \uB294 \uC774 \uD504\uB85C\uADF8\uB7A8\uC5D0 \uC5C6\uC2B5\uB2C8\uB2E4.`);
      return false;
    }
    void Promise.all(list.map(loadScript)).then(() => {
      const s = tools.get(id);
      if (!s?.tabs?.[0]) throw new Error("\uB4F1\uB85D \uC548 \uB428: " + id);
      container.innerHTML = "";
      syncLayout(container, s);
      buildTabs(container, s);
    }).catch((e) => failure(container, String(e.message || e)));
    return true;
  }
  var Toolbox = {
    register(spec) {
      tools.set(spec.id, spec);
    },
    mountTool,
    switchPage(id) {
      open(id);
    },
    onDispose(fn) {
      disposers.push(fn);
    },
    showToast,
    trackUse() {
    },
    copyText(text) {
      void navigator.clipboard?.writeText(text);
      showToast("\uD074\uB9BD\uBCF4\uB4DC\uC5D0 \uBCF5\uC0AC\uB428");
    },
    ensureScript(rel) {
      return loadScript(rel);
    },
    getLazyWidgetPublicMeta(id) {
      const { lazyScriptPaths: _p, ...rest } = metaOf(id) || { id };
      return rest;
    },
    getPref(k, d) {
      try {
        return localStorage.getItem("kt_" + k) ?? d;
      } catch {
        return d;
      }
    },
    setPref(k, v) {
      try {
        localStorage.setItem("kt_" + k, v);
      } catch {
      }
    },
    escapeHtml(s) {
      return String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    },
    isDesktopApp() {
      return !!w.__KARMOLAB_DESKTOP__;
    },
    takeBundleRequest() {
      return null;
    },
    offerResult(item) {
      if (item?.blob) held = item;
    },
    peekResult() {
      return held;
    },
    takeResult() {
      const h = held;
      held = null;
      return h;
    },
    onHandoff(kinds, cb) {
      const list = typeof kinds === "string" ? accepts(kinds) : kinds;
      const h = held;
      if (!h || !list.some((k) => kindMatches(k, h.blob.type))) return;
      held = null;
      backFrom(h.blob);
      cb(new File([h.blob], h.name || "result", { type: h.blob.type }));
    },
    offerNext(anchor, item) {
      if (!anchor?.parentElement || !item?.blob) return;
      held = item;
      window.dispatchEvent(new CustomEvent("karmolab-result", { detail: { type: item.blob.type || "", name: item.name, size: item.blob.size } }));
      document.querySelectorAll(".tool-next-row").forEach((n) => n.remove());
      const all = [...Object.values(cfg.table.hubs).flat(), ...cfg.table.standalone];
      const next = all.filter((id) => id !== item.from && accepts(id).some((k) => kindMatches(k, item.blob.type))).slice(0, 5);
      if (!next.length) return;
      const row = document.createElement("div");
      row.className = "tool-next-row";
      row.innerHTML = '<span class="tool-next-label">\uC774\uC5B4\uC11C</span>';
      next.forEach((id) => {
        const b = document.createElement("button");
        b.className = "tool-next-btn";
        b.dataset.id = id;
        b.textContent = metaOf(id)?.title || id;
        b.onclick = () => open(id);
        row.appendChild(b);
      });
      anchor.after(row);
    }
  };
  Object.assign(Toolbox, { result: Toolbox.offerNext });
  w.Toolbox = Toolbox;
  w.__KARMOLAB_DESKTOP__ = !!w.__TAURI__;
  w.__KARMO_PDF_WORKER__ = new URL("js/vendor/pdfjs.worker.min.js", document.baseURI).href;
  if (w.__TAURI__) {
    const anchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() {
      if (!this.hasAttribute("download") || !/^(blob|data):/.test(this.href)) {
        anchorClick.call(this);
        return;
      }
      const name = this.download || "download";
      void fetch(this.href).then((r) => r.blob()).then((blob) => {
        saveInDesktop(blob, name, () => showToast("\uC800\uC7A5\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4", "error"));
      }).catch(() => showToast("\uC800\uC7A5\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4", "error"));
    };
  }
  w.Mdd = {
    linePreset() {
    },
    injectCSS(id, css) {
      const domId = "mdd-css-" + id;
      if (document.getElementById(domId)) return;
      const style = document.createElement("style");
      style.id = domId;
      style.textContent = css;
      document.head.appendChild(style);
    }
  };
  function open(id) {
    disposers.forEach((fn) => {
      try {
        fn();
      } catch {
      }
    });
    disposers = [];
    const main = document.getElementById("ktMain");
    main.innerHTML = "";
    backFrom(null);
    const layout = metaOf(id)?.layout || "form";
    main.dataset.layout = layout;
    const page = document.createElement("div");
    page.className = `tool-page layout-${layout} active`;
    page.id = "page-" + id;
    const panel = document.createElement("div");
    panel.className = "tab-panel active";
    page.appendChild(panel);
    main.appendChild(page);
    mountTool(id, panel);
    document.querySelectorAll("#ktNav button").forEach((b) => b.setAttribute("aria-current", String(b.dataset.id === id)));
  }
  w.__karmoEditBoot = () => {
    const nav = document.getElementById("ktNav");
    [...Object.keys(cfg.table.hubs), ...cfg.table.standalone].forEach((id) => {
      const b = document.createElement("button");
      b.dataset.id = id;
      b.textContent = metaOf(id)?.title || id;
      b.onclick = () => open(id);
      nav.appendChild(b);
    });
    w.__karmoEditOpen = open;
    const fromHash = decodeURIComponent(location.hash.slice(1));
    open(cfg.paths[fromHash] ? fromHash : Object.keys(cfg.table.hubs)[0]);
    window.addEventListener("hashchange", () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (cfg.paths[id]) open(id);
    });
  };
})();
