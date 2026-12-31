/**
 * 목표 보기 (옛 목표 방 `goals`). 게임 로비 + 임무 창. 플래너의 보기 하나로 들어감 (2026-12-02 사용자 "목표, 오늘 페이지는 플래너로 병합")
 *
 * 따로 방이 아니다. 패널 등록은 없고 `mountGoals(ctx)` 를 플래너가 보기 전환에서 부른다. 옛 주소 `#goals` 는
 * 셸의 별칭표가 `#planner/goals` 로 보냄. 읽고 쓰는 데이터와 이벤트 형식은 그대로.
 *
 * (옛 커리어 방 자리였음)
 * 시안 L4 (memo `notes/mydash/design/skill-bench/lobby2-build.mjs`, 사용자 2026-09-26 "L4?", "일단 구현해보자").
 * 로비는 담당 캐릭터 (알리사) 가 화면을 채우고 UI 는 가장자리에만. 사용자 "카드가 캐릭터를 많이 가려서" (L5 기각 이유)
 *
 * ## 읽는 것
 *
 * - `data/goals/goals.json` (schema `goals/1`). 가지, 주마다 할 일, 한 것. 정본은 memo `life/goals.md`, 이 파일은 사람이 고침
 * - 이벤트 브랜치 `goals/events/<YYYY-MM>/<epoch>-<device6>-<nonce4>.json`. 북마크와 같은 추가 전용
 *
 * ## 이벤트 (v 1)
 *
 * | type | target | value | 뜻 |
 * | --- | --- | --- | --- |
 * | `todo.add` | 새 할 일 id | `{ branch, text }` | `week` 주에 할 일 하나 |
 * | `todo.check` | 할 일 id | boolean | 끝남 또는 되돌림. 마지막 것이 이김 |
 * | `want.add` | 새 id | 글 한 줄 | 하고 싶은 것 |
 * | `rest` | 주 (월요일 날짜) | boolean | 그 주 쉬기. 벌 없음 |
 * | `step` | 가지 id | 글 한 줄 | 다음 단계 고침 |
 *
 * ## 안 하는 것
 *
 * - 레벨 규칙은 미정 (사용자 결정 전). 화면은 "Lv -"
 * - 캐릭터 대사 없음. 누르면 살짝 움직일 뿐 (욘 표정은 성적과 안 묶음, 2026-09-25 결정과 같은 결)
 * - 지어낸 문구 없음. 빈 것은 빈 채로
 */
import { esc } from "./kit";
import type { DashPanelCtx, DashRepoWrite } from "./kit";
import { t, loadNamespace } from "../../lib/i18n";
import { effectOn } from "./motion";
import { hasTyped, scrollMarks, typingIn, whenIdle } from "./fresh";

const DATA_PATH = "data/goals/goals.json";
const EVENTS_DIR = "goals/events";

const mountGoals = (function (): (ctx: DashPanelCtx<DashRepoWrite>) => Promise<void> {
  "use strict";

  type Branch = {
    id: string;
    name: string;
    icon?: string;
    color?: string;
    step?: string;
    due?: string | null;
  };
  type Todo = { id: string; branch: string; text: string };
  type DoneRow = { date: string; branch: string; text: string };
  type Goals = {
    schema?: string;
    branches?: Branch[];
    weeks?: Record<string, { todos?: Todo[] }>;
    done?: DoneRow[];
  };
  type Ev = {
    v: 1;
    type: string;
    target: string;
    value: unknown;
    week?: string;
    at: number;
    dev?: string;
  };

  const IMG = "/apps/karmolab/img/widgets/mydash/goals/";
  const BANNER_IMG = "/apps/karmolab/img/widgets/mydash/yawn-stand.webp";
  const KST_MS = 9 * 3600000;
  const DAY_MS = 86400000;
  const READ_LIMIT = 6;
  const COLORS = ["o", "b", "p", "g", "r"];

  /* ── 날짜. 전부 KST ── */
  function kstDate(ms: number): Date {
    return new Date(ms + KST_MS);
  }
  function ymd(d: Date): string {
    return d.toISOString().slice(0, 10);
  }
  /** 이번 주 월요일 (KST) */
  function weekOf(ms: number): string {
    const d = kstDate(ms);
    const back = (d.getUTCDay() + 6) % 7;
    return ymd(new Date(d.getTime() - back * DAY_MS));
  }
  function addDays(day: string, n: number): string {
    return ymd(new Date(Date.parse(day + "T00:00:00Z") + n * DAY_MS));
  }
  function md(day: string): string {
    return Number(day.slice(5, 7)) + "/" + Number(day.slice(8, 10));
  }
  /** "9월 넷째 주". 그 주 월요일이 속한 달, 달의 몇 번째 월요일 */
  function weekName(monday: string): string {
    const nth = Math.floor((Number(monday.slice(8, 10)) - 1) / 7);
    const words = ["첫째", "둘째", "셋째", "넷째", "다섯째"];
    return t(
      "mydash.gl.weekName",
      { m: Number(monday.slice(5, 7)), n: words[nth] },
      "{m}월 {n} 주",
    );
  }
  function dday(due: string | null | undefined, now: number): string {
    if (!due) return "";
    const left = Math.round(
      (Date.parse(due + "T00:00:00Z") -
        Date.parse(ymd(kstDate(now)) + "T00:00:00Z")) /
        DAY_MS,
    );
    return left >= 0 ? "D-" + left : "D+" + -left;
  }

  function color(c: string | undefined): string {
    return COLORS.indexOf(c || "") >= 0 ? (c as string) : "o";
  }
  function icon(name: string | undefined, cls = ""): string {
    const n = (name || "branch").replace(/[^a-z]/g, "");
    return (
      '<i class="gl-ic' +
      (cls ? " " + cls : "") +
      '" style="--gl-m:url(' +
      IMG +
      n +
      '.png)"></i>'
    );
  }

  /* ── 이벤트 ── */
  function isEv(raw: unknown): raw is Ev {
    const e = raw as Ev;
    return (
      !!e &&
      e.v === 1 &&
      typeof e.type === "string" &&
      typeof e.target === "string" &&
      typeof e.at === "number"
    );
  }

  async function mapLimit<T, R>(
    items: T[],
    limit: number,
    fn: (x: T) => Promise<R>,
  ): Promise<R[]> {
    const out: R[] = new Array(items.length);
    let next = 0;
    async function worker(): Promise<void> {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(limit, items.length) }, worker),
    );
    return out;
  }

  async function loadEvents(repo: DashRepoWrite): Promise<Ev[]> {
    const ref = repo.eventsBranch;
    const entries = await repo.tree(ref).catch(() => []);
    const want = entries.filter(
      (e) =>
        e.type === "file" &&
        e.path.indexOf(EVENTS_DIR + "/") === 0 &&
        /\.json$/i.test(e.name),
    );
    const read = await mapLimit(want, READ_LIMIT, (f) =>
      repo.readJson<unknown>(f.path, { ref }).catch(() => null),
    );
    return read.filter(isEv).sort((a, b) => a.at - b.at);
  }

  const STYLE_ID = "mydash-goals-style";
  function ensureStyle(): void {
    if (document.getElementById(STYLE_ID)) return;
    const el = document.createElement("style");
    el.id = STYLE_ID;
    /* 색과 글자 크기는 dash.css 의 --gl-* 와 --font-size-* 토큰. 여기는 자리와 크기만 */
    el.textContent = [
      ".gl{--gl-o:var(--gl-c-o);--gl-b:var(--gl-c-b);--gl-p:var(--gl-c-p);--gl-g:var(--gl-c-g);--gl-r:var(--gl-c-r);color:var(--text-primary)}",
      ".gl-ic{display:inline-block;width:var(--gl-s,28px);height:var(--gl-s,28px);flex:none;background:var(--gl-icc,var(--gl-ink));",
      "-webkit-mask:var(--gl-m) center/contain no-repeat;mask:var(--gl-m) center/contain no-repeat}",
      ".gl [data-c=o]{--c:var(--gl-o)}.gl [data-c=b]{--c:var(--gl-b)}.gl [data-c=p]{--c:var(--gl-p)}.gl [data-c=g]{--c:var(--gl-g)}.gl [data-c=r]{--c:var(--gl-r)}",
      ".gl button{font:inherit;color:inherit;cursor:pointer}",
      ".gl-bar{height:6px;background:var(--gl-cell);overflow:hidden}.gl-bar i{display:block;height:100%;background:var(--accent);transition:width .2s}",
      /* 로비. PC 는 플래너 칸 (.pl-pane) 전체를 덮는 층 위에 가장자리 UI. 플래너 보기 하나라 칸 안에 가둔다 */
      ".gl-ch{display:none}",
      "@media(min-width:900px){",
      ".gl{position:absolute;inset:0;overflow:hidden;z-index:1;pointer-events:none}",
      ".gl>*{pointer-events:auto}",
      ".gl-ch{display:block;position:absolute;left:30%;top:20px;height:150%;pointer-events:auto;cursor:pointer;transition:transform .25s;filter:drop-shadow(0 10px 30px var(--gl-shade))}",
      ".gl-ch.bump{transform:translateY(-10px)}",
      ".gl-plate{position:absolute;left:24px;top:10px;height:52px;display:flex;align-items:center;background:linear-gradient(100deg,var(--gl-navy),var(--gl-blue));color:var(--gl-on);",
      "backdrop-filter:var(--dash-blur);box-shadow:var(--dash-shadow);padding:0 24px 0 0}",
      ".gl-plate .wn{height:100%;padding:0 14px;display:flex;flex-direction:column;justify-content:center;align-items:center;background:var(--gl-on-veil);font-size:var(--font-size-3xs);line-height:1}",
      ".gl-plate .wn b{font-size:var(--font-size-display-sm);line-height:1}",
      ".gl-plate .nm{padding-left:12px;display:flex;flex-direction:column;gap:4px}.gl-plate .nm b{font-size:var(--font-size-sm)}",
      ".gl-plate small{font-size:var(--font-size-2xs);display:flex;align-items:center;gap:8px}",
      ".gl-plate .gl-bar{width:120px;height:5px;background:var(--gl-on-veil2)}.gl-plate .gl-bar i{background:var(--gl-on)}",
      ".gl-res{position:absolute;right:24px;top:16px;display:flex;gap:10px}",
      ".gl-r{display:flex;align-items:center;justify-content:center;gap:8px;height:44px;padding:0 14px;min-width:96px;background:var(--dash-glass);backdrop-filter:var(--dash-blur);border:0;font-weight:700;font-size:var(--font-size-sm)}",
      ".gl-r .gl-ic{--gl-s:24px}",
      ".gl-quick{position:absolute;left:24px;top:100px;display:grid;grid-template-columns:repeat(2,64px);gap:14px 6px}",
      ".gl-qb{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:56px;border:0;background:none;",
      "text-shadow:0 0 6px var(--dash-glass-strong)}.gl-qb .gl-ic{--gl-s:46px}",
      ".gl-rest{position:absolute;right:24px;top:96px;width:76px;height:76px;border-radius:50%;border:0;background:var(--dash-glass-strong);",
      "display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-weight:900;font-size:var(--font-size-2xs);box-shadow:0 6px 18px var(--gl-shade)}",
      ".gl-rest .gl-ic{--gl-s:36px}.gl-rest.on{background:var(--dash-on);color:var(--gl-on)}.gl-rest.on .gl-ic{--gl-icc:var(--gl-on)}",
      ".gl-banner{position:absolute;left:24px;bottom:112px;width:360px;height:150px;overflow:hidden;box-shadow:0 8px 24px var(--gl-shade);",
      "background:linear-gradient(110deg,var(--gl-navy),var(--gl-blue));color:var(--gl-on)}",
      ".gl-bn{position:absolute;inset:0;opacity:0;transition:opacity .5s;display:flex;align-items:flex-end;border:0;background:none;padding:0;width:100%;text-align:left}.gl-bn.on{opacity:1}",
      ".gl-bn img{position:absolute;right:-10px;top:-20px;height:240px}",
      ".gl-bn>.gl-ic{position:absolute;right:30px;top:24px;--gl-s:96px;--gl-icc:var(--gl-on-veil3)}",
      ".gl-bt{position:relative;padding:12px 16px;display:flex;flex-direction:column;gap:2px;background:linear-gradient(90deg,var(--gl-shade),transparent)}",
      ".gl-bt b{font-size:var(--font-size-title);font-weight:900}",
      ".gl-bn em{position:absolute;left:12px;top:10px;font-style:normal;font-weight:900;font-size:var(--font-size-sm);background:var(--c);color:var(--k-n0);padding:3px 10px}",
      ".gl-dots{position:absolute;right:10px;bottom:8px;display:flex;gap:5px}.gl-dots i{width:8px;height:8px;border-radius:50%;background:var(--gl-on-veil2)}.gl-dots i.on{background:var(--gl-on)}",
      ".gl .gl-quest{color:var(--k-n0)}.gl-quest{position:absolute;right:24px;bottom:110px;width:260px;height:96px;border:0;text-align:left;",
      "background:linear-gradient(180deg,var(--k-n5),color-mix(in srgb,var(--k-n5) 60%,var(--k-n4)));box-shadow:0 8px 24px var(--gl-shade);",
      "padding:14px 18px;display:grid;grid-template-columns:auto 1fr;gap:6px 14px;align-items:center}",
      ".gl-quest .gl-ic{--gl-s:56px;--gl-icc:var(--k-n0);grid-row:1/3}",
      ".gl-quest b{font-size:var(--font-size-display-md);font-weight:900;line-height:1}",
      ".gl-quest small{display:flex;align-items:center}.gl-quest .gl-bar{flex:1;background:color-mix(in srgb,var(--k-n0) 16%,transparent)}.gl-quest .gl-bar i{background:var(--k-core-hi)}.gl-quest.rest{opacity:.6}",
      ".gl-nav{position:absolute;left:0;right:0;bottom:0;height:96px;display:flex;align-items:flex-end;gap:4px;padding:0 24px 10px;",
      "background:linear-gradient(transparent,var(--dash-glass-strong) 55%)}",
      ".gl-nv{width:72px;min-height:56px;display:flex;flex-direction:column;align-items:center;justify-content:center;border:0;background:none}",
      ".gl-nv .gl-ic{--gl-s:42px;--gl-icc:var(--c)}",
      ".gl-nav .sp{flex:1}.gl-clock{font-size:var(--font-size-2xs);color:var(--text-secondary);padding:0 12px 4px 0}",
      "}",
      /* 폰: 로비 없이 버튼 줄 */
      "@media(max-width:899px){.gl-plate,.gl-res,.gl-quick,.gl-rest,.gl-banner,.gl-quest,.gl-nav{margin:0 0 10px}",
      ".gl-res,.gl-quick,.gl-nav{display:flex;flex-wrap:wrap;gap:8px}.gl-plate{display:flex;gap:10px;padding:10px;background:var(--gl-navy);color:var(--gl-on)}",
      ".gl-r,.gl-qb,.gl-nv,.gl-rest,.gl-quest{display:flex;align-items:center;justify-content:center;gap:6px;min-width:44px;min-height:44px;padding:8px 10px;border:0;background:var(--dash-glass-strong)}",
      ".gl-banner,.gl-clock{display:none}.gl-ic{--gl-s:22px}}",
      /* 임무 창 */
      ".gl-dim{position:fixed;inset:0;z-index:20;background:var(--gl-shade);display:none;pointer-events:auto}.gl-dim.show{display:block}",
      ".gl-win{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(1140px,94vw);height:min(720px,88vh);background:var(--dash-paper);box-shadow:var(--dash-shadow);",
      "display:grid;grid-template-columns:76px 1fr;grid-template-rows:64px 1fr}",
      ".gl-wh{grid-column:1/-1;display:flex;align-items:center;gap:12px;padding:0 20px;background:linear-gradient(100deg,var(--gl-navy),var(--gl-blue));color:var(--gl-on)}",
      ".gl-wh .gl-ic{--gl-icc:var(--gl-on);--gl-s:30px}.gl-sp{flex:1}",
      ".gl-wh button{border:0;background:none;color:var(--gl-on);font-size:var(--font-size-display-sm)}",
      ".gl-tabs{background:var(--dash-well);padding:12px 0;overflow:auto}",
      ".gl-tab{display:flex;align-items:center;justify-content:center;width:100%;min-height:56px;border:0;background:none;padding:12px 0;",
      "font-size:var(--font-size-sm);font-weight:700;color:var(--text-secondary)}",
      ".gl-tab .gl-ic{--gl-s:26px;opacity:.75}.gl-tab.on{color:var(--dash-on-ink);background:var(--dash-on);box-shadow:var(--dash-mark-side)}.gl-tab.on .gl-ic{opacity:1;--gl-icc:var(--dash-on-ink)}",
      ".gl-pane{padding:20px 26px;overflow:auto;display:none}.gl-pane.on{display:block}",
      ".gl-meta{display:flex;align-items:center;gap:12px;color:var(--text-secondary);margin-bottom:12px;font-weight:700}.gl-meta .gl-bar{flex:1;height:8px}",
      ".gl-td{display:flex;align-items:center;gap:12px;padding:12px 14px;margin-bottom:8px;background:var(--gl-veil);border-left:5px solid var(--c);",
      "cursor:pointer;font-size:var(--font-size-sm)}",
      ".gl-td input{width:22px;height:22px;accent-color:var(--accent);cursor:pointer}",
      ".gl-td span{flex:1}.gl-td em{font-style:normal;color:var(--text-secondary);display:flex;align-items:center}",
      ".gl-td em .gl-ic{--gl-s:20px;--gl-icc:var(--c)}.gl-td.done span{color:var(--text-tertiary);text-decoration:line-through}",
      ".gl-rest-on .gl-td{opacity:.45}",
      ".gl-add{display:flex;gap:8px;margin:0 0 12px}.gl-add input{flex:1;min-width:0;height:42px;padding:0 12px;border:0;background:var(--dash-field);color:inherit;font:inherit}",
      ".gl-add select{height:42px;border:0;background:var(--dash-field);color:inherit;font:inherit}",
      ".gl-add button{border:0;border-radius:var(--radius-pill);background:var(--accent);color:var(--accent-fg);min-width:44px;padding:0 14px;font-size:var(--font-size-md);font-weight:700}",
      ".gl-br{display:grid;grid-template-columns:auto 1fr auto;gap:4px 14px;align-items:center;padding:12px 14px;margin-bottom:8px;background:var(--gl-veil);",
      "border-left:5px solid var(--c)}",
      ".gl-br .gl-ic{--gl-s:40px;--gl-icc:var(--c);grid-row:1/3}.gl-br b{font-size:var(--font-size-md)}",
      ".gl-br .dd{font-weight:900;color:var(--c);grid-row:1/3}",
      ".gl-br .st{font-size:var(--font-size-xs);color:var(--text-secondary);outline:none;border-bottom:1px dashed transparent;min-height:1.4em}",
      ".gl-br .st:focus,.gl-br .st:empty{border-bottom-color:var(--c);color:var(--text-primary)}",
      ".gl-lg{display:flex;gap:12px;align-items:center;padding:8px 0;font-size:var(--font-size-sm)}",
      ".gl-lg time{color:var(--text-tertiary);width:44px;flex:none}.gl-lg .dot{width:10px;height:10px;border-radius:50%;background:var(--c);flex:none}",
      ".gl-lg button{margin-left:auto;min-width:44px;min-height:44px;border:0;border-radius:50%;background:var(--gl-veil);font-size:var(--font-size-md)}",
    ].join("");
    document.head.appendChild(el);
  }

  async function render(ctx: DashPanelCtx<DashRepoWrite>): Promise<void> {
    const { root, repo } = ctx;
    ensureStyle();
    ctx.status(t("mydash.gl.loading", undefined, "읽는 중"));

    let base = await repo.readJson<Goals>(DATA_PATH);
    if (!base || String(base.schema || "").split("/")[0] !== "goals")
      throw new Error(DATA_PATH + " schema 가 goals/1 이 아니다");
    const branchesOf = (g: Goals): Branch[] =>
      (g.branches || []).filter((b) => b && b.id && b.name);
    let branches = branchesOf(base);
    const brOf = (id: string): Branch =>
      branches.find((b) => b.id === id) || { id, name: id };

    let events = await loadEvents(repo);
    if (!ctx.isCurrent()) return;

    /* 이번 주. 방을 연 채 월요일 0시 (KST) 를 넘기면 refreshWeek 가 바꿈 */
    let week = weekOf(Date.now());

    /* ── 이벤트 접기. 부를 때마다 새로 (몇백 개 수준) ── */
    type View = {
      todos: Todo[];
      checked: Map<string, number>;
      rest: boolean;
      steps: Map<string, string>;
      wants: Array<{ text: string; at: number }>;
      todoWeek: Map<string, string>;
      allTodos: Map<string, Todo>;
    };
    function fold(): View {
      const allTodos = new Map<string, Todo>();
      const todoWeek = new Map<string, string>();
      for (const [wk, w] of Object.entries(base.weeks || {})) {
        for (const td of (w && w.todos) || []) {
          allTodos.set(td.id, td);
          todoWeek.set(td.id, wk);
        }
      }
      const checked = new Map<string, number>();
      const steps = new Map<string, string>();
      const restBy = new Map<string, boolean>();
      const wants: Array<{ text: string; at: number }> = [];
      for (const e of events) {
        if (e.type === "todo.add") {
          const v = e.value as { branch?: string; text?: string };
          if (v && typeof v.text === "string" && e.week) {
            allTodos.set(e.target, {
              id: e.target,
              branch: String(v.branch || ""),
              text: v.text,
            });
            todoWeek.set(e.target, e.week);
          }
        } else if (e.type === "todo.check") {
          if (e.value === true) checked.set(e.target, e.at);
          else checked.delete(e.target);
        } else if (e.type === "rest") restBy.set(e.target, e.value === true);
        else if (e.type === "step") steps.set(e.target, String(e.value || ""));
        else if (e.type === "want.add" && typeof e.value === "string")
          wants.push({ text: e.value, at: e.at });
      }
      const todos = Array.from(allTodos.values()).filter(
        (td) => todoWeek.get(td.id) === week,
      );
      return {
        todos,
        checked,
        rest: restBy.get(week) === true,
        steps,
        wants: wants.reverse(),
        todoWeek,
        allTodos,
      };
    }
    let view = fold();

    /* ── 보내기 (북마크와 같은 손: 충돌이면 새 시각으로 한 번, 망 실패는 큐) ── */
    function stamp(): { at: number; path: string } {
      const at = Date.now();
      const d = kstDate(at);
      const month = d.toISOString().slice(0, 7);
      return {
        at,
        path:
          EVENTS_DIR +
          "/" +
          month +
          "/" +
          at +
          "-" +
          repo.deviceId +
          "-" +
          repo.nonce +
          ".json",
      };
    }
    async function send(
      type: string,
      target: string,
      value: unknown,
      wk?: string,
    ): Promise<void> {
      for (let tries = 0; tries < 2; tries++) {
        const s = stamp();
        const ev: Ev = {
          v: 1,
          type,
          target,
          value,
          at: s.at,
          dev: repo.deviceId,
        };
        if (wk) ev.week = wk;
        const message = "dash: goals " + type + " " + target;
        events.push(ev);
        view = fold();
        paint();
        try {
          await repo.putNewJson(s.path, ev, message);
          ctx.status(t("mydash.gl.saved", undefined, "저장함"));
          return;
        } catch (e) {
          const kind = (e as { kind?: string }).kind;
          if (kind === "exists") {
            events = events.filter((x) => x !== ev);
            continue;
          }
          /* 부르는 쪽이 전부 void 라 던지면 조용히 사라짐. 북마크처럼 큐에 남기고 상태 줄로 알림.
             outbox 는 다시 로그인하면 셸이 보냄 */
          if (kind === "auth" || kind === "config") {
            repo.enqueueJson(s.path, ev, message);
            ctx.status(
              kind === "auth"
                ? t(
                    "mydash.gl.authQueued",
                    undefined,
                    "로그인이 풀려 이 기기에 남김. 다시 로그인하면 보냄",
                  )
                : t(
                    "mydash.gl.configQueued",
                    undefined,
                    "설정 문제로 저장 못 함. 이 기기에 남김",
                  ),
            );
            return;
          }
          if (kind === "perm") {
            events = events.filter((x) => x !== ev);
            view = fold();
            paint();
            ctx.status(
              t("mydash.gl.denied", undefined, "쓰기 권한이 없어 저장 못 함"),
            );
            return;
          }
          repo.enqueueJson(s.path, ev, message);
          ctx.status(
            t(
              "mydash.gl.queued",
              undefined,
              "네트워크 실패. 큐에 넣고 다음에 다시 보냄",
            ),
          );
          return;
        }
      }
      /* 새 시각으로도 이미 있음. 화면에서 빼고 다시 누르라고 알림 */
      view = fold();
      paint();
      ctx.status(
        t("mydash.gl.collided", undefined, "같은 시각 충돌, 다시 저장"),
      );
    }
    /** 주가 바뀌었으면 접기와 화면을 새로. 쓰기 직전과 시계 타이머에서 부름 */
    function refreshWeek(): void {
      const cur = weekOf(Date.now());
      if (cur === week) return;
      week = cur;
      view = fold();
      paint();
    }
    const newId = (): string => Date.now().toString(36) + "-" + repo.nonce;

    /* ── 뼈대 ── */
    const wrap = document.createElement("div");
    wrap.className = "gl";
    root.textContent = "";
    root.appendChild(wrap);
    let openTab = "";

    function counts(): { done: number; total: number; pct: number } {
      const done = view.todos.filter((td) => view.checked.has(td.id)).length;
      const total = view.todos.length;
      return { done, total, pct: total ? Math.round((done / total) * 100) : 0 };
    }

    function doneRows(): Array<DoneRow & { at: number }> {
      const rows: Array<DoneRow & { at: number }> = (base.done || []).map(
        (r) => ({ ...r, at: Date.parse(r.date + "T00:00:00Z") }),
      );
      for (const [id, at] of view.checked) {
        const td = view.allTodos.get(id);
        if (td)
          rows.push({
            date: ymd(kstDate(at)),
            branch: td.branch,
            text: td.text,
            at,
          });
      }
      return rows.sort((a, b) => b.at - a.at);
    }

    /** 아이콘만 있는 버튼의 이름 (툴팁과 접근성 이름 같이) */
    function tip(text: string): string {
      return ' title="' + esc(text) + '" aria-label="' + esc(text) + '"';
    }
    const L = {
      thisWeek: (): string => t("mydash.gl.thisWeek", undefined, "이번 주"),
      done: (): string => t("mydash.gl.done", undefined, "한 것"),
      want: (): string => t("mydash.gl.want", undefined, "하고 싶은 것"),
      start: (): string => t("mydash.gl.start", undefined, "주 시작"),
      end: (): string => t("mydash.gl.end", undefined, "주 끝"),
      branches: (): string => t("mydash.gl.branches", undefined, "가지"),
      quest: (): string => t("mydash.gl.quest", undefined, "이번 주 임무"),
      mission: (): string => t("mydash.gl.mission", undefined, "임무"),
      resting: (): string => t("mydash.gl.resting", undefined, "쉬는 중"),
      rest: (): string => t("mydash.gl.rest", undefined, "쉬기"),
      add: (): string => t("mydash.gl.add", undefined, "더하기"),
      write: (): string => t("mydash.gl.write", undefined, "적기"),
      carry: (): string => t("mydash.gl.carry", undefined, "다음 주로"),
      close: (): string => t("mydash.gl.close", undefined, "닫기"),
      step: (): string => t("mydash.gl.stepPh", undefined, "다음 단계 적기"),
      todoPh: (): string => t("mydash.gl.todoPh", undefined, "이번 주에 할 일 한 줄"),
      wantPh: (): string => t("mydash.gl.wantPh", undefined, "떠오르면 한 줄"),
    };

    function lobbyHtml(): string {
      const c = counts();
      const rows = doneRows();
      const sunday = addDays(week, 6);
      const monday = week;
      const dues = branches.filter((b) => b.due);
      const banners = dues
        .map(
          (b, i) =>
            '<button class="gl-bn' +
            (i === 0 ? " on" : "") +
            '" data-c="' +
            color(b.color) +
            '" data-open="br"' +
            tip(b.name) +
            ">" +
            (i === 0 ? '<img src="' + BANNER_IMG + '" alt="">' : icon(b.icon)) +
            '<div class="gl-bt"><b>' +
            esc(view.steps.get(b.id) ?? b.step ?? "") +
            "</b></div>" +
            "<em>" +
            esc(dday(b.due, Date.now())) +
            "</em></button>",
        )
        .join("");
      /* 글자는 줄이고 아이콘으로: 이름은 툴팁과 접근성 이름. 숫자와 날짜, 사용자 글은 그대로 */
      return (
        '<img class="gl-ch" src="' +
        IMG +
        'alisa.webp" alt="">' +
        '<div class="gl-plate"><div class="wn"><b>' +
        (Math.floor((Number(monday.slice(8, 10)) - 1) / 7) + 1) +
        '</b></div><div class="nm"><b>' +
        esc(weekName(monday)) +
        "</b><small>" +
        md(monday) +
        " ~ " +
        md(sunday) +
        '<span class="gl-bar"><i style="width:' +
        c.pct +
        '%"></i></span></small></div></div>' +
        '<div class="gl-res">' +
        '<button class="gl-r" data-open="wk"' +
        tip(L.thisWeek()) +
        ">" +
        icon("quest") +
        "<span>" +
        c.done +
        " / " +
        c.total +
        "</span></button>" +
        '<button class="gl-r" data-open="lo"' +
        tip(L.done()) +
        ">" +
        icon("trophy") +
        "<span>" +
        rows.length +
        "</span></button>" +
        '<button class="gl-r" data-open="wa"' +
        tip(L.want()) +
        ">" +
        icon("want") +
        "<span>" +
        view.wants.length +
        "</span></button></div>" +
        '<div class="gl-quick">' +
        '<button class="gl-qb" data-open="st"' +
        tip(L.start()) +
        ">" +
        icon("start") +
        "</button>" +
        '<button class="gl-qb" data-open="en"' +
        tip(L.end()) +
        ">" +
        icon("end") +
        "</button></div>" +
        '<button class="gl-rest' +
        (view.rest ? " on" : "") +
        '" data-rest aria-pressed="' +
        view.rest +
        '"' +
        tip(view.rest ? L.resting() : L.rest()) +
        ">" +
        icon("rest") +
        "</button>" +
        (banners
          ? '<div class="gl-banner">' +
            banners +
            (dues.length > 1
              ? '<div class="gl-dots">' +
                dues
                  .map(
                    (_, i) => "<i" + (i === 0 ? ' class="on"' : "") + "></i>",
                  )
                  .join("") +
                "</div>"
              : "") +
            "</div>"
          : "") +
        '<button class="gl-quest' +
        (view.rest ? " rest" : "") +
        '" data-open="wk"' +
        tip(L.quest() + (view.rest ? ", " + L.resting() : "")) +
        ">" +
        icon(view.rest ? "rest" : "quest") +
        "<b>" +
        c.done +
        " / " +
        c.total +
        '</b><small><span class="gl-bar"><i style="width:' +
        c.pct +
        '%"></i></span></small></button>' +
        '<div class="gl-nav">' +
        branches
          .map(
            (b) =>
              '<button class="gl-nv" data-c="' +
              color(b.color) +
              '" data-open="br"' +
              tip(b.name) +
              ">" +
              icon(b.icon) +
              "</button>",
          )
          .join("") +
        '<div class="sp"></div><span class="gl-clock"></span></div>'
      );
    }

    function todoRow(td: Todo): string {
      const b = brOf(td.branch);
      const on = view.checked.has(td.id);
      return (
        '<label class="gl-td' +
        (on ? " done" : "") +
        '" data-c="' +
        color(b.color) +
        '"><input type="checkbox" data-todo="' +
        esc(td.id) +
        '"' +
        (on ? " checked" : "") +
        "><span>" +
        esc(td.text) +
        "</span><em" +
        tip(b.name) +
        ">" +
        icon(b.icon) +
        "</em></label>"
      );
    }
    function addRow(id: string, ph: string): string {
      return (
        '<div class="gl-add"><select data-br-of="' +
        id +
        '"' +
        tip(L.branches()) +
        ">" +
        branches
          .map(
            (b) =>
              '<option value="' + esc(b.id) + '">' + esc(b.name) + "</option>",
          )
          .join("") +
        '</select><input data-add-of="' +
        id +
        '"' +
        tip(ph) +
        '><button data-add="' +
        id +
        '"' +
        tip(L.add()) +
        ">+</button></div>"
      );
    }

    function winHtml(): string {
      const c = counts();
      const rows = doneRows();
      const left = view.todos.filter((td) => !view.checked.has(td.id));
      const next = addDays(week, 7);
      const tab = (p: string, ic: string, label: string): string =>
        '<button class="gl-tab' +
        (openTab === p ? " on" : "") +
        '" data-tab="' +
        p +
        '"' +
        tip(label) +
        ">" +
        icon(ic) +
        "</button>";
      const pane = (p: string, html: string): string =>
        '<section class="gl-pane' +
        (openTab === p ? " on" : "") +
        '">' +
        html +
        "</section>";
      const meta = (bar: boolean): string =>
        '<div class="gl-meta"><span>' +
        c.done +
        " / " +
        c.total +
        "</span>" +
        (bar
          ? '<div class="gl-bar"><i style="width:' + c.pct + '%"></i></div>'
          : "") +
        "</div>";
      /* 창의 설명 문장, 빈 상태 안내, 부제는 뺌 (아이콘 우선, 글자 줄이기). 빈 것은 빈 채로 */
      return (
        '<div class="gl-win" role="dialog" aria-modal="true"' +
        tip(L.mission()) +
        '><div class="gl-wh">' +
        icon("quest") +
        '<span class="gl-sp"></span><button data-close' +
        tip(L.close()) +
        ">×</button></div>" +
        '<nav class="gl-tabs">' +
        tab("wk", "quest", L.thisWeek()) +
        tab("br", "branch", L.branches()) +
        tab("wa", "want", L.want()) +
        tab("lo", "trophy", L.done()) +
        tab("st", "start", L.start()) +
        tab("en", "end", L.end()) +
        "</nav>" +
        pane("wk", meta(true) + view.todos.map(todoRow).join("")) +
        pane(
          "br",
          branches
            .map(
              (b) =>
                '<div class="gl-br" data-c="' +
                color(b.color) +
                '">' +
                icon(b.icon) +
                "<div><b>" +
                esc(b.name) +
                '</b></div><div class="dd">' +
                esc(dday(b.due, Date.now())) +
                '</div><div class="st" contenteditable="true" data-step="' +
                esc(b.id) +
                '"' +
                tip(L.step()) +
                ">" +
                esc(view.steps.get(b.id) ?? b.step ?? "") +
                "</div></div>",
            )
            .join(""),
        ) +
        pane(
          "wa",
          '<div class="gl-add"><input data-want-in' +
            tip(L.wantPh()) +
            '><button data-want-add' +
            tip(L.write()) +
            ">+</button></div>" +
            view.wants
              .map(
                (w) =>
                  '<div class="gl-lg"><time>' +
                  md(ymd(kstDate(w.at))) +
                  "</time>" +
                  esc(w.text) +
                  "</div>",
              )
              .join(""),
        ) +
        pane(
          "lo",
          rows
            .map(
              (r) =>
                '<div class="gl-lg" data-c="' +
                color(brOf(r.branch).color) +
                '"><span class="dot"></span><time>' +
                md(r.date) +
                "</time>" +
                esc(r.text) +
                "</div>",
            )
            .join(""),
        ) +
        pane(
          "st",
          addRow("wk", L.todoPh()) + view.todos.map(todoRow).join(""),
        ) +
        pane(
          "en",
          meta(false) +
            left
              .map(
                (td) =>
                  '<div class="gl-lg" data-c="' +
                  color(brOf(td.branch).color) +
                  '"><span class="dot"></span>' +
                  esc(td.text) +
                  (Array.from(view.allTodos.values()).some(
                    (x) =>
                      view.todoWeek.get(x.id) === next && x.text === td.text,
                  )
                    ? ""
                    : '<button data-carry="' +
                      esc(td.id) +
                      '"' +
                      tip(L.carry()) +
                      ">›</button>") +
                  "</div>",
              )
              .join(""),
        ) +
        "</div>"
      );
    }

    const lobby = document.createElement("div");
    lobby.style.display = "contents";
    const dim = document.createElement("div");
    dim.className = "gl-dim";
    wrap.appendChild(lobby);
    wrap.appendChild(dim);

    function paint(): void {
      lobby.innerHTML = lobbyHtml();
      wrap.classList.toggle("gl-rest-on", view.rest);
      if (openTab) {
        const focus = document.activeElement as HTMLElement | null;
        const keep =
          focus && dim.contains(focus) && focus.matches("input")
            ? (focus as HTMLInputElement).getAttribute("data-add-of") ||
              (focus.hasAttribute("data-want-in") ? "want" : "")
            : "";
        dim.innerHTML = winHtml();
        dim.classList.add("show");
        if (keep)
          (
            dim.querySelector(
              keep === "want"
                ? "[data-want-in]"
                : '[data-add-of="' + keep + '"]',
            ) as HTMLInputElement | null
          )?.focus();
      } else {
        dim.classList.remove("show");
        dim.textContent = "";
      }
      clock();
      const c = counts();
      ctx.setCount("goals", c.total ? c.done + "/" + c.total : "");
    }
    function open(tab: string): void {
      openTab = tab;
      paint();
      if (tab === "st")
        (
          dim.querySelector('[data-add-of="wk"]') as HTMLInputElement | null
        )?.focus();
      if (tab === "wa")
        (
          dim.querySelector("[data-want-in]") as HTMLInputElement | null
        )?.focus();
    }
    function close(): void {
      openTab = "";
      paint();
    }
    function clock(): void {
      const el = lobby.querySelector(".gl-clock");
      if (el)
        el.textContent = new Date().toLocaleTimeString("ko-KR", {
          hour: "2-digit",
          minute: "2-digit",
        });
    }

    wrap.addEventListener("click", (e) => {
      const el = e.target as HTMLElement;
      const opener = el.closest("[data-open]") as HTMLElement | null;
      if (opener) return open(opener.getAttribute("data-open") || "wk");
      const tabEl = el.closest("[data-tab]") as HTMLElement | null;
      if (tabEl) return open(tabEl.getAttribute("data-tab") || "wk");
      if (el.closest("[data-close]") || el === dim) return close();
      refreshWeek();
      if (el.closest("[data-rest]")) return void send("rest", week, !view.rest);
      if (el.closest(".gl-ch")) {
        const ch = el.closest(".gl-ch") as HTMLElement;
        ch.classList.add("bump");
        setTimeout(() => ch.classList.remove("bump"), 250);
        return;
      }
      const carry = el.closest("[data-carry]") as HTMLElement | null;
      if (carry) {
        const td = view.allTodos.get(carry.getAttribute("data-carry") || "");
        if (td)
          void send(
            "todo.add",
            newId(),
            { branch: td.branch, text: td.text },
            addDays(week, 7),
          );
        return;
      }
      if (el.closest("[data-want-add]")) return addWant();
      const add = el.closest("[data-add]") as HTMLElement | null;
      if (add) return addTodo(add.getAttribute("data-add") || "wk");
    });
    wrap.addEventListener("change", (e) => {
      const el = e.target as HTMLInputElement;
      const id = el.getAttribute("data-todo");
      if (id) void send("todo.check", id, el.checked);
    });
    wrap.addEventListener("keydown", (e) => {
      const el = e.target as HTMLElement;
      if (e.key !== "Enter" || e.isComposing) return;
      if (el.hasAttribute("data-want-in")) {
        e.preventDefault();
        addWant();
      } else if (el.hasAttribute("data-add-of")) {
        e.preventDefault();
        addTodo(el.getAttribute("data-add-of") || "wk");
      } else if (el.hasAttribute("data-step")) {
        e.preventDefault();
        el.blur();
      }
    });
    wrap.addEventListener("focusout", (e) => {
      const el = e.target as HTMLElement;
      const id = el.getAttribute("data-step");
      if (!id) return;
      const text = (el.textContent || "").trim();
      const b = brOf(id);
      if (text !== (view.steps.get(id) ?? b.step ?? ""))
        void send("step", id, text);
    });
    function addWant(): void {
      const inp = dim.querySelector(
        "[data-want-in]",
      ) as HTMLInputElement | null;
      const v = inp ? inp.value.trim() : "";
      if (v) void send("want.add", newId(), v);
    }
    function addTodo(of: string): void {
      const inp = dim.querySelector(
        '[data-add-of="' + of + '"]',
      ) as HTMLInputElement | null;
      const sel = dim.querySelector(
        '[data-br-of="' + of + '"]',
      ) as HTMLSelectElement | null;
      const v = inp ? inp.value.trim() : "";
      refreshWeek();
      if (v)
        void send(
          "todo.add",
          newId(),
          { branch: sel ? sel.value : "", text: v },
          week,
        );
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && openTab) {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("keydown", onKey, true);
    /* 시계와 배너 넘김. 숨은 탭에서는 멈춤 */
    function tick(): void {
      clock();
      refreshWeek();
      /* 배경 자동 교체. 움직임 설정이 끄면 첫 그림에 머묾 (motion.ts) */
      if (!effectOn("goals-banner-rotate")) return;
      const bn = lobby.querySelectorAll(".gl-bn");
      if (bn.length < 2) return;
      const dots = lobby.querySelectorAll(".gl-dots i");
      let i = Array.from(bn).findIndex((x) => x.classList.contains("on"));
      bn[i].classList.remove("on");
      dots[i]?.classList.remove("on");
      i = (i + 1) % bn.length;
      bn[i].classList.add("on");
      dots[i]?.classList.add("on");
    }
    let timer = 0;
    const arm = (): void => {
      window.clearInterval(timer);
      if (!document.hidden) refreshWeek();
      timer = document.hidden ? 0 : window.setInterval(tick, 5000);
    };
    document.addEventListener("visibilitychange", arm);
    arm();
    ctx.onDispose(() => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("visibilitychange", arm);
      window.clearInterval(timer);
    });

    paint();
    ctx.status("");

    /* 뒤에서 온 새 목표. 열어 둔 창과 이 화면에서 누른 것을 지킴 */
    let renewing = false;
    const typed = (): boolean => typingIn(wrap) || hasTyped(wrap);
    async function renew(): Promise<void> {
      renewing = true;
      try {
        const next = await repo.readJson<Goals>(DATA_PATH);
        const read = await loadEvents(repo);
        if (!next || !(await whenIdle(ctx.isCurrent, typed))) return;
        const seen = new Set(read.map((e) => e.dev + "/" + e.at));
        base = next;
        branches = branchesOf(next);
        events = [
          ...read,
          ...events.filter((e) => e.dev === repo.deviceId && !seen.has(e.dev + "/" + e.at)),
        ].sort((a, b) => a.at - b.at);
        view = fold();
        const back = scrollMarks(wrap);
        paint();
        back();
      } catch {
        /* 못 받았으면 보던 것 그대로 */
      } finally {
        renewing = false;
      }
    }
    ctx.onFresh?.(() => {
      if (renewing || typed()) return false;
      void renew();
      return true;
    });
  }

  void loadNamespace("mydash").catch(() => undefined);

  return render;
})();

/** 플래너가 목표 보기를 열 때 읽는 경로 (플래너 패널의 `paths` 에 합침) */
const GOALS_PATHS: string[] = [DATA_PATH, EVENTS_DIR];

export { mountGoals, GOALS_PATHS };
