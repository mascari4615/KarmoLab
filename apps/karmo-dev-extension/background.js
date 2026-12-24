importScripts("schedule.js", "userlists.js", "block-store.js", "gemini-music.js", "gemini-video.js", "gemini-research.js", "google-flow.js");

/**
 * MV3 service worker. 배지, 알림, 메시지 중계 등은 여기에 추가.
 *
 * 즐겨찾기 원격 조작: `externally_connectable` 에 허용된 페이지(블로그, 로컬호스트)에서
 *   chrome.runtime.sendMessage("<확장ID>", { type: "bookmarks.list" }, cb)
 * 로 부른다. 확장 페이지를 직접 못 여는 자동화(예: Claude in Chrome)에서 쓰라고 뚫어 둔 통로다.
 */

chrome.runtime.onInstalled.addListener(() => {
  // 개발: chrome://extensions 에서 "서비스 워커" 로그로 확인 가능
});

function flatten(nodes, folder, out) {
  for (const n of nodes) {
    if (n.url) out.push({ id: n.id, name: n.title || "", url: n.url, folder });
    if (n.children) flatten(n.children, folder ? `${folder}/${n.title}` : n.title || "", out);
  }
  return out;
}

async function listBookmarks() {
  const tree = await chrome.bookmarks.getTree();
  return flatten(tree, "", []);
}

const ROOT_IDS = new Set(["0", "1", "2", "3"]);

/** 폴더까지 포함한 평면 목록 */
async function listAll() {
  const tree = await chrome.bookmarks.getTree();
  const out = [];
  const walk = (nodes, folder) => {
    for (const n of nodes) {
      const path = folder ? folder + "/" + n.title : n.title || "";
      if (n.url) out.push({ id: n.id, type: "url", name: n.title || "", url: n.url, folder });
      else {
        if (!ROOT_IDS.has(n.id)) out.push({ id: n.id, type: "folder", name: n.title || "", folder });
        walk(n.children || [], path);
      }
    }
  };
  walk(tree, "");
  return out;
}

/** 폴더는 자식까지 통째로 */
async function removeTrees(ids) {
  const ok = [];
  const fail = [];
  for (const id of ids.map(String)) {
    if (ROOT_IDS.has(id)) {
      fail.push({ id, error: "루트 폴더는 못 지운다" });
      continue;
    }
    try {
      await chrome.bookmarks.removeTree(id);
      ok.push(id);
    } catch (e) {
      fail.push({ id, error: String(e && e.message ? e.message : e) });
    }
  }
  return { ok, fail };
}

/** 북마크가 하나도 없는 폴더를 안쪽부터 지운다 */
async function pruneEmptyFolders() {
  const removed = [];
  let changed = true;
  while (changed) {
    changed = false;
    const tree = await chrome.bookmarks.getTree();
    const empties = [];
    const walk = (nodes) => {
      for (const n of nodes) {
        if (n.url) continue;
        walk(n.children || []);
        if (!ROOT_IDS.has(n.id) && (n.children || []).length === 0) empties.push({ id: n.id, name: n.title || "" });
      }
    };
    walk(tree);
    for (const f of empties) {
      try {
        await chrome.bookmarks.remove(f.id);
        removed.push(f);
        changed = true;
      } catch {
        /* 다음 회차에 다시 시도 */
      }
    }
  }
  return removed;
}

async function removeBookmarks(ids) {
  const ok = [];
  const fail = [];
  for (const id of ids.map(String)) {
    try {
      await chrome.bookmarks.remove(id);
      ok.push(id);
    } catch (e) {
      fail.push({ id, error: String(e && e.message ? e.message : e) });
    }
  }
  return { ok, fail };
}

/** 목이 안 돌아오면 기다리지 말 것. 멈춤을 무한으로 두면 원인을 못 본다 */
function within(ms, label, p) {
  return Promise.race([
    p,
    new Promise((_, rej) => setTimeout(() => rej(new Error(`\uc2dc\uac04 \ucd08\uacfc ${label} ${ms}ms`)), ms)),
  ]);
}

/** 진행 한 줄. 막혔을 때 어디서인지 보려고 */
async function note(where, detail) {
  const now = new Date().toISOString();
  const cur = (await chrome.storage.local.get("karmo.progress"))["karmo.progress"] || [];
  cur.push({ at: now, where, detail });
  await chrome.storage.local.set({ "karmo.progress": cur.slice(-80) });
}

/** 탭 로드 대기. 30초 넘으면 그냥 간다 */
async function waitLoaded(tabId) {
  try {
    const t = await chrome.tabs.get(tabId);
    if (t && t.status === "complete") {
      await new Promise((r) => setTimeout(r, 3000));
      return;
    }
  } catch { /* 못 읽으면 아래 대기로 */ }
  return new Promise((resolve) => {
    const done = (id, info) => {
      if (id === tabId && info.status === "complete") {
        chrome.tabs.onUpdated.removeListener(done);
        setTimeout(resolve, 3000);
      }
    };
    chrome.tabs.onUpdated.addListener(done);
    setTimeout(() => { chrome.tabs.onUpdated.removeListener(done); resolve(); }, 30000);
  });
}

/**
 * 탭이 읽을 준비가 될 때까지 (v0.18.0). 고정 대기 없이 로드 완료 (status complete) 를 기다리고,
 * `selector` 가 있으면 그 요소가 생길 때까지 250ms 간격으로 다시 봄. 늦게 뜨는 본문 (지연 로딩) 대비
 * `capMs` 전체 상한, `graceMs` 는 완료 뒤 요소를 더 기다리는 시간 (삭제된 쪽은 끝내 없으므로 짧게)
 * 결과 `{ ms, complete, found }`. found 는 선택자가 없으면 null
 */
async function waitReady(tabId, selector, capMs = 20000, graceMs = 3000) {
  const t0 = Date.now();
  const complete = await new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (v) => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(done);
      clearTimeout(timer);
      resolve(v);
    };
    const done = (id, info) => { if (id === tabId && info.status === "complete") finish(true); };
    chrome.tabs.onUpdated.addListener(done);
    timer = setTimeout(() => finish(false), capMs);
    /* 이미 끝난 탭. 막 만든 탭의 빈 쪽 (about:blank, pendingUrl) 은 완료로 안 봄 */
    chrome.tabs.get(tabId).then((t) => {
      if (t && t.status === "complete" && !t.pendingUrl && t.url && t.url !== "about:blank") finish(true);
    }, () => finish(false));
  });
  if (!selector) return { ms: Date.now() - t0, complete, found: null };
  const graceEnd = Date.now() + graceMs;
  for (;;) {
    let found = false;
    try {
      const [r] = await within(3000, "ready", chrome.scripting.executeScript({
        target: { tabId },
        func: (s) => !!document.querySelector(s),
        args: [String(selector)],
      }));
      found = !!(r && r.result);
    } catch { /* 아직 못 읽음. 다음 바퀴 */ }
    if (found) return { ms: Date.now() - t0, complete, found: true };
    if (Date.now() - t0 >= capMs || Date.now() >= graceEnd) return { ms: Date.now() - t0, complete, found: false };
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** 주소 패턴으로 읽는 bridge 방식용. 패턴에 맞는 탭이 생길 때까지 기다린 뒤 탭마다 waitReady */
async function waitPatternReady(urlPattern, selector, capMs = 20000) {
  const t0 = Date.now();
  let tabs = [];
  while (Date.now() - t0 < capMs) {
    tabs = await chrome.tabs.query({ url: String(urlPattern) }).catch(() => []);
    if (tabs.length) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  for (const t of tabs.slice(0, 5)) await waitReady(t.id, selector, Math.max(capMs - (Date.now() - t0), 500));
}

/** `ready` 요청 값 풀기. 글자면 선택자, true 면 로드 완료만. `readyMs` 상한은 60초까지 */
function readyArgs(msg) {
  return {
    selector: typeof msg.ready === "string" && msg.ready ? msg.ready : null,
    capMs: Math.min(Math.max(Number(msg.readyMs) || 20000, 1000), 60000),
    graceMs: Math.min(Math.max(Number(msg.readyGraceMs) || 3000, 1000), 20000),
  };
}

/** 이 확장이 연 수집 탭 id. 워커가 죽으면 finally 가 안 돌아 탭이 남는다 (2026-09-22 치지직, X 탭 실측) */
const OPEN_TABS_KEY = "karmo.openTabs";
let workTabTracking = Promise.resolve();

/* 동시 프로필 수집의 탭 장부 덮어쓰기 방지 */
function updateWorkTabs(change) {
  const next = workTabTracking.then(async () => {
    const cur = (await chrome.storage.local.get(OPEN_TABS_KEY))[OPEN_TABS_KEY] || [];
    await chrome.storage.local.set({ [OPEN_TABS_KEY]: await change(cur) });
  });
  workTabTracking = next.catch(() => {});
  return next;
}

async function openWorkTab(url) {
  const tab = await chrome.tabs.create({ url, active: false });
  try {
    await updateWorkTabs((cur) => [...cur, tab.id]);
  } catch (error) {
    await chrome.tabs.remove(tab.id).catch(() => {});
    throw error;
  }
  return tab;
}

async function closeWorkTab(tabId) {
  try { await chrome.tabs.remove(tabId); } catch { /* 이미 닫혔으면 무시 */ }
  await updateWorkTabs((cur) => cur.filter((id) => id !== tabId));
}

/** 워커가 다시 뜰 때 지난 실행이 남긴 탭을 닫는다. 사용자가 직접 연 탭은 목록에 없어 안 건드린다 */
async function reapOrphanTabs() {
  let closed = 0;
  await updateWorkTabs(async (cur) => {
    for (const id of cur) {
      try { await chrome.tabs.remove(id); closed += 1; } catch { /* 이미 없음 */ }
    }
    return [];
  });
  if (closed) await note("reap", `고아 탭 ${closed}개 닫음`);
  return closed;
}

reapOrphanTabs();

/**
 * 에이전트가 주소로 연 bridge 탭 (주소에 run 이 붙은 것) 닫기. ext.reload 로 워커가 새로 뜨면 4초 뒤 닫기 타이머가
 * 사라져 남음 (사용자 2026-09-25 "다 쓰면 좀 닫았으면"). 사람이 연 bridge (run 없음) 는 안 건드림.
 * 설치, 갱신 때만. 워커가 깰 때마다 돌리면 막 부르러 온 bridge 탭까지 닫아 응답이 안 감 (같은 날 실측)
 */
async function reapBridgeTabs() {
  let closed = 0;
  try {
    const left = await chrome.tabs.query({ url: ["http://127.0.0.1/*", "http://localhost/*"] });
    for (const t of left) {
      if (/\/karmo-(dev|web)-extension\/bridge\.html\?(.*&)?run=/.test(t.url || "")) {
        try { await chrome.tabs.remove(t.id); closed += 1; } catch { /* 이미 없음 */ }
      }
    }
  } catch { /* tabs.query 실패는 무시 */ }
  if (closed) await note("reap", `bridge 탭 ${closed}개 닫음`);
}
chrome.runtime.onInstalled.addListener(() => { reapBridgeTabs(); });

/**
 * 한 걸음씩 되부르기. MV3 워커는 30초 무활동이면 종료
 * 긴 await 하나면 응답이 영영 안 옴 (2026-09-21 15분 멈춤 실측)
 * @param {string} url 열 주소
 * @param {string | string[]} file 주입할 파일
 * @param {string} fnName done 을 돌려주는 걸음 함수
 * @param {number} [maxSteps] 걸음 상한
 */
async function stepInTab(url, file, fnName, maxSteps) {
  const tab = await openWorkTab(url);
  try {
    try { await chrome.tabs.update(tab.id, { autoDiscardable: false }); } catch { /* 지원 안 하면 그대로 */ }
    await waitLoaded(tab.id);
    const where = { target: { tabId: tab.id }, world: "MAIN" };
    try {
      await within(20000, "inject", chrome.scripting.executeScript({ ...where, files: [].concat(file) }));
    } catch (e) {
      await note("inject-fail", `${url} ${e.message}`);
      return { count: 0, done: true, note: "\uc8fc\uc785 \uc2e4\ud328 " + e.message, rows: [] };
    }
    let last = null;
    for (let i = 0; i < (maxSteps || 90); i += 1) {
      let out;
      try {
        [out] = await within(45000, `step${i}`, chrome.scripting.executeScript({
          ...where,
          func: (n) => globalThis[n](),
          args: [fnName],
        }));
      } catch (e) {
        await note("step-fail", `${url} #${i} ${e.message}`);
        return last || { count: 0, done: true, note: "\uac78\uc74c \uc2e4\ud328 " + e.message, rows: [] };
      }
      last = out && out.result;
      await note("step", `${url} #${i} ${last ? last.count + " " + last.note : "no-result"}`);
      if (!last || last.done) return last;
    }
    return last;
  } finally {
    await closeWorkTab(tab.id);
  }
}

/**
 * 탭 개설 -> 주입 파일 실행 -> 탭 정리
 * @param {string} url 열 주소
 * @param {string} file 주입할 파일
 * @param {string} fnName 그 파일이 전역에 깐 함수 이름
 * @param {string} [world] "MAIN" 이면 페이지와 같은 세계. fetch 를 가로채야 할 때만
 */
async function runInTab(url, file, fnName, world, ready = 'loaded') {
  const tab = await openWorkTab(url);
  try {
    if (ready === 'article-dom') {
      const deadline = Date.now() + 15000;
      let found = false;
      while (Date.now() < deadline) {
        try {
          const [out] = await within(2000, 'embed-dom', chrome.scripting.executeScript({
            target: { tabId: tab.id }, injectImmediately: true,
            func: (expected) => location.href === expected && document.readyState !== 'loading',
            args: [url],
          }));
          if (out?.result) { found = true; break; }
        } catch { /* 초기 빈 문서 또는 이동 중, 다음 DOM 확인 */ }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (!found) throw new Error('글 DOM 준비 시간 초과');
    } else await waitLoaded(tab.id);
    const where = { target: { tabId: tab.id } };
    if (ready === 'article-dom') where.injectImmediately = true;
    if (world) where.world = world;
    await within(20000, "inject", chrome.scripting.executeScript({ ...where, files: [file] }));
    const [out] = await within(60000, "call", chrome.scripting.executeScript({
      ...where,
      func: (n) => globalThis[n](),
      args: [fnName],
    }));
    return out && out.result;
  } finally {
    await closeWorkTab(tab.id);
  }
}

/**
 * WL 에서 빼기, LL 좋아요 취소. 재생목록 탭을 열어 화면 요청 헤더를 잡은 뒤 yt-edit.js 의 ytRemove
 * 한 번에 40개씩 (걸음당 45초 상한, LL 은 250ms 간격)
 * @param {string} list "WL" | "LL"
 * @param {Array<{id:string,setId?:string}>} items
 */
async function youtubeRemove(list, items) {
  if (!/^(WL|LL)$/.test(list)) throw new Error("list 는 WL, LL 만");
  const clean = items.filter((x) => x && /^[\w-]{11}$/.test(String(x.id))).map((x) => ({ id: String(x.id), setId: x.setId ? String(x.setId) : "" }));
  const tab = await openWorkTab("https://www.youtube.com/playlist?list=" + list);
  const done = [];
  const failed = [];
  const trace = [];
  try {
    await waitLoaded(tab.id);
    const where = { target: { tabId: tab.id }, world: "MAIN" };
    await within(20000, "inject", chrome.scripting.executeScript({ ...where, files: ["youtube-history.js", "yt-edit.js"] }));
    for (let i = 0; i < clean.length; i += 40) {
      const part = clean.slice(i, i + 40);
      const [out] = await within(45000, `remove${i}`, chrome.scripting.executeScript({
        ...where,
        func: (l, xs) => globalThis.ytRemove(l, xs),
        args: [list, part],
      }));
      const r = (out && out.result) || { done: [], failed: part.map((x) => ({ id: x.id, why: "결과 없음" })) };
      done.push(...r.done);
      failed.push(...r.failed);
      if (r.trace) trace.push(...r.trace);
      await note("youtube.remove", `${list} ${done.length}/${clean.length}`);
    }
  } finally {
    await closeWorkTab(tab.id);
  }
  return { ok: true, list, done, failed, trace: trace.slice(-20) };
}

/**
 * X 북마크 해제. 북마크 탭을 열어 화면 요청 헤더를 잡은 뒤 x-bookmarks.js 의 xbRemove
 * 걸음당 8건 (건마다 1~2.5초, 45초 상한 안쪽). 한 번에 최대 300건, 넘으면 다음 실행
 * @param {string[]} ids status id
 */
async function xBookmarksRemove(ids) {
  const clean = ids.map(String).filter((x) => /^\d{5,25}$/.test(x)).slice(0, 300);
  const tab = await openWorkTab("https://x.com/i/bookmarks");
  const done = [];
  const failed = [];
  try {
    await waitLoaded(tab.id);
    const where = { target: { tabId: tab.id }, world: "MAIN" };
    await within(20000, "inject", chrome.scripting.executeScript({ ...where, files: ["x-bookmarks.js"] }));
    // 첫 걸음이 화면의 Bookmarks 요청을 기다림 (헤더 확보)
    await within(45000, "init", chrome.scripting.executeScript({ ...where, func: () => globalThis.xbStep() }));
    // 15건은 45초 상한을 넘김 (2026-10-08 실측, 요청 하나 약 1~2초 + 간격). 8건씩
    for (let i = 0; i < clean.length; i += 8) {
      const part = clean.slice(i, i + 8);
      let out = null;
      try {
        [out] = await within(45000, `xb${i}`, chrome.scripting.executeScript({ ...where, func: (xs) => globalThis.xbRemove(xs), args: [part] }));
      } catch (e) {
        // 시간 초과여도 페이지 안에서는 계속 돌았을 수 있음. 실패로 세지 않고 다음 묶음, 부르는 쪽이 다시 읽어 확인
        failed.push(...part.map((id) => ({ id, why: "확인 안 됨 " + e.message })));
        continue;
      }
      const r = (out && out.result) || { done: [], failed: part.map((id) => ({ id, why: "결과 없음" })) };
      done.push(...r.done);
      failed.push(...r.failed);
      await note("x.bookmarksRemove", `${done.length}/${clean.length}`);
      if (r.failed.some((f) => /429/.test(f.why))) break;
    }
  } finally {
    await closeWorkTab(tab.id);
  }
  return { ok: true, done, failed, capped: ids.length > clean.length };
}

/**
 * 핀터레스트 쪽 하나에서 pinterest.js 의 pinScrape(opt). 탭은 끝나면 닫음
 * 레퍼런스 모으기의 "비슷한 핀" (karmo-design collect.mjs --seed). 로그인된 사용자 Edge 라 핀이 안 잠김
 */
async function pinRun(url, opt) {
  const tab = await openWorkTab(url);
  try {
    const where = { target: { tabId: tab.id } };
    /* 로그인 뒤 핀터레스트는 로드 중에 주소를 한 번 더 바꾼다. 그 사이 주입하면 "Frame with ID 0 was removed"
       (2026-09-25 실측). 다시 로드를 기다려 한 번 더 */
    for (let tries = 0; ; tries += 1) {
      await waitLoaded(tab.id);
      await note("pinterest.related", "탭 로드 " + ((await chrome.tabs.get(tab.id).catch(() => ({}))).url || "").slice(0, 60));
      try {
        await within(20000, "inject", chrome.scripting.executeScript({ ...where, files: ["pinterest.js"] }));
        const [out] = await within(90000, "call", chrome.scripting.executeScript({
          ...where,
          func: (o) => globalThis.pinScrape(o),
          args: [opt],
        }));
        return out && out.result;
      } catch (e) {
        if (tries >= 2 || !/Frame with ID|was removed|No frame/i.test(String(e && e.message))) throw e;
        await note("pinterest.related", "주입 다시 " + (tries + 1));
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  } finally {
    await closeWorkTab(tab.id);
  }
}

/**
 * 할 일 받기. 30초마다 로컬 수신기 (`JOB_BASE`) 에 묻고, 있으면 한 단계만 하고 결과를 돌려줌
 *
 * 왜: 에이전트가 bridge 탭을 열어 부르면 Edge 가 앞으로 나와 포커스를 가져감 (사용자 2026-09-25 "포커스는 왜 자꾸
 * 가져가", 2026-09-26 "최종적으로는 포커스를 안 뺏는 형태"). 여기서는 확장이 먼저 묻고 작업 탭은 뒤쪽 탭이라 창을 안 건드림.
 * 긴 작업을 워커 하나가 쥐면 도중에 꺼져 결과가 사라짐 (같은 날 세 판). 한 번 깰 때 짧은 단계 셋까지, 끊기면 수신기가 다시 내줌.
 * 받는 일: `pin.scrape` (핀터레스트 쪽 하나에서 pinScrape), `reload` (확장 다시 읽기, 코드 반영용). 수신기는 127.0.0.1 만
 */
const JOB_BASE = "http://127.0.0.1:17377";
const JOB_ALARM = "karmo.jobs";

async function jobTick() {
  for (let n = 0; n < 3; n += 1) {
    let job;
    try {
      const r = await within(3000, "job", fetch(JOB_BASE + "/job", { cache: "no-store" }));
      if (r.status !== 200) return;
      job = await r.json();
    } catch {
      return; /* 수신기가 안 떠 있음. 평소 상태 */
    }
    if (!job || !job.id) return;
    const done = (body) => fetch(JOB_BASE + "/done/" + encodeURIComponent(job.id), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body || {}),
    }).catch(() => {});
    if (job.kind === "reload") {
      await done({ ok: true, version: chrome.runtime.getManifest().version });
      chrome.runtime.reload();
      return;
    }
    let result;
    try {
      if (job.kind === "pin.scrape" && /^https:\/\/([a-z]+\.)?pinterest\.com\//.test(String(job.url || ""))) {
        result = await pinRun(job.url, job.opt || {});
      } else {
        result = { error: "모르는 일 " + job.kind };
      }
    } catch (e) {
      result = { error: String(e && e.message ? e.message : e) };
    }
    await done(result);
  }
}

/**
 * 부르는 쪽 큐 (v0.17.0). 스크립트가 `QUEUE_BASE` 에 할 일 큐를 열면 확장이 가져가 처리하고 결과를 돌려줌
 *
 * 왜: 스크립트가 bridge 탭과 읽을 쪽을 `Start-Process msedge` 로 열면 탭마다 Edge 가 앞으로 나와 사용자 작업을 가로챔
 * (사용자 2026-09-30). 여기서는 확장이 먼저 묻고, 읽을 쪽은 뒤쪽 탭 (active false) 으로 열었다가 닫음. 창을 앞으로 부르지 않음.
 *
 * 계약. GET `/job` 은 200 JSON `{ id, kind, msg, open }` 또는 204 (할 일 없음). 결과는 POST `/done/<id>` 에 JSON
 * - kind `ext.call`: `msg` 를 bridge 로 부른 것과 같이 처리. 응답 모양도 같음 (`{ ok, ... }`)
 * - `open` 이 있으면 그 주소를 뒤쪽 탭으로 열어 로드를 기다린 뒤 처리하고 닫음. `page.text` 는 그 탭 하나만 읽음
 * - kind `reload`: 결과를 보낸 뒤 확장 다시 읽기
 * - 큐로 부를 수 있는 것은 `QUEUE_TYPES` 뿐 (읽기만). 상태를 바꾸는 것은 bridge 와 키 확인으로만
 *
 * 깨우기는 `JOB_ALARM` (30초). 한 번 깨면 수신기가 떠 있는 동안 1초 간격으로 계속 묻고, 매 바퀴 확장 API 를 불러
 * 워커가 30초 무활동 종료에 걸리지 않게 함. 한 바퀴는 `QUEUE_TICK_MS` 까지, 다음 알람이 이어받음. 수신기가 없으면 한 번 묻고 끝
 */
const QUEUE_BASE = "http://127.0.0.1:17378";
const QUEUE_TYPES = ["ext.version", "page.text", "dash.inspect", "collect.progress", "collect.status", "pinterest.last", "gcp.last", "gcp.read", "youtube.list", "youtube.remove", "x.bookmarks", "x.bookmarksRemove", "x.preview", "gemini.music", "gemini.video", "gemini.resumeMusic", "gemini.resumeVideo", "gemini.research.start", "gemini.research.read", "flow.video", "flow.music"];

async function xPreview(handle, id) {
  if (typeof handle !== "string" || !/^\w{1,15}$/.test(handle) || typeof id !== "string" || !/^\d{1,20}$/.test(id)) {
    throw new Error("Invalid X status");
  }
  const tab = await openWorkTab(`https://x.com/${handle}/status/${id}`);
  try {
    const ready = await waitReady(tab.id, 'article[data-testid="tweet"], [data-testid="error-detail"]', 12000, 6000);
    const current = await chrome.tabs.get(tab.id);
    if (current.url?.startsWith("https://x.com/i/flow/login")) return { ok: false, error: "login" };
    if (!ready.found && !ready.complete) return { ok: false, error: "load incomplete" };
    if (!ready.found) return { ok: false, error: "unavailable", reason: await xPreviewIssue(tab.id) };
    const [read] = await within(10000, "x.preview", chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: "MAIN",
      files: ["x-preview-fields.js", "x-preview.js"],
    }));
    const preview = read?.result;
    return preview?.id === id ? { ok: true, preview } : { ok: false, error: "unavailable", reason: await xPreviewIssue(tab.id) };
  } finally {
    await closeWorkTab(tab.id);
  }
}

async function xPreviewIssue(tabId) {
  const [read] = await within(3000, "x.preview.issue", chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const message = document.querySelector('[data-testid="error-detail"], [data-testid="tweetUnavailable"], [data-testid="emptyState"]')?.textContent || "";
      if (/rate limit|too many requests|요청 한도|요청이 너무/i.test(message)) return "rate-limit";
      if (/account (?:is |has been )?suspended|계정이 정지/i.test(message)) return "suspended";
      if (/these posts are protected|only approved followers|승인된 팔로워만|비공개 게시물/i.test(message)) return "restricted";
      if (/this (?:post|tweet) was deleted|삭제된 (?:게시물|트윗)/i.test(message)) return "removed";
      if (/this (?:post|tweet) doesn.t exist|존재하지 않는 (?:게시물|트윗)/i.test(message)) return "not-found";
      return "unavailable-unconfirmed";
    },
  })).catch(() => []);
  return read?.result || "unavailable-unconfirmed";
}

function xBookmarkQueueResult(result, includePreviews) {
  const source = result?.rows || [];
  const rows = source.map(({ preview, ...row }) => row);
  const payload = { ok: true, count: result?.count || 0, note: result?.note || "", done: result?.done === true, rows };
  if (!includePreviews) return payload;
  const encoder = new TextEncoder();
  // 1 MB broker limit, with room for the result envelope.
  let capacity = 900000 - encoder.encode(JSON.stringify(payload)).length;
  for (const [index, { preview }] of source.entries()) {
    if (!preview) continue;
    const size = encoder.encode(JSON.stringify(preview)).length + 12;
    if (size > capacity) continue;
    rows[index].preview = preview;
    capacity -= size;
  }
  return payload;
}
// youtube.remove 는 상태를 바꾸지만 큐 (127.0.0.1 수신기) 로만 받음. bridge 주소 허용 목록에는 없음
// 정리가 memo 에 push 된 것만 넘기는 판단은 부르는 쪽 (memo scripts/youtube, 사용자 2026-10-07 "정리 한 번 한거는 지우기")
const QUEUE_PARALLEL = 5;
const QUEUE_IDLE_MS = 90000;
const QUEUE_TICK_MS = 240000;
let queueBusy = false;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** 큐 할 일 하나. 결과는 늘 돌려보냄 (실패도 `{ ok: false, error }`) */
async function runQueueJob(job) {
  let result, recovery;
  const onConversation = async (tabId, expectedUrl) => {
    recovery = { tabId, expectedUrl };
    const response = await fetch(QUEUE_BASE + '/progress/' + encodeURIComponent(job.id), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(recovery), signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('Gemini 대화 복구 정보를 저장하지 못함');
  };
  try {
    const msg = (job && job.msg) || {};
    if (job.kind === "reload") {
      await queueDone(job.id, { ok: true, version: chrome.runtime.getManifest().version, reloading: true });
      setTimeout(() => chrome.runtime.reload(), 50);
      return;
    }
    if (job.kind !== "ext.call" || !QUEUE_TYPES.includes(msg.type)) {
      result = { ok: false, error: "큐로 못 부르는 종류 " + job.kind + " " + (msg.type || "") };
    } else if (msg.type === "x.preview") {
      result = await xPreview(msg.handle, msg.id);
    } else if (msg.type === 'flow.video' || msg.type === 'flow.music') {
      result = await runFlowMedia(msg);
    } else if (msg.type === 'gemini.research.start' || msg.type === 'gemini.research.read') {
      result = await runGeminiResearch(msg);
    } else if (msg.type === 'gemini.resumeMusic' || msg.type === 'gemini.resumeVideo') {
      if (!Number.isSafeInteger(msg.tabId)) throw new Error('Gemini 작업 탭 확인 필요');
      const tab = await chrome.tabs.get(msg.tabId);
      const url = new URL(tab.url || 'https://invalid.invalid/');
      if (url.origin !== 'https://gemini.google.com' || !/^\/app\/[^/]+$/.test(url.pathname) || tab.url !== msg.expectedUrl) throw new Error('Gemini 작업 탭 확인 필요');
      recovery = { tabId: tab.id, expectedUrl: url.href };
      const options = { resume: true, expectedUrl: msg.expectedUrl, onConversation: value => onConversation(tab.id, value) };
      result = await (msg.type === 'gemini.resumeMusic' ? geminiMusic(tab.id, '', options) : geminiVideo(tab.id, '', options));
    } else if (msg.type === 'gemini.music' || msg.type === 'gemini.video') {
      // 전용 비초점 창: 비활성 탭의 Gemini 모드 지연과 기존 창의 활성 탭 변경 방지
      const workWindow = await chrome.windows.create({ url: 'https://gemini.google.com/app', focused: false });
      const tab = workWindow.tabs?.[0];
      if (!tab?.id) throw new Error('Gemini 작업 창을 열지 못함');
      await waitLoaded(tab.id);
      const options = { onConversation: value => onConversation(tab.id, value), ...(msg.image ? { image: msg.image } : {}) };
      result = await (msg.type === 'gemini.music' ? geminiMusic(tab.id, msg.prompt, options) : geminiVideo(tab.id, msg.prompt, options));
      // 서버 저장 확인 전까지 결과 탭 보존
    } else if (job.open) {
      if (!/^https?:\/\//.test(String(job.open))) throw new Error("open 은 http 주소만");
      const tab = await openWorkTab(String(job.open));
      try {
        /* ready 가 오면 고정 3초 없이 로드 완료와 본문 요소만 기다림 (v0.18.0). 없으면 예전 대기 */
        let ready = null;
        if (msg.ready) {
          const a = readyArgs(msg);
          ready = await waitReady(tab.id, a.selector, a.capMs, a.graceMs);
        } else await waitLoaded(tab.id);
        if (msg.type === "page.text") {
          const tabs = await readOpenTabs("", msg.maxChars, msg.links, false, msg.images, msg.html, tab.id);
          tabs.forEach((t) => { t.closed = true; if (ready) t.ready = ready; });
          result = { ok: true, tabs };
        } else {
          result = await new Promise((res) => dispatchExt(msg, null, res));
        }
      } finally {
        await closeWorkTab(tab.id);
      }
    } else {
      result = await new Promise((res) => dispatchExt(msg, null, res));
    }
  } catch (e) {
    result = { ok: false, error: String(e && e.message ? e.message : e), ...(recovery ? { recovery } : {}) };
  }
  if (result?.ok && recovery) result.recovery = recovery;
  await queueDone(job.id, result);
}

function queueDone(id, body) {
  return fetch(QUEUE_BASE + "/done/" + encodeURIComponent(id), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body || {}),
  }).catch(() => {});
}

async function queueTick() {
  if (queueBusy) return;
  queueBusy = true;
  const started = Date.now();
  let lastWork = Date.now();
  const running = new Set();
  try {
    while (Date.now() - started < QUEUE_TICK_MS) {
      /* 워커 유지. 확장 API 호출이 무활동 시계를 되돌림 */
      try { await chrome.runtime.getPlatformInfo(); } catch { /* 없어도 진행 */ }
      if (running.size >= QUEUE_PARALLEL) {
        await Promise.race(running);
        continue;
      }
      let job = null;
      let alive = true;
      try {
        const r = await within(3000, "queue", fetch(QUEUE_BASE + "/job", { cache: "no-store" }));
        if (r.status === 200) job = await r.json();
      } catch {
        alive = false; /* 수신기가 안 떠 있음. 평소 상태 */
      }
      if (job && job.id) {
        lastWork = Date.now();
        const p = runQueueJob(job).finally(() => { running.delete(p); lastWork = Date.now(); });
        running.add(p);
        continue;
      }
      if (!running.size && (!alive || Date.now() - lastWork > QUEUE_IDLE_MS)) return;
      await pause(1000);
    }
  } finally {
    await Promise.allSettled([...running]);
    queueBusy = false;
  }
}

if (chrome.alarms) {
  chrome.alarms.create(JOB_ALARM, { periodInMinutes: 0.5 });
  chrome.alarms.onAlarm.addListener((a) => { if (a.name === JOB_ALARM) { jobTick(); queueTick(); } });
}
queueTick();

const PIN_HASH_RE = /^[0-9a-f]{32}$/;
const PIN_PAGE_RE = /^https:\/\/([a-z]+\.)?pinterest\.com\/pin\/[0-9]+\/?$/;

/** 씨앗 (좋다 받은 핀) 마다 핀 쪽을 찾아 아래 비슷한 핀을 줍는다. 씨앗은 12개, 한 씨앗에 80장까지 */
async function pinterestRelated(msg) {
  /* MV3 워커는 5분쯤 지나면 조용히 꺼짐. 씨앗 다섯은 그보다 김 (2026-09-25 첫 판 3분은 끝나고 둘째 판은 결과 없이 사라짐).
     확장 API 를 20초마다 불러 깨워 둠 */
  const keep = setInterval(() => { chrome.runtime.getPlatformInfo(() => {}); }, 20000);
  try {
    return await pinterestRelatedBody(msg);
  } finally {
    clearInterval(keep);
  }
}

async function pinterestRelatedBody(msg) {
  const per = Math.max(1, Math.min(80, Number(msg.per) || 25));
  const out = [];
  const seeds = (Array.isArray(msg.seeds) ? msg.seeds : []).slice(0, 12);
  await note("pinterest.related", "시작 씨앗 " + seeds.length);
  for (const s of seeds) {
    if (!PIN_HASH_RE.test(String(s.key || ""))) continue;
    await note("pinterest.related", s.key.slice(0, 8) + " 찾기");
    let href = String(s.pin || "");
    if (!href && s.q) {
      const r = await pinRun("https://kr.pinterest.com/search/pins/?q=" + encodeURIComponent(String(s.q)), { key: s.key });
      href = (r && r.href) || "";
    }
    href = href.split("?")[0];
    if (!PIN_PAGE_RE.test(href)) {
      out.push({ seed: s.key, error: "핀 쪽 주소를 못 찾음" });
      await note("pinterest.related", s.key + " 핀 쪽 없음");
      continue;
    }
    await note("pinterest.related", s.key.slice(0, 8) + " 핀 쪽 " + href);
    const r = await pinRun(href, { want: per });
    const rows = ((r && r.rows) || []).filter((x) => x.hash !== s.key);
    out.push({ seed: s.key, pin: href, rows });
    await note("pinterest.related", s.key + " " + rows.length);
  }
  return out;
}

/**
 * Google Cloud Console OAuth 클라이언트 화면 (gcp.js). **보이는 탭** 필수 (숨은 탭은 화면을 안 그림).
 * dryRun 이면 원본 칸만 읽기, 아니면 없는 원본만 더하고 저장. 탭은 끝나면 닫음 (keep 이면 남김)
 */
const GCP_CLIENT_RE = /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/;
/* 더할 수 있는 원본은 내 도메인뿐. 남의 사이트가 bridge 를 불러 제 출처를 끼우는 길 차단 */
const GCP_ORIGIN_RE = /^https:\/\/([a-z0-9-]+\.)?mascari4615\.com$/;

async function gcpClient(msg) {
  if (!GCP_CLIENT_RE.test(String(msg.clientId || ""))) throw new Error("clientId 형식 아님");
  const origins = Array.isArray(msg.origins) ? msg.origins.map(String) : [];
  const bad = origins.filter((o) => !GCP_ORIGIN_RE.test(o));
  if (bad.length) throw new Error("허용 안 된 원본: " + bad.join(", "));
  const project = /^[a-z0-9-]+$/.test(String(msg.project || "")) ? "?project=" + msg.project : "";
  const url = "https://console.cloud.google.com/auth/clients/" + msg.clientId + project;
  const tab = await chrome.tabs.create({ url, active: true });
  const cur = (await chrome.storage.local.get(OPEN_TABS_KEY))[OPEN_TABS_KEY] || [];
  await chrome.storage.local.set({ [OPEN_TABS_KEY]: [...cur, tab.id] });
  try {
    await waitLoaded(tab.id);
    const where = { target: { tabId: tab.id } };
    await within(20000, "inject", chrome.scripting.executeScript({ ...where, files: ["gcp.js"] }));
    await note("gcp", "injected " + url);
    const [out] = await within(60000, "call", chrome.scripting.executeScript({
      ...where,
      func: (a) => globalThis.gcpClientStep(a),
      args: [{ origins, dryRun: !!msg.dryRun }],
    }));
    const result = out && out.result;
    /* 응답이 불러간 쪽에 못 닿는 경우가 있어 (2026-09-23 두 번) 결과를 남기고 gcp.last 로 읽게 */
    await chrome.storage.local.set({ "karmo.gcpLast": { at: new Date().toISOString(), result } });
    return result;
  } catch (e) {
    await chrome.storage.local.set({ "karmo.gcpLast": { at: new Date().toISOString(), error: String(e && e.message ? e.message : e) } });
    throw e;
  } finally {
    if (!msg.keep) await closeWorkTab(tab.id);
  }
}

/**
 * Console 화면 하나를 보이는 탭으로 열어 gcp.js 의 함수 하나를 부르고 닫음.
 * 비밀값이 오갈 수 있어 결과를 저장소에 안 남김 (gcp.client 와 다름)
 */
async function gcpOnce(url, fnName, arg, mainHook) {
  const tab = await chrome.tabs.create({ url, active: true });
  const cur = (await chrome.storage.local.get(OPEN_TABS_KEY))[OPEN_TABS_KEY] || [];
  await chrome.storage.local.set({ [OPEN_TABS_KEY]: [...cur, tab.id] });
  try {
    await waitLoaded(tab.id);
    const where = { target: { tabId: tab.id } };
    /* 페이지 세계 (MAIN) 에 응답 가로채기부터. 비밀값은 내부 API 응답에만 온다 */
    if (mainHook) {
      const main = { target: { tabId: tab.id }, world: "MAIN" };
      await within(20000, "inject-main", chrome.scripting.executeScript({ ...main, files: ["gcp.js"] }));
      await within(10000, "hook", chrome.scripting.executeScript({ ...main, func: (n) => globalThis[n](), args: [mainHook] }));
    }
    await within(20000, "inject", chrome.scripting.executeScript({ ...where, files: ["gcp.js"] }));
    const [out] = await within(60000, "call", chrome.scripting.executeScript({
      ...where,
      func: (n, a) => globalThis[n](a),
      args: [fnName, arg || {}],
    }));
    return out && out.result;
  } finally {
    await closeWorkTab(tab.id);
  }
}

function gcpProject(msg) {
  return /^[a-z0-9-]+$/.test(String(msg.project || "")) ? "?project=" + msg.project : "";
}

/**
 * 유튜브 시청 기록 수집 (백그라운드 탭)
 * 자동화 브라우저의 구글 로그인은 차단됨. 이 확장은 사용자 세션 안이라 무관
 * @param {number} rounds 미사용. 걸음 함수가 스스로 멈춤
 */
async function collectYoutubeHistory(rounds) {
  const r = await stepInTab("https://www.youtube.com/feed/history", "youtube-history.js", "ytStep");
  return (r && r.rows) || [];
}
/** X 핸들. 바꾸려면 storage 에 karmo.xHandle 로 넣는다 */
async function xHandle() {
  const v = (await chrome.storage.local.get("karmo.xHandle"))["karmo.xHandle"];
  return v || "Mascari4615";
}

/**
 * 팔로잉과 내가 만든 리스트 멤버를 한 표로
 * 남이 만든 리스트는 안 담는다 (사용자 2026-09-20)
 * @returns {Promise<{rows:Array<object>,notes:string[]}>}
 */
async function collectXAccounts() {
  const me = await xHandle();
  const merged = new Map();
  const add = (rows, kind) => {
    for (const r of rows || []) {
      const cur = merged.get(r.handle);
      if (cur) cur.kind = cur.kind.includes(kind) ? cur.kind : cur.kind + "," + kind;
      else merged.set(r.handle, { handle: r.handle, name: r.name, bio: r.bio, kind });
    }
  };

  const notes = [];
  // 화면 하나에 4분 상한. 없으면 한 갈래가 바퀴를 통째로 잡는다 (2026-09-21 실측)
  const pull = async (url, kind) => {
    let r = null;
    try {
      r = await within(240000, `pull:${kind}`, stepInTab(url, "x-accounts.js", "xStep"));
    } catch (e) {
      notes.push(`${kind} 시간 초과 ${e.message}`);
      return;
    }
    add(r && r.rows, kind);
    notes.push(kind + " " + ((r && r.rows) || []).length + " " + (r ? r.note : "no-response"));
  };

  await chrome.storage.local.set({ "karmo.progress": [] });
  await pull("https://x.com/" + me + "/following", "\ud314\ub85c\uc789");
  // X \uac00 \ubc30\uacbd \ud0ed\uc744 \ud648\uc73c\ub85c \ub418\ub3cc\ub9ac\ub294 \ud310\uc774 \uc11e\uc784. \uc138 \ubc88\uae4c\uc9c0 \ub2e4\uc2dc \uc5f0\ub2e4 (2026-09-21 \uc2e4\uce21)
  let lists = [];
  for (let try_ = 0; try_ < 3 && !lists.length; try_ += 1) {
    try {
      lists = (await runInTab("https://x.com/" + me + "/lists", "x-accounts.js", "collectXOwnedLists", "MAIN")) || [];
    } catch (e) {
      await note("lists-fail", `#${try_} ${e.message}`);
    }
    await note("lists", `#${try_} \ub0b4 \ub9ac\uc2a4\ud2b8 ${lists.length}\uac1c`);
  }
  for (const l of lists || []) {
    await pull("https://x.com/i/lists/" + l.id + "/members", l.name || l.id);
  }
  return { rows: [...merged.values()], notes };
}

/** 열린 탭 본문
 *  - 호스트 권한은 <all_urls>. 사이트 이름은 매니페스트에 없음
 *  - 상시 content script 없음. 이 호출 때만 그 탭
 *  - url 없으면 현재 창의 활성 탭 하나
 *  - onlyTabId 가 있으면 그 탭 하나만. 할 일 큐가 직접 연 작업 탭을 읽을 때. 사용자가 연 같은 주소 탭은 안 건드림
 */
async function readOpenTabs(urlPattern, maxChars, withLinks, closeAfter, withImages, withHtml, onlyTabId) {
  const max = Math.min(Math.max(Number(maxChars) || 20000, 500), 80000);
  const tabs = onlyTabId
    ? [await chrome.tabs.get(onlyTabId)]
    : urlPattern
    ? await chrome.tabs.query({ url: String(urlPattern) })
    : await chrome.tabs.query({ active: true, currentWindow: true });
  const out = [];
  for (const t of tabs.slice(0, 5)) {
    let page = null;
    try {
      /* 확장 재적재 전에 열린 탭은 executeScript 가 끝나지 않음. 8초 상한 */
      [page] = await Promise.race([chrome.scripting.executeScript({
        target: { tabId: t.id },
        func: (n, links, images, html) => ({
          href: location.href,
          title: document.title,
          text: (document.body && document.body.innerText || "").slice(0, n),
          /* 목록 페이지의 글 주소. 본문 글자에는 주소가 없음. links 가 글자면 그 글자가 든 주소만. 최대 300개 */
          links: links
            ? Array.from(document.querySelectorAll("a[href]"))
              .map((a) => ({ href: a.href, text: (a.innerText || "").replace(/\s+/g, " ").trim().slice(0, 200) }))
              .filter((l) => l.text && (typeof links !== "string" || l.href.includes(links)))
              .slice(0, 300)
            : undefined,
          /* 그림 주소. images 가 글자면 그 글자가 든 주소만. 최대 300개 */
          images: images
            ? Array.from(document.images)
              .map((i) => ({ src: i.currentSrc || i.src, w: i.naturalWidth, h: i.naturalHeight }))
              .filter((i) => i.src && (typeof images !== "string" || i.src.includes(images)))
              .slice(0, 300)
            : undefined,
          /* 렌더된 페이지 원본. 재열람 없이 다시 보려는 용도라 통짜로, 400만자 상한 (로컬 저장 전제, 채팅 컨텍스트 아님) */
          html: html ? document.documentElement.outerHTML.slice(0, 4000000) : undefined,
        }),
        args: [max, typeof withLinks === "string" ? withLinks : !!withLinks, typeof withImages === "string" ? withImages : !!withImages, !!withHtml],
      }), new Promise((_, reject) => setTimeout(() => reject(new Error("8초 초과. 확장 재적재 전 탭이면 새로 열기")), 8000))]);
    } catch (e) {
      page = { result: { error: String(e && e.message ? e.message : e) } };
    }
    out.push({ id: t.id, url: t.url, active: t.active, discarded: t.discarded, page: page && page.result });
  }
  /* 다 읽은 탭 닫기. 에이전트가 읽으려고 연 탭이 사람 창에 쌓여 메모리를 먹음 (2026-09-27 사용자 지시). url 패턴이 있을 때만 */
  if (closeAfter && urlPattern) {
    for (const o of out) await chrome.tabs.remove(o.id).catch(() => {});
    out.forEach((o) => { o.closed = true; });
  }
  return out;
}

/** bridge 탭 정리. 에이전트가 주소로 부를 때마다 사람 창에 탭이 하나씩 쌓였다 (2026-09-23, 7개에서 dev 서버 연결이 막힘) */
async function closeBridgeTabs(exceptId) {
  const tabs = await chrome.tabs.query({ url: ["http://127.0.0.1/*", "http://localhost/*"] });
  let n = 0;
  for (const t of tabs) {
    if (t.id === exceptId || !/\/apps\/karmo-dev-extension\/bridge\.html\?run=/.test(t.url || "")) continue;
    try { await chrome.tabs.remove(t.id); n += 1; } catch { /* 이미 닫힘 */ }
  }
  return n;
}

/** 웹페이지(허용 도메인) → 확장 */
let dashPreviewBusy = false;
chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  if (sender.url?.startsWith("https://dash.mascari4615.com/")) {
    if (msg?.type !== "dash.x.preview") return false;
    if (dashPreviewBusy) {
      sendResponse({ ok: false, error: "busy" });
      return false;
    }
    dashPreviewBusy = true;
    xPreview(msg.handle, msg.id).catch(() => ({ ok: false, error: "load incomplete" }))
      .then(sendResponse).finally(() => { dashPreviewBusy = false; });
    return true;
  }
  /* 주소로 부른 bridge 는 결과를 보낸 뒤 탭을 닫는다. bridge 가 closeAfter 를 붙인다 */
  if (msg && msg.closeAfter && sender && sender.tab) {
    const id = sender.tab.id;
    const orig = sendResponse;
    sendResponse = (x) => { orig(x); setTimeout(() => { chrome.tabs.remove(id).catch(() => {}); }, 4000); };
  }
  dispatchExt(msg, sender, sendResponse);
  return true; // 비동기 응답
});

/* 확장 페이지와 아카라이브 콘텐츠 스크립트 전용 입구 */
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (msg?.type === "arca.block.mutate") {
    globalThis.KarmoBlockStore.apply(msg.command).then((result) => sendResponse({ ok: true, ...result }),
      (error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (msg?.type === "arca.liked.open" || msg?.type === "arca.settings.open") {
    sendResponse({ ok: false, error: '아카라이브 기능은 KarmoLab 팝업에서 여세요.' });
    return true;
  }
  if (msg?.type !== "arca.liked.read" && msg?.type !== "arca.embed.read") return false;
  dispatchExt(msg, sender, sendResponse);
  return true;
});

/** 메시지 한 건 처리. bridge 탭 (onMessageExternal) 과 할 일 큐 (queueTick) 가 같이 쓴다 */
function dispatchExt(msg, sender, sendResponse) {
  (async () => {
    try {
      if (msg?.type?.startsWith('arca.')) {
        throw new Error('아카라이브 기능은 KarmoLab 팝업을 사용하세요.');
      }
      if (msg?.type === "page.text") {
        if (msg.ready && msg.url) { const a = readyArgs(msg); await waitPatternReady(msg.url, a.selector, a.capMs); }
        sendResponse({ ok: true, tabs: await readOpenTabs(msg.url, msg.maxChars, msg.links, msg.close, msg.images, msg.html) });
        return;
      }
      if (msg?.type === "dash.inspect") {
        /* 사람 창의 dash 탭이 어떤 판을 싣고 있나. 읽기만. 탭을 바꾸거나 누르지 않는다 */
        const tabs = await chrome.tabs.query({ url: ["https://dash.mascari4615.com/*"] });
        const out = [];
        for (const t of tabs) {
          let page = null;
          try {
            [page] = await chrome.scripting.executeScript({
              target: { tabId: t.id },
              func: () => ({
                href: location.href,
                scripts: Array.from(document.scripts).map((s) => s.src).filter(Boolean),
                strip: Array.from(document.querySelectorAll(".myd-strip .myd-item .myd-label")).map((x) => x.textContent),
                title: (document.querySelector(".myd-title") || {}).textContent || "",
              }),
            });
          } catch (e) { page = { result: { error: String(e && e.message ? e.message : e) } }; }
          out.push({ id: t.id, url: t.url, active: t.active, discarded: t.discarded, page: page && page.result });
        }
        sendResponse({ ok: true, tabs: out });
        return;
      }
      if (msg?.type === "bridge.cleanup") {
        sendResponse({ ok: true, closed: await closeBridgeTabs(sender && sender.tab && sender.tab.id) });
        return;
      }
      if (msg?.type === "bookmarks.list") {
        sendResponse({ ok: true, items: await listBookmarks() });
      } else if (msg?.type === "bookmarks.remove") {
        const ids = Array.isArray(msg.ids) ? msg.ids : [];
        if (!ids.length) throw new Error("ids 가 비었다");
        const result = await removeBookmarks(ids);
        sendResponse({ ok: true, ...result, remaining: (await listBookmarks()).length });
      } else if (msg?.type === "bookmarks.listAll") {
        sendResponse({ ok: true, items: await listAll() });
      } else if (msg?.type === "bookmarks.removeTree") {
        const ids = Array.isArray(msg.ids) ? msg.ids : [];
        if (!ids.length) throw new Error("ids 가 비었다");
        sendResponse({ ok: true, ...(await removeTrees(ids)), remaining: (await listAll()).length });
      } else if (msg?.type === "bookmarks.pruneEmptyFolders") {
        const removed = await pruneEmptyFolders();
        sendResponse({ ok: true, removed, remaining: (await listAll()).length });
      } else if (msg?.type === "youtube.list") {
        // 나중에 볼 동영상 (WL), 좋아요 (LL). 큐로 부르면 줄을 바로 돌려줌 (732줄 약 110KB, 큐 POST 는 유실 없음)
        if (!/^(WL|LL)$/.test(String(msg.list))) throw new Error("list 는 WL, LL 만");
        const r = await stepInTab("https://www.youtube.com/playlist?list=" + msg.list, "youtube-history.js", "ytStep", 200);
        sendResponse({ ok: true, list: msg.list, count: (r && r.count) || 0, note: r && r.note, rows: (r && r.rows) || [] });
      } else if (msg?.type === "youtube.remove") {
        sendResponse(await youtubeRemove(String(msg.list), Array.isArray(msg.items) ? msg.items : []));
      } else if (msg?.type === "x.bookmarks") {
        const r = await stepInTab("https://x.com/i/bookmarks", ["x-preview-fields.js", "x-bookmarks.js"], "xbStep", 120);
        sendResponse(xBookmarkQueueResult(r, msg.preview === true));
      } else if (msg?.type === "x.bookmarksRemove") {
        sendResponse(await xBookmarksRemove(Array.isArray(msg.ids) ? msg.ids : []));
      } else if (msg?.type === "youtube.history") {
        const rows = await collectYoutubeHistory(msg.rounds);
        sendResponse({ ok: true, count: rows.length, rows });
      } else if (msg?.type === "ytmusic.history") {
        // \ubb34\uac70\uc6b4 \uc751\ub2f5\uc740 \uc720\uc2e4\ub41c\ub2e4. \ud30c\uc77c\ub85c
        (async () => {
          try {
            const r = await stepInTab("https://music.youtube.com/history", "ytmusic-history.js", "ytmStep");
            const out = await dumpTsv("ytmusic-history", (r && r.rows) || []);
            await chrome.storage.local.set({ "karmo.lastYtm": { at: new Date().toISOString(), file: out.file, count: out.count, note: r && r.note } });
          } catch (e) {
            await chrome.storage.local.set({ "karmo.lastYtm": { at: new Date().toISOString(), error: String(e && e.message ? e.message : e) } });
          }
        })();
        sendResponse({ ok: true, started: true });
      } else if (msg?.type === "ytmusic.playlists") {
        const r = await runInTab("https://music.youtube.com/library/playlists", "ytmusic-history.js", "ytmPlaylists", "MAIN");
        sendResponse({ ok: true, count: (r || []).length, rows: r });
      } else if (msg?.type === "ytmusic.playlist") {
        // 무거운 응답은 유실된다. 파일로
        (async () => {
          try {
            const url = "https://music.youtube.com/playlist?list=" + msg.list;
            const r = await stepInTab(url, "ytmusic-history.js", "ytmPlaylistStep", 200);
            const out = await dumpTsv("ytmusic-playlist", (r && r.rows) || []);
            await chrome.storage.local.set({ "karmo.lastPl": { at: new Date().toISOString(), list: msg.list, file: out.file, count: out.count, note: r && r.note } });
          } catch (e) {
            await chrome.storage.local.set({ "karmo.lastPl": { at: new Date().toISOString(), error: String(e && e.message ? e.message : e) } });
          }
        })();
        sendResponse({ ok: true, started: true });
      } else if (msg?.type === "youtube.playlist") {
        // \uc77c\ubc18 \uc720\ud29c\ube0c \ucabd\uc740 ytInitialData \uc640 browse \uc774\uc5b4\ubc1b\uae30\uac00 \uba39\ub294\ub2e4
        (async () => {
          try {
            const url = "https://www.youtube.com/playlist?list=" + msg.list;
            const r = await stepInTab(url, "youtube-history.js", "ytStep", 200);
            const out = await dumpTsv("youtube-playlist", (r && r.rows) || []);
            await chrome.storage.local.set({ "karmo.lastPl": { at: new Date().toISOString(), list: msg.list, file: out.file, count: out.count, note: r && r.note } });
          } catch (e) {
            await chrome.storage.local.set({ "karmo.lastPl": { at: new Date().toISOString(), error: String(e && e.message ? e.message : e) } });
          }
        })();
        sendResponse({ ok: true, started: true });
      } else if (msg?.type === "ytmusic.playlistLast") {
        sendResponse({ ok: true, last: (await chrome.storage.local.get("karmo.lastPl"))["karmo.lastPl"] || null });
      } else if (msg?.type === "ytmusic.last") {
        sendResponse({ ok: true, last: (await chrome.storage.local.get("karmo.lastYtm"))["karmo.lastYtm"] || null });
      } else if (msg?.type === "chzzk.follows") {
        const r = await runInTab("https://chzzk.naver.com/", "follows.js", "collectChzzkFollows");
        sendResponse({ ok: true, count: (r && r.rows || []).length, total: r && r.total, rows: r && r.rows });
      } else if (msg?.type === "soop.favorites") {
        const rows = await runInTab("https://www.sooplive.com/my/favorite", "follows.js", "collectSoopFavorites");
        sendResponse({ ok: true, count: (rows || []).length, rows });
      } else if (msg?.type === "x.accounts") {
        const r = await collectXAccounts();
        sendResponse({ ok: true, count: r.rows.length, notes: r.notes, rows: r.rows });
      } else if (msg?.type === "collect.all") {
        // 무거운 일의 응답은 유실된다 (2026-09-21 실측). 결과는 collect.status 로
        collectAll();
        sendResponse({ ok: true, started: true });
      } else if (msg?.type === "x.one") {
        const r = await stepInTab(msg.url, "x-accounts.js", "xStep", msg.steps || 3);
        sendResponse({ ok: true, result: r });
      } else if (msg?.type === "x.dump") {
        // \ubb34\uac70\uc6b4 \uc751\ub2f5\uc740 \uc720\uc2e4\ub41c\ub2e4. \ud30c\uc77c\ub85c \ub5a8\uad74\uace0 \ud30c\uc77c\ub85c \ud655\uc778
        (async () => {
          try {
            const r = await collectXAccounts();
            const out = await dumpTsv("x-accounts", r.rows);
            await chrome.storage.local.set({ "karmo.lastX": { at: new Date().toISOString(), file: out.file, count: out.count, notes: r.notes } });
          } catch (e) {
            await chrome.storage.local.set({ "karmo.lastX": { at: new Date().toISOString(), error: String(e && e.message ? e.message : e) } });
          }
        })();
        sendResponse({ ok: true, started: true });
      } else if (msg?.type === "x.last") {
        sendResponse({ ok: true, last: (await chrome.storage.local.get("karmo.lastX"))["karmo.lastX"] || null });
      } else if (msg?.type === "collect.forget") {
        // 알람 발화 측정용. 가드 비우기
        await chrome.storage.local.remove(STATE_KEY);
        sendResponse({ ok: true, forgot: true });
      } else if (msg?.type === "collect.progress") {
        sendResponse({ ok: true, lines: (await chrome.storage.local.get("karmo.progress"))["karmo.progress"] || [] });
      } else if (msg?.type === "collect.status") {
        let alarms = "\uc54c\ub78c API \uc5c6\uc74c";
        if (chrome.alarms) {
          try {
            const got = await within(5000, "alarms", chrome.alarms.getAll());
            alarms = got.map((a) => ({ name: a.name, every: a.periodInMinutes, next: new Date(a.scheduledTime).toISOString() }));
          } catch (e) {
            alarms = "\uc54c\ub78c \uc77d\uae30 \uc2e4\ud328 " + e.message;
          }
        }
        sendResponse({
          ok: true,
          last: (await chrome.storage.local.get(STATE_KEY))[STATE_KEY] || null,
          alarms,
        });
      } else if (msg?.type === "pinterest.related") {
        /* 무거운 일. 시작만 알리고 결과는 pinterest.last 로 (collect.all 과 같은 까닭) */
        /* 끝나면 notify (로컬 수신기) 로 결과를 밀어줌. 부르는 쪽이 bridge 탭을 되풀이해 열며 묻지 않게
           (사용자 2026-09-25 "포커스는 왜 자꾸 가져가", "정신없어") */
        const notify = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(String(msg.notify || "")) ? msg.notify : "";
        (async () => {
          let last;
          try {
            last = { at: new Date().toISOString(), result: await pinterestRelated(msg) };
          } catch (e) {
            last = { at: new Date().toISOString(), error: String(e && e.message ? e.message : e) };
          }
          await chrome.storage.local.set({ "karmo.lastPin": last });
          if (notify) {
            try { await fetch(notify, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(last) }); } catch { /* 수신기가 먼저 닫힘 */ }
          }
        })();
        sendResponse({ ok: true, started: true });
      } else if (msg?.type === "pinterest.last") {
        sendResponse({ ok: true, last: (await chrome.storage.local.get("karmo.lastPin"))["karmo.lastPin"] || null });
      } else if (msg?.type === "gcp.last") {
        sendResponse({ ok: true, last: (await chrome.storage.local.get("karmo.gcpLast"))["karmo.gcpLast"] || null });
      } else if (msg?.type === "gcp.secret") {
        if (!GCP_CLIENT_RE.test(String(msg.clientId || ""))) throw new Error("clientId 형식 아님");
        const url = "https://console.cloud.google.com/auth/clients/" + msg.clientId + gcpProject(msg);
        sendResponse({ ok: true, result: await gcpOnce(url, "gcpAddSecretStep", {}, "gcpHookSecret") });
      } else if (msg?.type === "gcp.read") {
        /* 읽기 전용. Google 인증 플랫폼의 정해진 화면만 */
        let page = "";
        if (["branding", "audience", "overview", "scopes"].includes(msg.page)) page = msg.page;
        else if (msg.page === "client" && GCP_CLIENT_RE.test(String(msg.clientId || ""))) page = "clients/" + msg.clientId;
        if (!page) throw new Error("모르는 화면: " + msg.page);
        const url = "https://console.cloud.google.com/auth/" + page + gcpProject(msg);
        sendResponse({ ok: true, result: await gcpOnce(url, "gcpReadStep") });
      } else if (msg?.type === "gcp.secretRow") {
        if (!GCP_CLIENT_RE.test(String(msg.clientId || ""))) throw new Error("clientId 형식 아님");
        const url = "https://console.cloud.google.com/auth/clients/" + msg.clientId + gcpProject(msg);
        sendResponse({ ok: true, result: await gcpOnce(url, "gcpSecretRowStep", { suffix: msg.suffix, action: msg.action }) });
      } else if (msg?.type === "gcp.branding") {
        /* 링크는 내 도메인만 */
        const okUrl = (u) => /^https:\/\/([a-z0-9-]+\.)?mascari4615\.com(\/[A-Za-z0-9\/_-]*)?$/.test(String(u || ""));
        if (!okUrl(msg.homepage) || !okUrl(msg.privacy)) throw new Error("허용 안 된 링크");
        const url = "https://console.cloud.google.com/auth/branding" + gcpProject(msg);
        sendResponse({ ok: true, result: await gcpOnce(url, "gcpBrandingStep", { homepage: msg.homepage, privacy: msg.privacy }) });
      } else if (msg?.type === "gcp.audience") {
        const url = "https://console.cloud.google.com/auth/audience" + gcpProject(msg);
        sendResponse({ ok: true, result: await gcpOnce(url, "gcpAudienceStep", { publish: !!msg.publish }) });
      } else if (msg?.type === "gcp.client") {
        sendResponse({ ok: true, result: await gcpClient(msg) });
      } else if (msg?.type === "queue.wake") {
        const origin = new URL(sender?.url || 'http://invalid').origin;
        if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) throw new Error('local queue wake only');
        void queueTick();
        sendResponse({ ok: true, version: chrome.runtime.getManifest().version });
      } else if (msg?.type === "ext.version") {
        const m = chrome.runtime.getManifest();
        sendResponse({ ok: true, version: m.version, name: m.name });
      } else if (msg?.type === "ext.reload") {
        // 언팩 확장은 reload 시 디스크에서 다시 읽는다 = 코드 갱신 반영.
        sendResponse({ ok: true, reloading: true });
        setTimeout(() => chrome.runtime.reload(), 50);
      } else {
        sendResponse({ ok: false, error: `모르는 type: ${msg?.type}` });
      }
    } catch (e) {
      sendResponse({ ok: false, error: String(e && e.message ? e.message : e) });
    }
  })();
}
