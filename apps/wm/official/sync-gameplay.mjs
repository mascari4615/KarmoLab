import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { validateGameplay, validateEditorial } from "./wiki-data.mjs";

const stdout = process.argv.includes("--stdout");
const [repository, tag, expectedCommit] = process.argv
  .slice(2)
  .filter((arg) => arg !== "--stdout");
if (!repository || !tag || tag.startsWith("-"))
  throw new Error(
    "Usage: node sync-gameplay.mjs <public-game-checkout> <ref> [expectedCommit]",
  );
const git = (...args) =>
  execFileSync(
    "git",
    ["-C", repository, "-c", "core.quotepath=false", ...args],
    {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    },
  );
const commit = git(
  "rev-parse",
  "--verify",
  "--end-of-options",
  `${tag}^{commit}`,
).trim();
if (
  !/^[a-f0-9]{40}$/.test(commit) ||
  (expectedCommit && expectedCommit !== commit)
)
  throw new Error("Release commit mismatch");
const root = "Assets/_WitchMendokusai/";
const editorial = validateEditorial(
  JSON.parse(
    readFileSync(
      new URL("./data/wiki-editorial.json", import.meta.url),
      "utf8",
    ),
  ),
);
const policy = editorial.policy;
const source = (path) => git("show", `${commit}:${root}${path}`);
const resolveCache = new Map();
const guidPaths = new Map(
  git(
    "-c",
    "core.quotepath=false",
    "grep",
    "-n",
    "^guid: ",
    commit,
    "--",
    `:(glob)${root}**/*.meta`,
  )
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const match = line.match(
        /^[a-f0-9]{40}:(.*)\.meta:\d+:guid: ([a-f0-9]{32})$/,
      );
      if (!match) throw new Error("Invalid asset GUID index");
      return [match[2], match[1]];
    }),
);
function resolveGuid(guid) {
  if (!resolveCache.has(guid)) {
    const path = guidPaths.get(guid);
    if (!path) throw new Error(`Missing release reference ${guid}`);
    resolveCache.set(guid, git("show", `${commit}:${path}`));
  }
  return resolveCache.get(guid);
}
const field = (text, key) => {
  const raw =
    text.match(new RegExp(`<${key}>k__BackingField: *(.*)`))?.[1]?.trim() || "";
  if (raw.startsWith('"')) {
    const quoted = text.match(
      new RegExp(`<${key}>k__BackingField: *("(?:[^"\\\\]|\\\\.)*")`),
    )?.[1];
    if (!quoted) throw new Error(`Cannot decode ${key}`);
    return JSON.parse(quoted.replace(/\r?\n\s*/g, " "));
  }
  return /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw;
};
const paths = git(
  "ls-tree",
  "-r",
  "--name-only",
  commit,
  `${root}Domain/Crafting/Equipment/Weapon/`,
)
  .split("\n")
  .filter((p) => p.endsWith(".asset"));
const weapons = paths
  .map((path) => {
    const text = git("show", `${commit}:${path}`);
    return Object.fromEntries(
      [
        "ID",
        "Name",
        "Description",
        "MaxAmount",
        "PurchasePrice",
        "SalePrice",
      ].map((k) => [k.charAt(0).toLowerCase() + k.slice(1), field(text, k)]),
    );
  })
  .filter((w) => Number.isInteger(w.iD))
  .map(({ iD, ...w }) => ({ id: iD, ...w }));
const data = {
  schemaVersion: 2,
  provenance: {
    ref: tag,
    tag,
    commit,
    repository: "https://github.com/Mascari4615/Witch-Mendokusai",
    scope:
      "Release source records; availability and runtime overrides may differ.",
  },
  items: JSON.parse(source("Resources/items.json")).items,
  crafts: JSON.parse(source("Resources/crafts.json")).recipes,
  buildings: JSON.parse(source("Resources/buildings.json")).buildings,
  weapons,
};
const rules = source("Domain/Dungeon/Survival/SurvivalRunRules.asset");
data.evolutions = [
  ...rules
    .split("  EvolutionCards:")[1]
    .split("  EnemySoftCap:")[0]
    .matchAll(/guid: ([a-f0-9]{32})/g),
].map(([, guid]) => {
  const text = resolveGuid(guid);
  const requirements = [
    ...(text.split("<Requirements>k__BackingField:")[1] || "").matchAll(
      /guid: ([a-f0-9]{32})[^\n]*\n\s+Stack: (\d+)/g,
    ),
  ].map(([, cardGuid, count]) => {
    const card = resolveGuid(cardGuid);
    return {
      id: field(card, "ID"),
      name: field(card, "Name"),
      count: Number(count),
    };
  });
  return {
    id: field(text, "ID"),
    name: field(text, "Name"),
    description: field(text, "Description"),
    maxStack: field(text, "MaxStack"),
    requirements,
  };
});
const dungeonPaths = git(
  "ls-tree",
  "-r",
  "--name-only",
  commit,
  `${root}Domain/Dungeon/Dungeon/`,
)
  .split("\n")
  .filter((path) => path.endsWith(".asset"));
const dungeons = dungeonPaths.map((path) => git("show", `${commit}:${path}`));
const dungeon = dungeons.find((text) => field(text, "ID") === policy.dungeonId);
if (!dungeon)
  throw new Error("Configured dungeon is absent from selected source");
const eventGuid = dungeon.match(
  /<EventTable>k__BackingField:.*guid: ([a-f0-9]{32})/,
)?.[1];
if (!eventGuid) throw new Error("Dungeon has no event table reference");
const eventText = resolveGuid(eventGuid);
const enemyGuids = new Set(
  [
    ...dungeon
      .split("<MonsterWaves>k__BackingField:")[1]
      .split("  <ResourceNodeWaves>")[0]
      .matchAll(/guid: ([a-f0-9]{32})/g),
  ].map((m) => m[1]),
);
for (const match of eventText.matchAll(
  /<Monster>k__BackingField:.*guid: ([a-f0-9]{32})/g,
))
  enemyGuids.add(match[1]);
data.enemies = [...enemyGuids]
  .map((guid) => {
    const text = resolveGuid(guid);
    return {
      id: field(text, "ID"),
      name: field(text, "Name"),
      description: field(text, "Description"),
      type: field(text, "Type"),
      guid,
    };
  })
  .filter(
    (enemy) =>
      Number.isInteger(enemy.id) && (enemy.type === 0 || enemy.type === 1),
  );
data.waves = dungeon
  .split("  - <Monsters>k__BackingField:")
  .slice(1)
  .map((block) => ({
    start: Number(block.match(/<StartTime>k__BackingField: (\d+)/)?.[1]),
    end: Number(block.match(/<EndTime>k__BackingField: (\d+)/)?.[1]),
    enemyIds: [
      ...block.split("<StartTime>")[0].matchAll(/guid: ([a-f0-9]{32})/g),
    ]
      .map((m) => data.enemies.find((e) => e.guid === m[1])?.id)
      .filter((id) => id !== undefined),
  }))
  .filter((w) => Number.isFinite(w.start));
data.events = eventText
  .split("  - <Time>k__BackingField: ")
  .slice(1)
  .map((block) => ({
    seconds: Number(block.split("\n")[0]),
    type: Number(block.match(/<Type>k__BackingField: (\d+)/)?.[1]),
    enemyId: data.enemies.find((e) => block.includes(e.guid))?.id,
    count: Number(block.match(/<Count>k__BackingField: (\d+)/)?.[1]),
    guaranteedChest: block.includes("<GuaranteedChest>k__BackingField: 1"),
  }));
data.bossSeconds = field(dungeon, "TimeBySecond");
data.dungeon = {
  id: field(dungeon, "ID"),
  name: field(dungeon, "Name"),
  description: field(dungeon, "Description"),
  duration: field(dungeon, "TimeBySecond"),
  objectiveType: field(dungeon, "ObjectiveType"),
  clearValue: field(dungeon, "ClearValue"),
};
data.progression = {
  base: Number(rules.match(/ExpBaseRequired: ([\d.]+)/)?.[1]),
  bands: [
    ...(
      rules.split("ExpCurveBands:")[1]?.split("ExpBarrierGainMultiplier:")[0] ||
      ""
    ).matchAll(
      /FromLevel: ([\d.]+)\s+Increment: ([\d.]+)\s+BarrierExtra: ([\d.]+)/g,
    ),
  ].map(([, level, increment, extra]) => ({
    fromLevel: Number(level),
    increment: Number(increment),
    barrierExtra: Number(extra),
  })),
};
data.controls = JSON.parse(source("Core/Input/WMInput.inputactions"))
  .maps.filter((m) => m.name === "Player")
  .flatMap((m) => m.bindings)
  .filter((b) => b.action === "Move" && b.path.startsWith("<Keyboard>"))
  .map((b) => b.path.replace("<Keyboard>/", ""));
data.charges = Object.fromEntries(
  ["RerollCharges", "SkipCharges", "BanCharges"].map((key) => [
    key,
    Number(rules.match(new RegExp(`${key}: (\\d+)`))?.[1]),
  ]),
);
for (const enemy of data.enemies) delete enemy.guid;
const hiddenPatterns = policy.hiddenNamePatterns.map(
  (pattern) => new RegExp(pattern, "i"),
);
const hidden = (record) =>
  hiddenPatterns.some((pattern) => pattern.test(record.name));
const excludedItemIds = new Set([
  ...policy.excludedItemIds,
  ...data.items.filter(hidden).map((r) => r.id),
]);
const excludedBuildingIds = new Set([
  ...policy.excludedBuildingIds,
  ...data.buildings.filter(hidden).map((r) => r.id),
]);
const excludedCraftIds = new Set(
  data.crafts
    .filter(
      (c) =>
        excludedItemIds.has(c.resultItemId) ||
        c.items.some((i) => excludedItemIds.has(i.itemId)),
    )
    .map((c) => c.id),
);
for (const b of data.buildings)
  if (excludedItemIds.has(b.costItemId)) excludedBuildingIds.add(b.id);
data.items = data.items.filter((i) => !excludedItemIds.has(i.id));
data.crafts = data.crafts.filter((c) => !excludedCraftIds.has(c.id));
data.buildings = data.buildings.filter((b) => !excludedBuildingIds.has(b.id));
data.weapons = data.weapons.map((w) => ({
  ...w,
  description: w.description
    .split(/(?<=[.!?。])\s*/)
    .filter(
      (s) =>
        !policy.omitDescriptionSentences.some((term) =>
          s.toLowerCase().includes(term.toLowerCase()),
        ),
    )
    .join(" "),
}));
data.weapons = data.weapons.filter((w) => !hidden(w));
data.editorial = {
  excludedItemIds: [...excludedItemIds],
  excludedCraftIds: [...excludedCraftIds],
  excludedBuildingIds: [...excludedBuildingIds],
};
validateGameplay(data);
if (!stdout) {
  mkdirSync(new URL("./data/", import.meta.url), { recursive: true });
  writeFileSync(
    new URL("./data/gameplay.generated.json", import.meta.url),
    JSON.stringify(data, null, 2) + "\n",
  );
  console.log(
    JSON.stringify(
      Object.fromEntries(
        ["items", "crafts", "buildings", "weapons"].map((k) => [
          k,
          data[k].length,
        ]),
      ),
    ),
  );
} else process.stdout.write(JSON.stringify(data));
