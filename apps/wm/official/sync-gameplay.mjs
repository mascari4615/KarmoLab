import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";

const repository = process.argv[2];
if (!repository)
  throw new Error("Usage: node sync-gameplay.mjs <public-game-checkout>");
const tag = "v0.0.9";
const commit = "f2cec0686c7d2c18d07befeda5bd8755cd3abbf9";
const git = (...args) =>
  execFileSync("git", ["-C", repository, ...args], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
if (git("rev-parse", `${tag}^{commit}`).trim() !== commit)
  throw new Error("Release commit mismatch");
const root = "Assets/_WitchMendokusai/";
const source = (path) => git("show", `${commit}:${root}${path}`);
const resolveCache = new Map();
function resolveGuid(guid) {
  if (!resolveCache.has(guid)) {
    const match = git("grep", "-l", `guid: ${guid}`, commit, "--", "*.meta")
      .trim()
      .split("\n")[0];
    if (!match) throw new Error(`Missing release reference ${guid}`);
    const path = match.slice(commit.length + 1, -5);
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
  provenance: {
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
    requirements,
  };
});
const dungeon = source("Domain/Dungeon/Dungeon/D_0_슬라임숲.asset");
const eventText = source("Domain/Dungeon/Survival/SET_SlimeForest10.asset");
const enemyGuids = new Set(
  [
    ...dungeon
      .split("<MonsterWaves>k__BackingField:")[1]
      .split("<Survival")[0]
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
const excludedItemIds = new Set([
  10, 11, 12, 13, 14, 16, 17, 18, 19, 24, 27, 31, 32, 33, 34, 35, 41, 43, 44,
  45, 46, 54, 55, 56, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 9000006,
]);
const excludedBuildingIds = new Set([2, 3]);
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
    .filter((s) => !/(임시|테스트|TODO|TBD|TEMP|placeholder)/i.test(s))
    .join(" "),
}));
data.editorial = {
  excludedItemIds: [...excludedItemIds],
  excludedCraftIds: [...excludedCraftIds],
  excludedBuildingIds: [...excludedBuildingIds],
};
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
