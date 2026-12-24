export function validateGameplay(data) {
  const fail = (message) => {
    throw new Error(`Invalid gameplay source: ${message}`);
  };
  const number = (value, label, integer = false) => {
    if (
      !Number.isFinite(value) ||
      value < 0 ||
      (integer && !Number.isInteger(value))
    )
      fail(label);
  };
  const text = (value, label) => {
    if (typeof value !== "string" || value.length > 50000) fail(label);
  };
  if (data?.schemaVersion !== 2) fail("schemaVersion");
  if (!/^[a-f0-9]{40}$/.test(data.provenance?.commit || "")) fail("commit");
  if (
    !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(
      data.provenance?.repository || "",
    )
  )
    fail("repository");
  text(data.provenance.ref, "ref");
  for (const category of [
    "items",
    "crafts",
    "buildings",
    "weapons",
    "evolutions",
    "enemies",
  ]) {
    if (!Array.isArray(data[category]) || data[category].length > 10000)
      fail(category);
    const ids = new Set();
    for (const record of data[category]) {
      number(record.id, `${category}.id`, true);
      if (ids.has(record.id)) fail(`${category}.duplicate`);
      ids.add(record.id);
      if (!record.name) fail(`${category}.name`);
      text(record.name, `${category}.name`);
      if (record.description !== undefined)
        text(record.description, `${category}.description`);
    }
  }
  const items = new Set([...data.items, ...data.weapons].map((r) => r.id));
  for (const item of data.items) number(item.maxAmount, "capacity", true);
  for (const weapon of data.weapons)
    for (const key of ["maxAmount", "purchasePrice", "salePrice"])
      number(weapon[key], `weapon.${key}`);
  for (const craft of data.crafts) {
    if (!items.has(craft.resultItemId) || !Array.isArray(craft.items))
      fail("craft.result");
    number(craft.resultAmount, "craft.amount", true);
    number(craft.percentage, "craft.chance");
    if (craft.percentage > 100) fail("craft.chance");
    for (const item of craft.items) {
      if (!items.has(item.itemId)) fail("craft.material");
      number(item.amount, "craft.material.amount", true);
    }
  }
  for (const building of data.buildings) {
    if (!items.has(building.costItemId)) fail("building.material");
    for (const key of ["w", "l", "slots", "costAmount"])
      number(building[key], `building.${key}`, true);
  }
  const enemies = new Set(data.enemies.map((r) => r.id));
  if (!Array.isArray(data.events) || !Array.isArray(data.waves))
    fail("timeline");
  for (const event of data.events) {
    number(event.seconds, "event.seconds");
    number(event.count, "event.count", true);
    if (![0, 1].includes(event.type) || !enemies.has(event.enemyId))
      fail("event.reference");
  }
  for (const wave of data.waves) {
    number(wave.start, "wave.start");
    number(wave.end, "wave.end");
    if (
      wave.end < wave.start ||
      !Array.isArray(wave.enemyIds) ||
      wave.enemyIds.some((id) => !enemies.has(id))
    )
      fail("wave.reference");
  }
  if (
    !Array.isArray(data.controls) ||
    !data.controls.length ||
    data.controls.some((k) => typeof k !== "string" || !/^\w+$/.test(k))
  )
    fail("controls");
  if (!data.dungeon?.name) fail("dungeon");
  text(data.dungeon.name, "dungeon.name");
  text(data.dungeon.description, "dungeon.description");
  number(data.dungeon.duration, "dungeon.duration");
  for (const evolution of data.evolutions) {
    number(evolution.maxStack, "evolution.maxStack", true);
    if (!Array.isArray(evolution.requirements)) fail("evolution.requirements");
    for (const r of evolution.requirements) {
      text(r.name, "card.name");
      number(r.count, "card.count", true);
    }
  }
  for (const key of ["RerollCharges", "SkipCharges", "BanCharges"])
    number(data.charges?.[key], "charges", true);
  number(data.progression?.base, "progression.base");
  if (!Array.isArray(data.progression.bands) || !data.progression.bands.length)
    fail("progression.bands");
  for (const band of data.progression.bands)
    for (const key of ["fromLevel", "increment", "barrierExtra"])
      number(band[key], `progression.${key}`);
  return data;
}

export function validateEditorial(data) {
  if (
    data?.schemaVersion !== 1 ||
    !Array.isArray(data.articles) ||
    !Array.isArray(data.categories) ||
    !data.labels ||
    !data.policy
  )
    throw new Error("Invalid wiki editorial source");
  const paths = new Set();
  if (Object.values(data.labels).some((value) => typeof value !== "string"))
    throw new Error("Invalid wiki label");
  for (const [id, title] of data.categories)
    if (
      ![
        "items",
        "crafts",
        "buildings",
        "weapons",
        "evolutions",
        "enemies",
      ].includes(id) ||
      typeof title !== "string"
    )
      throw new Error("Invalid wiki category");
  for (const article of data.articles) {
    if (
      !/^wiki\/(?:[a-z0-9-]+\/)+$/.test(article.path) ||
      paths.has(article.path) ||
      (typeof article.title !== "string" &&
        typeof article.titleSource !== "string") ||
      typeof article.description !== "string" ||
      !["guide", "world"].includes(article.category) ||
      !Array.isArray(article.blocks)
    )
      throw new Error("Invalid wiki editorial article");
    paths.add(article.path);
    for (const block of article.blocks) {
      if (
        ![
          "heading",
          "paragraph",
          "links",
          "image",
          "controls",
          "charges",
          "dungeonObjective",
          "progression",
          "timeline",
          "dolls",
          "worldSection",
        ].includes(block.type)
      )
        throw new Error("Invalid editorial block");
      if (
        ["heading", "paragraph"].includes(block.type) &&
        typeof block.text !== "string"
      )
        throw new Error("Invalid editorial text");
      if (
        block.type === "links" &&
        (!Array.isArray(block.paths) ||
          block.paths.some((path) => typeof path !== "string"))
      )
        throw new Error("Invalid editorial relations");
      if (
        block.type === "worldSection" &&
        (typeof block.doc !== "string" || typeof block.section !== "string")
      )
        throw new Error("Invalid world selector");
    }
  }
  return data;
}

export function validateCharacters(data) {
  if (!Array.isArray(data)) throw new Error("Invalid public character source");
  const ids = new Set();
  for (const character of data) {
    if (
      typeof character.id !== "string" ||
      !/^[a-z0-9-]+$/.test(character.id) ||
      ids.has(character.id) ||
      typeof character.name !== "string" ||
      !character.name ||
      typeof character.line !== "string" ||
      typeof character.summary !== "string" ||
      !Array.isArray(character.paragraphs) ||
      character.paragraphs.some((p) => typeof p !== "string")
    )
      throw new Error("Invalid public character record");
    ids.add(character.id);
  }
  return data;
}

export function recordDisplayNames(
  records,
  formatDuplicate,
  reservedNames = [],
) {
  const reserved = new Set(
    reservedNames.map((name) => name.normalize("NFKC").trim()),
  );
  const groups = new Map();
  for (const record of records) {
    const key = record.name.normalize("NFKC").trim();
    const group = groups.get(key) || [];
    group.push(record);
    groups.set(key, group);
  }
  const names = new Map();
  for (const group of groups.values())
    for (const record of group)
      names.set(
        record.id,
        group.length > 1 || reserved.has(record.name.normalize("NFKC").trim())
          ? formatDuplicate(record.name, record.id)
          : record.name,
      );
  for (let attempt = 0; attempt <= records.length; attempt++) {
    const collisions = new Map();
    for (const [id, name] of names) {
      const ids = collisions.get(name) || [];
      ids.push(id);
      collisions.set(name, ids);
    }
    const duplicate = [...collisions.values()].filter((ids) => ids.length > 1);
    if (!duplicate.length) return names;
    for (const ids of duplicate)
      for (const id of ids) names.set(id, formatDuplicate(names.get(id), id));
  }
  throw new Error("Record display names remain ambiguous");
}
