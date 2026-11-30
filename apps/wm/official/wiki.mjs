import { existsSync, readFileSync } from "node:fs";
import {
  validateGameplay,
  validateEditorial,
  validateCharacters,
  recordDisplayNames,
} from "./wiki-data.mjs";

const readJson = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const route = (path) => {
  if (!/^wiki\/(?:[a-z0-9-]+\/)*$/.test(path))
    throw new Error("Invalid wiki route");
  return `/official/${path}`;
};
const time = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const substitute = (text, lookup) =>
  String(text).replace(/\{\{([\w.]+)\}\}/g, (_, key) => {
    const value = lookup(key);
    if (value === undefined || value === null || typeof value === "object")
      throw new Error(`Missing wiki fact: ${key}`);
    return String(value);
  });
const stripMarkdown = (value) =>
  value
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|`/g, "")
    .replace(/^>\s*/, "")
    .trim();

export function buildWikiData(input = {}) {
  const data = validateGameplay(
    input.gameplay ?? readJson("./data/gameplay.generated.json"),
  );
  const editorial = validateEditorial(
    input.editorial ?? readJson("./data/wiki-editorial.json"),
  );
  const characters = validateCharacters(
    input.characters ?? readJson("./data/characters.generated.json"),
  );
  const worldbook =
    input.worldbook ?? readJson("../../karmolab/data/worldbook.json");
  if (
    !Array.isArray(worldbook?.docs) ||
    typeof worldbook.generatedAt !== "string"
  )
    throw new Error("Invalid public world source");
  const categories = editorial.categories;
  const labels = editorial.labels;
  const label = (key, values = {}) => {
    if (typeof editorial.labels[key] !== "string")
      throw new Error(`Missing wiki label: ${key}`);
    return substitute(editorial.labels[key], (name) => values[name]);
  };
  const factText = (text) =>
    substitute(text, (key) =>
      key.split(".").reduce((value, part) => value?.[part], data),
    );
  const displayByPath = new Map();
  for (const category of [
    "items",
    "crafts",
    "buildings",
    "weapons",
    "evolutions",
    "enemies",
  ]) {
    const names = recordDisplayNames(
      data[category],
      (name, id) => label("duplicateName", { name, id }),
      [categories.find(([id]) => id === category)?.[1] ?? category],
    );
    for (const record of data[category])
      displayByPath.set(`wiki/${category}/${record.id}/`, {
        name: record.name,
        display: names.get(record.id),
      });
  }
  const characterNames = recordDisplayNames(
    characters,
    (name, id) => label("duplicateName", { name, id }),
    [label("world")],
  );
  for (const character of characters)
    displayByPath.set(`wiki/world/${character.id}/`, {
      name: character.name,
      display: characterNames.get(character.id),
    });
  const displayTitle = (path, title) =>
    displayByPath.get(path)?.name === title
      ? displayByPath.get(path).display
      : title;
  const link = (path, title) =>
    `<a href="${route(path)}">${esc(displayTitle(path, title))}</a>`;
  const table = (heads, rows) =>
    `<div class="wiki-table-scroll" tabindex="0" aria-label="${esc(label("table"))}"><table><thead><tr>${heads.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const definition = (rows) =>
    `<dl class="wiki-facts">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
  const list = (rows) =>
    rows.length
      ? `<ul>${rows.map((row) => `<li>${row}</li>`).join("")}</ul>`
      : "";
  const directory = (rows) =>
    `<ul class="wiki-cards">${rows.map((r) => `<li>${link(r.path, r.title)}${r.description ? `<p>${esc(r.description)}</p>` : ""}</li>`).join("")}</ul>`;
  const names = new Map(
    [...data.items, ...data.weapons].map((r) => [r.id, r.name]),
  );
  const itemIds = new Set(data.items.map((r) => r.id));
  const itemLink = (id) => {
    if (!names.has(id)) throw new Error(`Missing public item: ${id}`);
    return link(
      `wiki/${itemIds.has(id) ? "items" : "weapons"}/${id}/`,
      names.get(id),
    );
  };
  const enemyLink = (id) => {
    const enemy = data.enemies.find((e) => e.id === id);
    if (!enemy) throw new Error("Missing public enemy");
    return link(`wiki/enemies/${id}/`, enemy.name);
  };
  const catalog = new Map(
    categories.map(([id, title]) => [
      `wiki/${id}/`,
      {
        path: `wiki/${id}/`,
        title,
        description: label("count", { count: data[id].length }),
      },
    ]),
  );
  const articleTitle = (article) =>
    article.titleSource
      ? (worldbook.docs.find(
          (doc) =>
            doc.id === article.titleSource && doc.visibility === "public",
        )?.title ?? label("world"))
      : factText(article.title);
  for (const a of editorial.articles)
    catalog.set(a.path, {
      ...a,
      title: articleTitle(a),
      description: factText(a.description),
    });
  for (const c of characters)
    catalog.set(`wiki/world/${c.id}/`, {
      path: `wiki/world/${c.id}/`,
      title: c.name,
      description: c.line,
    });
  catalog.set("wiki/world/", {
    path: "wiki/world/",
    title: label("world"),
    description: label("worldDescription"),
  });
  const lookup = (path) => {
    if (!catalog.has(path))
      throw new Error(`Missing editorial target: ${path}`);
    return catalog.get(path);
  };
  const navigation = (path, category) => {
    if (path.split("/").length > 3)
      return `<nav class="wiki-breadcrumb" aria-label="${esc(label("location"))}">${link("wiki/", label("home"))}<span aria-hidden="true">/</span>${link(`wiki/${category}/`, categories.find(([id]) => id === category)?.[1] ?? label(category))}</nav>`;
    return `<nav class="wiki-nav" aria-label="${esc(label("categories"))}">${[["", label("all")], ["guide", label("guide")], ...categories, ["world", label("world")]].map(([id, title]) => `<a href="${route(id ? `wiki/${id}/` : "wiki/")}"${path === (id ? `wiki/${id}/` : "wiki/") ? ' aria-current="page"' : ""}>${esc(title)}</a>`).join("")}</nav>`;
  };
  const pages = [];
  function add(path, title, description, body, category) {
    route(path);
    title = displayTitle(path, title);
    if (path === "wiki/")
      body = body.replace(
        "<form ",
        `<form data-search-error="${esc(label("searchError"))}" `,
      );
    const source =
      category === "world"
        ? `<a href="https://lab.mascari4615.com/apps/karmolab/data/worldbook.json">${esc(label("worldSource"))}</a>`
        : `<a href="${esc(data.provenance.repository)}/tree/${esc(data.provenance.commit)}">${esc(data.provenance.ref)}</a>`;
    pages.push({
      path,
      title,
      description,
      section: "wiki",
      category,
      searchText: stripMarkdown(body.replace(/<[^>]*>/g, " ")).replace(
        /\s+/g,
        " ",
      ),
      body: `<article class="wiki-article">${navigation(path, category)}<header><h1>${esc(title)}</h1><p class="wiki-lede">${esc(description)}</p></header>${body}<aside class="wiki-provenance">${esc(label("source"))}: ${source}</aside></article>`,
    });
  }
  function worldSection(block) {
    const doc = worldbook.docs.find((doc) => doc.id === block.doc);
    if (!doc || doc.visibility !== "public") return "";
    if (typeof doc.body !== "string")
      throw new Error(`Invalid public world document: ${block.doc}`);
    let lines = doc.body.split(/\r?\n/);
    if (block.section) {
      const start = lines.findIndex((line) => line === `## ${block.section}`);
      if (start < 0) return "";
      lines = lines.slice(start + 1);
      const end = lines.findIndex((line) => /^## /.test(line));
      if (end >= 0) lines = lines.slice(0, end);
    }
    const safe = lines.filter(
      (line) =>
        !(editorial.worldOmitPatterns ?? []).some((pattern) =>
          new RegExp(pattern).test(line),
        ),
    );
    let html = "";
    for (let i = 0; i < safe.length; i++) {
      const line = safe[i].trim();
      if (!line || /^#|^>/.test(line)) continue;
      if (line.startsWith("|")) {
        const rows = [];
        while (i < safe.length && safe[i].trim().startsWith("|")) {
          const cells = safe[i]
            .trim()
            .slice(1, -1)
            .split("|")
            .map(stripMarkdown);
          if (!cells.every((c) => /^[-: ]+$/.test(c))) rows.push(cells);
          i++;
        }
        i--;
        if (rows.length > 1)
          html += table(
            rows[0],
            rows.slice(1).map((row) => row.map(esc)),
          );
      } else if (!block.tablesOnly)
        html += `<p>${esc(stripMarkdown(line.replace(/^- /, "")))}</p>`;
    }
    return `${block.section ? `<h2>${esc(block.section)}</h2>` : ""}${html}`;
  }
  const timeline = () =>
    table(
      ["time", "event", "opponent", "amount"].map((k) => label(k)),
      data.events.map((e) => [
        time(e.seconds),
        esc(label(e.type === 0 ? "elite" : "swarm")) +
          (e.guaranteedChest ? `, ${esc(label("chest"))}` : ""),
        enemyLink(e.enemyId),
        esc(e.count),
      ]),
    );
  function renderBlock(b) {
    if (b.type === "heading") return `<h2>${esc(factText(b.text))}</h2>`;
    if (b.type === "paragraph") return `<p>${esc(factText(b.text))}</p>`;
    if (b.type === "links")
      return list(b.paths.map((path) => link(path, lookup(path).title)));
    if (b.type === "image") {
      if (!/^[a-z0-9-]+$/.test(b.asset))
        throw new Error("Invalid image reference");
      return `<img class="wiki-landscape" src="/official/assets/${b.asset}.webp" alt="${esc(b.alt)}" width="960" height="540">`;
    }
    if (b.type === "controls")
      return definition([[label("controls"), data.controls.join(" / ")]]);
    if (b.type === "charges")
      return definition(
        [
          ["reroll", "RerollCharges"],
          ["skip", "SkipCharges"],
          ["ban", "BanCharges"],
        ].map(([key, field]) => [label(key), data.charges[field]]),
      );
    if (b.type === "dungeonObjective")
      return `<p>${esc(data.dungeon.description)}</p>`;
    if (b.type === "progression")
      return `${definition([[label("expBase"), data.progression.base]])}<h2>${esc(label("expBands"))}</h2>${table(
        ["fromLevel", "increment", "barrier"].map((k) => label(k)),
        data.progression.bands.map((b) =>
          [b.fromLevel, b.increment, b.barrierExtra].map(esc),
        ),
      )}`;
    if (b.type === "timeline")
      return `${timeline()}<h2>${esc(label("boss"))}</h2>${list(
        data.enemies
          .filter((e) => e.type === 1)
          .map(
            (e) =>
              `${enemyLink(e.id)}: ${data.waves
                .filter((w) => w.enemyIds.includes(e.id))
                .map((w) => time(w.start))
                .join(", ")}`,
          ),
      )}`;
    if (b.type === "worldSection") return worldSection(b);
    throw new Error(`Unsupported wiki block: ${b.type}`);
  }
  for (const a of editorial.articles) {
    const rendered = a.blocks.map(renderBlock);
    const body = rendered.join("");
    const hasPublicSource = a.blocks.some(
      (block, index) => block.type === "worldSection" && rendered[index],
    );
    if (
      a.category === "world" &&
      (!body ||
        (a.blocks.some((block) => block.type === "worldSection") &&
          !hasPublicSource))
    ) {
      catalog.delete(a.path);
      continue;
    }
    add(a.path, articleTitle(a), factText(a.description), body, a.category);
  }
  for (const c of characters) {
    const portrait = existsSync(
      new URL(`./assets/${c.id}.webp`, import.meta.url),
    );
    const introduction = `<div><p>${esc(c.summary)}</p>${c.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}</div>`;
    add(
      `wiki/world/${c.id}/`,
      c.name,
      c.line,
      portrait
        ? `<div class="wiki-character"><img src="/official/assets/${c.id}.webp" alt="${esc(label("bust", { name: c.name }))}" width="520" height="520">${introduction}</div>`
        : introduction,
      "world",
    );
  }
  add(
    "wiki/world/",
    label("world"),
    label("worldDescription"),
    directory([
      ...characters.map((c) => lookup(`wiki/world/${c.id}/`)),
      ...editorial.articles
        .filter((a) => a.category === "world" && catalog.has(a.path))
        .map((a) => lookup(a.path)),
    ]),
    "world",
  );
  for (const category of [
    "items",
    "crafts",
    "buildings",
    "weapons",
    "evolutions",
    "enemies",
  ]) {
    const info = lookup(`wiki/${category}/`);
    let body = "";
    if (category === "items")
      body = table(
        [label("item"), label("capacity")],
        data.items.map((i) => [
          link(`wiki/items/${i.id}/`, i.name),
          esc(i.maxAmount),
        ]),
      );
    if (category === "crafts")
      body = table(
        ["craft", "result", "amount", "chance"].map((k) => label(k)),
        data.crafts.map((c) => [
          link(`wiki/crafts/${c.id}/`, c.name),
          itemLink(c.resultItemId),
          esc(c.resultAmount),
          `${esc(c.percentage)}%`,
        ]),
      );
    if (category === "buildings")
      body = table(
        ["building", "size", "material", "amount"].map((k) => label(k)),
        data.buildings.map((b) => [
          link(`wiki/buildings/${b.id}/`, b.name),
          `${esc(b.w)} × ${esc(b.l)}`,
          itemLink(b.costItemId),
          esc(b.costAmount),
        ]),
      );
    if (category === "weapons")
      body = table(
        ["weapon", "purchase", "sale"].map((k) => label(k)),
        data.weapons.map((w) => [
          link(`wiki/weapons/${w.id}/`, w.name),
          esc(w.purchasePrice),
          esc(w.salePrice),
        ]),
      );
    if (category === "evolutions")
      body = directory(
        data.evolutions.map((e) => ({
          path: `wiki/evolutions/${e.id}/`,
          title: e.name,
          description: e.requirements
            .map((r) => `${r.name} × ${r.count}`)
            .join(" + "),
        })),
      );
    if (category === "enemies")
      body = directory(
        data.enemies.map((e) => ({
          path: `wiki/enemies/${e.id}/`,
          title: e.name,
          description: data.waves
            .filter((w) => w.enemyIds.includes(e.id))
            .map((w) => `${time(w.start)} ~ ${time(w.end)}`)
            .join(", "),
        })),
      );
    add(info.path, info.title, info.description, body, category);
  }
  for (const item of data.items) {
    const crafts = data.crafts.filter((c) => c.resultItemId === item.id),
      uses = data.crafts.filter((c) =>
        c.items.some((i) => i.itemId === item.id),
      ),
      buildings = data.buildings.filter((b) => b.costItemId === item.id);
    let body = definition([[label("capacity"), item.maxAmount]]);
    if (crafts.length)
      body += `<h2>${esc(label("craft"))}</h2>${list(crafts.map((c) => link(`wiki/crafts/${c.id}/`, c.name)))}`;
    if (uses.length || buildings.length)
      body += `<h2>${esc(label("uses"))}</h2>${list([...uses.map((c) => link(`wiki/crafts/${c.id}/`, c.name)), ...buildings.map((b) => link(`wiki/buildings/${b.id}/`, b.name))])}`;
    if (data.weapons.some((w) => w.id === item.id))
      body += `<p>${link(`wiki/weapons/${item.id}/`, label("weaponInfo"))}</p>`;
    add(
      `wiki/items/${item.id}/`,
      item.name,
      label("itemDescription", { capacity: item.maxAmount }),
      body,
      "items",
    );
  }
  for (const c of data.crafts)
    add(
      `wiki/crafts/${c.id}/`,
      c.name,
      label("craftDescription", {
        amount: c.resultAmount,
        chance: c.percentage,
      }),
      `<p>${esc(label("result"))}: ${itemLink(c.resultItemId)}</p>${table(
        [label("material"), label("amount")],
        c.items.map((i) => [itemLink(i.itemId), esc(i.amount)]),
      )}`,
      "crafts",
    );
  for (const b of data.buildings)
    add(
      `wiki/buildings/${b.id}/`,
      b.name,
      label("buildingDescription", { width: b.w, length: b.l }),
      `${definition([[label("size"), `${b.w} × ${b.l}`], ...(b.slots ? [[label("slots"), b.slots]] : [])])}<h2>${esc(label("buildMaterials"))}</h2><p>${itemLink(b.costItemId)} × ${esc(b.costAmount)}</p>`,
      "buildings",
    );
  for (const w of data.weapons)
    add(
      `wiki/weapons/${w.id}/`,
      w.name,
      w.description ||
        label("weaponDescription", {
          purchase: w.purchasePrice,
          sale: w.salePrice,
        }),
      `${definition([
        [label("capacity"), w.maxAmount],
        [label("purchase"), w.purchasePrice],
        [label("sale"), w.salePrice],
      ])}${itemIds.has(w.id) ? `<p>${link(`wiki/items/${w.id}/`, label("itemInfo"))}</p>` : ""}`,
      "weapons",
    );
  for (const e of data.evolutions)
    add(
      `wiki/evolutions/${e.id}/`,
      e.name,
      e.description,
      `${definition([[label("limit"), e.maxStack]])}<h2>${esc(label("requiredCards"))}</h2>${table(
        [label("card"), label("required")],
        e.requirements.map((r) => [esc(r.name), esc(r.count)]),
      )}`,
      "evolutions",
    );
  for (const enemy of data.enemies) {
    const events = data.events.filter((e) => e.enemyId === enemy.id);
    add(
      `wiki/enemies/${enemy.id}/`,
      enemy.name,
      enemy.description || label("enemyDescription"),
      `<h2>${esc(label("appears"))}</h2>${list(data.waves.filter((w) => w.enemyIds.includes(enemy.id)).map((w) => `${time(w.start)} ~ ${time(w.end)}`))}${
        events.length
          ? `<h2>${esc(label("extraEvents"))}</h2>${table(
              [label("time"), label("event"), label("amount")],
              events.map((e) => [
                time(e.seconds),
                esc(label(e.type === 0 ? "elite" : "swarm")),
                esc(e.count),
              ]),
            )}`
          : ""
      }`,
      "enemies",
    );
  }
  const entries = pages
    .filter((p) => p.path.split("/").length > 3 || p.path === "wiki/guide/")
    .map(({ path, title, description, category, searchText }) => ({
      path: route(path),
      title,
      description,
      category,
      text: searchText,
    }));
  add(
    "wiki/",
    label("home"),
    label("indexDescription"),
    `<form class="wiki-search" method="get" action="/official/wiki/" role="search"><label for="wiki-query">${esc(label("search"))}</label><div><input id="wiki-query" name="q" type="search" placeholder="${esc(label("placeholder"))}" maxlength="160"><button type="submit">${esc(label("submit"))}</button></div><label for="wiki-category">${esc(label("filter"))}</label><select id="wiki-category" name="category"><option value="">${esc(label("allFilter"))}</option>${[...categories, ["guide", label("guide")], ["world", label("world")]].map(([id, title]) => `<option value="${esc(id)}">${esc(title)}</option>`).join("")}</select></form><p id="wiki-search-status" role="status" aria-live="polite"></p><div id="wiki-search-results"></div><div id="wiki-browse"><h2>${esc(label("guide"))}</h2>${directory(editorial.featured.map(lookup))}<h2>${esc(label("home"))}</h2>${directory(categories.map(([id]) => lookup(`wiki/${id}/`)))}<h2>${esc(label("world"))}</h2>${directory([lookup("wiki/world/")])}</div>`,
    "guide",
  );
  const categoryNames = new Map([
      ...categories,
      ["guide", label("guide")],
      ["world", label("world")],
    ]),
    paths = new Set(pages.map((p) => route(p.path)));
  for (const p of pages)
    for (const match of p.body.matchAll(/href="(\/official\/wiki\/[^"#]*)"/g))
      if (!paths.has(match[1]))
        throw new Error(`Broken wiki relation: ${match[1]}`);
  return {
    pages: pages.map(({ category, searchText, ...page }) => ({
      ...page,
      title: `${page.title} | ${categoryNames.get(category)}`,
    })),
    searchIndex: {
      entries,
      labels: {
        count: labels.searchCount,
        empty: label("empty"),
        error: labels.searchError,
      },
    },
  };
}

export const buildWiki = (input) => buildWikiData(input).pages;
const defaultEditorial = validateEditorial(
  readJson("./data/wiki-editorial.json"),
);
export const featuredWiki = defaultEditorial.featured.map((path) => {
  const article = defaultEditorial.articles.find((a) => a.path === path),
    category = defaultEditorial.categories.find(
      ([id]) => path === `wiki/${id}/`,
    );
  return {
    path,
    title: article?.title ?? category?.[1] ?? path,
    description: article?.description?.includes("{{")
      ? ""
      : (article?.description ?? ""),
  };
});
