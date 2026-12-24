import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { windowOf } from "./presentation.mjs";
import { buildWikiData } from "./wiki.mjs";

const read = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const fixture = () => ({
  gameplay: read("./data/gameplay.generated.json"),
  editorial: read("./data/wiki-editorial.json"),
  characters: read("./data/characters.generated.json"),
  worldbook: read("../../karmolab/data/worldbook.json"),
});

// an item the list shows: only those are found by the search
const shownItem = () => {
  const input = fixture(), rows = buildWikiData(input).pages.find((p) => p.path === "wiki/items/").rows;
  return input.gameplay.items.findIndex((item) => rows.some((row) => row.href === `/official/wiki/items/${item.id}/`));
};

test("authored and source mutations propagate without template changes", () => {
  const input = fixture(), shown = shownItem();
  assert.ok(shown >= 0);
  input.gameplay.items[shown].name = "SOURCE_ITEM_MUTATION";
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
  const page = (path) => windowOf(pages.find((p) => p.path === path));
  assert.match(
    page(`wiki/items/${input.gameplay.items[shown].id}/`),
    /<h1>SOURCE_ITEM_MUTATION<\/h1>/,
  );
  assert.match(
    page(`wiki/world/${input.characters[0].id}/`),
    /SOURCE_CHARACTER_MUTATION/,
  );
  assert.match(page("wiki/guide/survival/"), /SOURCE_MOVE/);
  assert.match(page("wiki/guide/survival/"), /927/);
  assert.match(page("wiki/guide/progression/"), /936/);
  assert.match(page("wiki/guide/timeline/"), /8:07/);
  assert.match(page("wiki/guide/"), /<h1>EDITORIAL_TITLE_MUTATION<\/h1>/);
  assert.match(page("wiki/world/undo/"), /<h1>WORLD_TITLE_MUTATION<\/h1>/);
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
    const headings = details.map((p) => windowOf(p).match(/<h1>(.*?)<\/h1>/s)[1]);
    assert.notEqual(headings[0], headings[1]);
    const categoryPage = result.pages.find(
      (p) => p.path === `wiki/${category}/`,
    );
    // the list leaves out what the released game does not give; such a record keeps its address and is not found by the search
    const listed = categoryPage.rows.map((row) => row.title);
    assert.equal(new Set(listed).size, listed.length);
    for (let i = 0; i < 2; i++) {
      const path = `/official/${details[i].path}`, found = result.searchIndex.entries.find((e) => e.path === path);
      if (found) assert.equal(found.title, headings[i]);
      else assert.ok(!listed.includes(headings[i]) || ["crafts", "buildings"].includes(category), `${path} is listed and cannot be found`);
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
  input.gameplay.items[shownItem()].name = attack;
  input.characters[0].paragraphs = [attack];
  input.editorial.labels.placeholder = '" autofocus onfocus="alert(1)';
  const { pages, searchIndex } = buildWikiData(input);
  assert.ok(pages.every((p) => !windowOf(p).includes(attack)));
  assert.ok(pages.some((p) => windowOf(p).includes("&lt;/script&gt;")));
  const home = pages.find((p) => p.path === "wiki/");
  assert.doesNotMatch(home.panel + home.tools, /<script\b/);
  assert.ok(home.tools.includes("&quot; autofocus onfocus=&quot;"));
  assert.ok(
    JSON.parse(JSON.stringify(searchIndex)).entries.some(
      (e) => e.title === attack,
    ),
  );
  input.gameplay.events[0].seconds = NaN;
  assert.throws(() => buildWikiData(input), /Invalid gameplay source/);
});

test("the search takes the place of the list, follows the address and gives the list back", async () => {
  const result = buildWikiData(fixture()),
    home = result.pages.find((p) => p.path === "wiki/");
  const script = readFileSync(new URL("./wiki.js", import.meta.url), "utf8");
  const first = result.searchIndex.entries[0];
  const attribute = (name) =>
    home.tools.match(new RegExp(` ${name}="([^"]*)"`))[1];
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
        "wiki-query",
        "wiki-search-results",
        "wiki-search-status",
        "wiki-count",
      ].map((id) => [id, new Node()]),
    );
    for (const id of ["wiki-query", "wiki-search-results"])
      assert.ok(home.tools.includes(`id="${id}"`));
    for (const id of ["wiki-search-status", "wiki-count"])
      assert.ok(home.count.includes(`id="${id}"`));
    const form = new Node(),
      side = new Node(),
      rows = new Node(),
      page = new Node();
    form.dataset = {
      index: attribute("data-index"),
      error: attribute("data-error"),
    };
    form.parentElement = side;
    side.querySelector = () => rows;
    const location = {
      href: `https://example.test/official/wiki/?q=${encodeURIComponent(first.title)}`,
    };
    const requests = [],
      steps = [];
    const go = (kind) => (_, __, url) => {
      steps.push(kind);
      location.href = String(url);
    };
    runInNewContext(script, {
      URL,
      location,
      addEventListener: (name, fn) => page.addEventListener(name, fn),
      document: {
        querySelector: (selector) =>
          selector === ".wiki-search" ? form : null,
        getElementById: (id) => nodes[id],
        createElement: () => new Node(),
      },
      history: { pushState: go("push"), replaceState: go("replace") },
      fetch: async (url) => {
        requests.push(url);
        if (offline) throw new Error("offline");
        return { ok: true, json: async () => result.searchIndex };
      },
    });
    const type = (value) => {
      nodes["wiki-query"].value = value;
      nodes["wiki-query"].events.get("input")();
    };
    return { nodes, form, rows, page, location, requests, steps, type };
  }
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const { nodes, form, rows, page, location, requests, steps, type } =
    execute();
  await settle();
  const results = nodes["wiki-search-results"];
  assert.deepEqual(requests, ["/official/wiki-search.json"]);
  assert.equal(results.children[0].href, first.path);
  assert.deepEqual([rows.hidden, results.hidden], [true, false]);
  // one search is one step back, however many letters it took
  type("no-match-4");
  type("no-match-48297");
  assert.deepEqual(steps, ["push", "replace"]);
  form.events.get("submit")({ preventDefault() {} });
  assert.equal(results.children[0].href, undefined);
  assert.match(nodes["wiki-search-status"].textContent, /0/);
  assert.ok(location.href.includes("no-match-48297"));
  location.href = `https://example.test/official/wiki/?q=${encodeURIComponent(first.title)}`;
  page.events.get("popstate")();
  assert.equal(results.children[0].href, first.path);
  type("");
  assert.deepEqual([rows.hidden, results.hidden], [false, true]);
  assert.ok(!location.href.includes("?q="));
  const failed = execute(true);
  await settle();
  assert.equal(failed.rows.hidden, false);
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
          .panel.includes(String(gameplay.progression.base)),
      );
      assert.ok(
        pages
          .find((p) => p.path === `wiki/weapons/${gameplay.weapons[0].id}/`)
          .heading.includes(
            gameplay.weapons[0].name,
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

test("an item page keeps what makes the item apart from what it is used for", () => {
  const input = fixture(), { pages } = buildWikiData(input), { labels } = input.editorial;
  const parts = (path) => { const panel = pages.find((p) => p.path === path).panel, use = panel.indexOf(`>${labels.uses}<`), make = panel.indexOf(`>${labels.make}<`); return { make: make < 0 ? "" : panel.slice(make, use < 0 ? undefined : use), use: use < 0 ? "" : panel.slice(use) }; };
  // a melted ore is written the other way round in the game data, and the wiki turns it
  const { melted = [] } = input.editorial.obtain ?? {};
  for (const craft of input.gameplay.crafts.filter((entry) => !melted.includes(entry.id))) {
    const link = `/official/wiki/crafts/${craft.id}/`, own = parts(`wiki/items/${craft.resultItemId}/`);
    assert.ok(own.make.includes(link), `${craft.id} is missing from the item it makes`);
    if (!craft.items.some((part) => part.itemId === craft.resultItemId)) assert.ok(!own.use.includes(link), `${craft.id} is no use of its own result`);
    for (const part of craft.items) assert.ok(parts(`wiki/items/${part.itemId}/`).use.includes(link), `${craft.id} is missing from its material`);
  }
});
