import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { buildWikiData } from "./wiki.mjs";

const read = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const fixture = () => ({
  gameplay: read("./data/gameplay.generated.json"),
  editorial: read("./data/wiki-editorial.json"),
  characters: read("./data/characters.generated.json"),
  worldbook: read("../../karmolab/data/worldbook.json"),
});

test("authored and source mutations propagate without template changes", () => {
  const input = fixture();
  input.gameplay.items[0].name = "SOURCE_ITEM_MUTATION";
  input.gameplay.controls = ["SOURCE_MOVE"];
  input.gameplay.charges.RerollCharges = 927;
  input.gameplay.progression.base = 936;
  input.gameplay.events[0].seconds = 487;
  input.characters[0].name = "SOURCE_CHARACTER_MUTATION";
  input.characters[0].line = "SOURCE_LINE_MUTATION";
  input.editorial.articles.find((a) => a.path === "wiki/guide/").title =
    "EDITORIAL_TITLE_MUTATION";
  const titleSource = input.editorial.articles.find(
    (a) => a.titleSource,
  )?.titleSource;
  input.worldbook.docs.find((doc) => doc.id === titleSource).title =
    "WORLD_TITLE_MUTATION";
  const { pages, searchIndex } = buildWikiData(input);
  const page = (path) => pages.find((p) => p.path === path);
  assert.match(
    page(`wiki/items/${input.gameplay.items[0].id}/`).body,
    /<h1>SOURCE_ITEM_MUTATION<\/h1>/,
  );
  assert.match(
    page(`wiki/world/${input.characters[0].id}/`).body,
    /SOURCE_CHARACTER_MUTATION/,
  );
  assert.match(page("wiki/guide/survival/").body, /SOURCE_MOVE/);
  assert.match(page("wiki/guide/survival/").body, /927/);
  assert.match(page("wiki/guide/progression/").body, /936/);
  assert.match(page("wiki/guide/timeline/").body, /8:07/);
  assert.match(page("wiki/guide/").body, /<h1>EDITORIAL_TITLE_MUTATION<\/h1>/);
  assert.match(page("wiki/world/undo/").body, /<h1>WORLD_TITLE_MUTATION<\/h1>/);
  assert.ok(
    searchIndex.entries.some((e) => e.title === "SOURCE_ITEM_MUTATION"),
  );
});

test("private or removed canon disappears and empty character hub remains safe", () => {
  const input = fixture();
  input.characters = [];
  input.worldbook.docs = input.worldbook.docs.map((d) => ({
    ...d,
    visibility: "private",
  }));
  const { pages, searchIndex } = buildWikiData(input);
  assert.ok(pages.some((p) => p.path === "wiki/world/"));
  assert.equal(
    pages.filter(
      (p) => p.path.startsWith("wiki/world/") && p.path !== "wiki/world/",
    ).length,
    0,
  );
  assert.equal(
    searchIndex.entries.filter((e) => e.category === "world").length,
    0,
  );
});

test("same-category duplicate names retain canon while titles, headings and relation labels differ", () => {
  for (const category of [
    "items",
    "crafts",
    "buildings",
    "weapons",
    "evolutions",
    "enemies",
  ]) {
    const input = fixture(),
      records = input.gameplay[category];
    const originalName = records[1].name;
    records[0].name = originalName;
    const before = JSON.stringify(input.gameplay);
    const result = buildWikiData(input);
    assert.equal(JSON.stringify(input.gameplay), before);
    assert.equal(
      new Set(result.pages.map((p) => p.title)).size,
      result.pages.length,
    );
    const details = records
      .slice(0, 2)
      .map((record) =>
        result.pages.find((p) => p.path === `wiki/${category}/${record.id}/`),
      );
    const headings = details.map((p) => p.body.match(/<h1>(.*?)<\/h1>/s)[1]);
    assert.notEqual(headings[0], headings[1]);
    const categoryPage = result.pages.find(
      (p) => p.path === `wiki/${category}/`,
    );
    for (let i = 0; i < 2; i++) {
      assert.ok(categoryPage.body.includes(`>${headings[i]}</a>`));
      assert.equal(
        result.searchIndex.entries.find(
          (e) => e.path === `/official/${details[i].path}`,
        ).title,
        headings[i],
      );
    }
  }
  const input = fixture();
  input.gameplay.items[0].name = input.editorial.categories.find(
    ([id]) => id === "items",
  )[1];
  const result = buildWikiData(input);
  assert.equal(
    new Set(result.pages.map((p) => p.title)).size,
    result.pages.length,
  );
});

test("untrusted data stays text and no search corpus is serialized in HTML", () => {
  const input = fixture(),
    attack = "</script><img src=x onerror=alert(1)>";
  input.gameplay.items[0].name = attack;
  input.characters[0].paragraphs = [attack];
  input.editorial.labels.placeholder = '" autofocus onfocus="alert(1)';
  const { pages, searchIndex } = buildWikiData(input);
  assert.ok(pages.every((p) => !p.body.includes(attack)));
  assert.ok(pages.some((p) => p.body.includes("&lt;/script&gt;")));
  const home = pages.find((p) => p.path === "wiki/");
  assert.doesNotMatch(home.body, /<script\b/);
  assert.ok(home.body.includes("&quot; autofocus onfocus=&quot;"));
  assert.ok(
    JSON.parse(JSON.stringify(searchIndex)).entries.some(
      (e) => e.title === attack,
    ),
  );
  input.gameplay.events[0].seconds = NaN;
  assert.throws(() => buildWikiData(input), /Invalid gameplay source/);
});

test("external search supports initial URL, history, no results and failed-index browsing", async () => {
  const result = buildWikiData(fixture()),
    home = result.pages.find((p) => p.path === "wiki/");
  const script = readFileSync(new URL("./wiki.js", import.meta.url), "utf8");
  const first = result.searchIndex.entries[0];
  assert.match(home.body, /id="wiki-browse"/);
  class Node {
    constructor() {
      this.children = [];
      this.events = new Map();
      this.hidden = false;
      this.value = "";
      this.dataset = {};
    }
    append(...children) {
      this.children.push(...children);
    }
    replaceChildren(...children) {
      this.children = [...children];
    }
    addEventListener(name, fn) {
      this.events.set(name, fn);
    }
  }
  function execute(offline = false) {
    const nodes = Object.fromEntries(
      [
        "form",
        "wiki-query",
        "wiki-category",
        "wiki-search-results",
        "wiki-search-status",
        "wiki-browse",
      ].map((id) => [id, new Node()]),
    );
    nodes.form.dataset.searchError = fixture().editorial.labels.searchError;
    const location = {
      href: `https://example.test/official/wiki/?q=${encodeURIComponent(first.title)}`,
    };
    const window = new Node();
    const requests = [];
    const context = {
      URL,
      location,
      window,
      document: {
        querySelector: (selector) =>
          selector === ".wiki-search" ? nodes.form : null,
        getElementById: (id) => nodes[id],
        createElement: () => new Node(),
      },
      history: {
        pushState: (_, __, url) => {
          location.href = String(url);
        },
      },
      fetch: async (url) => {
        requests.push(url);
        if (offline) throw new Error("offline");
        return { ok: true, json: async () => result.searchIndex };
      },
    };
    runInNewContext(script, context);
    return { nodes, location, window, requests };
  }
  const dom = execute();
  await new Promise((resolve) => setImmediate(resolve));
  const results = dom.nodes["wiki-search-results"];
  assert.deepEqual(dom.requests, ["/official/wiki-search.json"]);
  assert.ok(results.children[0]?.children.length);
  dom.nodes["wiki-query"].value = "no-match-48297";
  dom.nodes.form.events.get("submit")({ preventDefault() {} });
  assert.equal(results.children[0].children.length, 0);
  assert.ok(dom.location.href.includes("no-match-48297"));
  dom.location.href = `https://example.test/official/wiki/?q=${encodeURIComponent(first.title)}`;
  dom.window.events.get("popstate")();
  assert.ok(results.children[0]?.children.length);
  const failed = execute(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(failed.nodes["wiki-browse"].hidden, false);
  assert.equal(
    failed.nodes["wiki-search-status"].textContent,
    fixture().editorial.labels.searchError,
  );
});

test(
  "selected immutable release and development ref both extract and render",
  { skip: !process.env.WM_GAME_SOURCE },
  () => {
    const script = fileURLToPath(
      new URL("./sync-gameplay.mjs", import.meta.url),
    );
    const refs = [
      process.env.WM_WIKI_OLD_REF || "v0.0.9",
      process.env.WM_WIKI_NEW_REF || "origin/main",
    ];
    for (const ref of refs) {
      const gameplay = JSON.parse(
        execFileSync(
          process.execPath,
          [script, process.env.WM_GAME_SOURCE, ref, "--stdout"],
          { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
        ),
      );
      const input = fixture();
      input.gameplay = gameplay;
      const { pages } = buildWikiData(input);
      assert.equal(gameplay.provenance.ref, ref);
      assert.match(gameplay.provenance.commit, /^[a-f0-9]{40}$/);
      assert.ok(
        pages
          .find((p) => p.path === "wiki/guide/progression/")
          .body.includes(String(gameplay.progression.base)),
      );
      assert.ok(
        pages
          .find((p) => p.path === "wiki/weapons/")
          .body.includes(
            gameplay.weapons[0].name
              .replace(/&/g, "&amp;")
              .replace(/</g, "&lt;"),
          ),
      );
      const hidden = input.editorial.policy.hiddenNamePatterns.map(
        (pattern) => new RegExp(pattern, "i"),
      );
      assert.ok(
        [...gameplay.items, ...gameplay.weapons, ...gameplay.buildings].every(
          (r) => hidden.every((pattern) => !pattern.test(r.name)),
        ),
      );
    }
    assert.throws(() =>
      execFileSync(
        process.execPath,
        [
          script,
          process.env.WM_GAME_SOURCE,
          refs[0],
          "0000000000000000000000000000000000000000",
          "--stdout",
        ],
        { stdio: "pipe" },
      ),
    );
  },
);
