import { readFileSync } from "node:fs";

const data = JSON.parse(
  readFileSync(
    new URL("./data/gameplay.generated.json", import.meta.url),
    "utf8",
  ),
);
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const url = (path) => `/official/${path}`;
const link = (path, title) => `<a href="${url(path)}">${esc(title)}</a>`;
const itemMap = new Map(data.items.map((item) => [item.id, item]));
const weaponMap = new Map(data.weapons.map((item) => [item.id, item]));
const itemName = (id) =>
  itemMap.get(id)?.name ||
  weaponMap.get(id)?.name ||
  `항목 ${id} (이름 미등록)`;
const itemLink = (id) =>
  itemMap.has(id)
    ? link(`wiki/items/${id}/`, itemName(id))
    : weaponMap.has(id)
      ? link(`wiki/weapons/${id}/`, itemName(id))
      : esc(itemName(id));
const table = (heads, rows) =>
  `<div class="wiki-table-scroll" tabindex="0" aria-label="가로로 스크롤할 수 있는 자료 표"><table><thead><tr>${heads.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const definition = (rows) =>
  `<dl class="wiki-facts">${rows.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>`;
const categories = [
  ["items", "아이템"],
  ["crafts", "제작"],
  ["buildings", "건물"],
  ["weapons", "무기"],
  ["evolutions", "장비 진화"],
  ["enemies", "숲의 적"],
];
const provenance = `<aside class="wiki-provenance">게임 자료: <a href="${data.provenance.repository}/tree/${data.provenance.commit}">${data.provenance.tag}</a>. 현재 개발판에서는 달라질 수 있습니다.</aside>`;
function navigation(path, category) {
  const sections = [
    ["", "전체 도감"],
    ["guide", "안내"],
    ...categories,
    ["world", "세계와 인물"],
  ];
  if (path.split("/").length > 3) {
    const label = sections.find(([slug]) => slug === category)?.[1];
    return `<nav class="wiki-breadcrumb" aria-label="현재 위치">${link("wiki/", "도감")}<span aria-hidden="true">/</span>${link(`wiki/${category}/`, label)}</nav>`;
  }
  return `<nav class="wiki-nav" aria-label="도감 분류">${sections
    .map(([slug, label]) => {
      const target = slug ? `wiki/${slug}/` : "wiki/";
      const active =
        path === target
          ? "page"
          : slug === category && path !== "wiki/"
            ? "location"
            : "";
      return `<a href="${url(target)}"${active ? ` aria-current="${active}"` : ""}>${esc(label)}</a>`;
    })
    .join("")}</nav>`;
}
export const featuredWiki = [
  {
    path: "wiki/guide/survival/",
    title: "첫 생존 한 판",
    description: "이동, 카드 선택, 상자와 10분 보스",
  },
  {
    path: "wiki/weapons/",
    title: "무기 도감",
    description: `공개 릴리스의 무기 ${data.weapons.length}종`,
  },
  {
    path: "wiki/crafts/",
    title: "제작과 재료",
    description: "완성품에서 필요한 재료까지",
  },
];

export function buildWiki() {
  const pages = [];
  const add = (path, title, description, body, category = "guide") =>
    pages.push({
      path,
      title,
      description,
      section: "wiki",
      body: `<article class="wiki-article">${navigation(path, category)}<header><h1>${esc(title)}</h1><p class="wiki-lede">${esc(description)}</p></header>${body}${category === "world" ? '<aside class="wiki-provenance"><a href="https://lab.mascari4615.com/apps/karmolab/data/worldbook.json">공개 세계 설정</a> / 2026-11-19</aside>' : provenance}</article>`,
      category,
      searchText: body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " "),
    });
  const cards = (rows) =>
    `<ul class="wiki-cards">${rows.map((r) => `<li>${link(r.path, r.title)}${r.description ? `<p>${esc(r.description)}</p>` : ""}</li>`).join("")}</ul>`;
  const time = (seconds) =>
    `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const enemyName = (enemy) =>
    enemy.type === 1
      ? enemy.name
      : enemy.id === 3
        ? "위스프"
        : enemy.id === 0
          ? "슬라임"
          : `슬라임 ${enemy.id}`;
  const enemyLink = (id) => {
    const enemy = data.enemies.find((e) => e.id === id);
    return enemy
      ? link(`wiki/enemies/${id}/`, enemyName(enemy))
      : "알 수 없는 적";
  };
  add(
    "wiki/guide/survival/",
    "첫 생존 한 판",
    "슬라임 숲에서 10분을 버티고 숲의 주인을 쓰러뜨리세요.",
    `
    <img class="wiki-landscape" src="/official/assets/forest.webp" alt="슬라임 숲의 던전 입구" width="960" height="540">
    <h2>1. 먼저 이동부터</h2><p>기본 이동은 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 또는 방향키입니다. 적에게 둘러싸이기 전에 빈 공간을 향해 이동하세요. 처음에는 적을 쫓기보다 돌아올 길을 남겨 두는 편이 안전합니다.</p>
    <h2>2. 카드 선택으로 이번 판의 방향 정하기</h2><p>레벨이 오르면 강화 카드를 고릅니다. 한 장의 효과뿐 아니라 지금 쓰는 장비와의 연결을 보세요. ${link("wiki/weapons/", "무기 도감")}에서 장비를 확인하고, ${link("wiki/evolutions/", "진화 조건")}을 보고 강화 방향을 정할 수 있습니다.</p><p>기본 규칙의 다시 뽑기는 ${data.charges.RerollCharges}회, 건너뛰기는 ${data.charges.SkipCharges}회, 차단은 ${data.charges.BanCharges}회입니다. 원하는 선택이 없을 때 쓰되 초반에 모두 소모하지 마세요.</p>
    <h2>3. 정예와 상자</h2><p>2분부터 정예가 등장합니다. 정예를 쓰러뜨리면 강화 상자를 얻습니다. 진화 조건을 채웠다면 상자에서 진화를 얻을 수 있습니다. ${link("wiki/guide/timeline/", "시간표")}에서 다음 정예와 무리 출현을 확인하세요.</p>
    <h2>4. 10분 뒤의 목표</h2><p>10분에는 ${enemyLink(1)}이 등장합니다. 시간만 채우는 것으로 끝나지 않습니다. 원거리 공격과 돌진을 피하며 숲의 주인을 쓰러뜨리세요. 막혔다면 다음 판에는 ${link("wiki/evolutions/", "장비별 진화")} 하나를 목표로 삼으세요.</p>`,
    "guide",
  );
  add(
    "wiki/guide/timeline/",
    "슬라임 숲 시간표",
    "기본 위협 단계의 정예, 무리와 보스 등장 시점.",
    `${table(
      ["시간", "사건", "상대", "수"],
      data.events.map((event) => [
        time(event.seconds),
        event.type === 0
          ? event.guaranteedChest
            ? "정예, 상자 확정"
            : "정예"
          : "무리",
        enemyLink(event.enemyId),
        event.count,
      ]),
    )}<h2>10:00 숲의 주인</h2><p>${enemyLink(1)} 출현. 처치가 던전의 마지막 목표입니다.</p><p>위협 단계를 높이면 정예 수나 무리의 규모가 달라집니다. 이 표는 기본 단계의 시간표입니다.</p>`,
    "guide",
  );
  add(
    "wiki/evolutions/",
    "장비 진화",
    "강화 카드를 모으고 상자에서 한 단계 더 성장시키세요.",
    `<p>조건 카드를 모두 갖춘 뒤 상자를 열면 진화 보상을 받을 수 있습니다. 각 진화는 한 판에 한 번입니다. 검, 도깨비불과 네 가지 생활 도구를 포함한 여섯 진화가 있습니다.</p>${cards(data.evolutions.map((e) => ({ path: `wiki/evolutions/${e.id}/`, title: e.name, description: e.requirements.map((r) => `${r.name} ${r.count}회`).join(" + ") })))}`,
    "evolutions",
  );
  for (const evolution of data.evolutions)
    add(
      `wiki/evolutions/${evolution.id}/`,
      evolution.name,
      "조건을 갖춘 다음 상자에서 획득하는 진화.",
      `<p>${esc(evolution.description).replace(/\n/g, "<br>")}</p><h2>필요한 카드</h2>${table(
        ["카드", "필요 횟수"],
        evolution.requirements.map((r) => [esc(r.name), r.count]),
      )}<p>두 조건을 모두 채워야 합니다. 한 조건만 채웠다면 남은 카드의 횟수를 더 모으세요.</p><p>${link("wiki/guide/timeline/", "상자를 노릴 시간표")}, ${link("wiki/weapons/", "기본 장비 보기")}</p>`,
      "evolutions",
    );
  add(
    "wiki/enemies/",
    "숲의 적",
    "슬라임 숲에서 마주치는 적과 등장 시간.",
    cards(
      data.enemies.map((e) => ({
        path: `wiki/enemies/${e.id}/`,
        title: enemyName(e),
        description:
          e.type === 1
            ? "10분에 등장하는 숲의 주인"
            : `${time(Math.min(...data.waves.filter((w) => w.enemyIds.includes(e.id)).map((w) => w.start)))}부터 등장`,
      })),
    ),
    "enemies",
  );
  for (const enemy of data.enemies) {
    const waves = data.waves.filter((w) => w.enemyIds.includes(enemy.id));
    const events = data.events.filter((e) => e.enemyId === enemy.id);
    add(
      `wiki/enemies/${enemy.id}/`,
      enemyName(enemy),
      enemy.type === 1
        ? "숲의 마지막 상대"
        : "슬라임 숲의 주민이자 던전의 상대",
      `<h2>언제 만날까?</h2><p>${waves.map((w) => `${time(w.start)} ~ ${time(w.end)}`).join(", ")}</p>${enemy.type === 1 ? "<h2>상대하는 법</h2><p>슬라임 왕은 투사체 공격과 돌진을 사용합니다. 정면에 오래 머무르지 말고, 공격이 시작되면 피할 공간을 확보하세요.</p>" : "<h2>이동할 공간 남기기</h2><p>무리 사이로 깊게 들어가기보다 비어 있는 방향을 찾으세요. 정예나 무리가 겹치는 시간에는 다음 이동 경로를 먼저 확보하는 편이 안전합니다.</p>"}${
        events.length
          ? `<h2>추가 출현</h2>${table(
              ["시간", "종류", "수"],
              events.map((e) => [
                time(e.seconds),
                e.type === 0 ? "정예" : "무리",
                e.count,
              ]),
            )}`
          : ""
      }<p>${link("wiki/guide/timeline/", "전체 시간표")}, ${link("wiki/guide/survival/", "처음 한 판 안내")}</p>`,
      "enemies",
    );
  }
  add(
    "wiki/guide/",
    "아이템과 제작",
    "재료를 모아 다음 장비를 만드는 법.",
    `
    <h2>만들 물건부터 고르기</h2><p>${link("wiki/crafts/", "제작 목록")}에서 완성품을 고르면 재료와 성공 확률을 볼 수 있습니다. 재료 이름을 따라가면 그 재료로 만드는 다른 물건도 찾을 수 있습니다.</p>
    <h2>갑옷을 한 단계씩</h2><p>${link("wiki/crafts/9000001/", "가죽 갑옷")}은 ${itemLink(9000000)} 한 개가 필요하며 성공 확률은 90%입니다. 나무 갑옷부터 준비한 뒤 다음 단계의 재료로 사용하세요.</p>
    <h2>건설 재료 확인하기</h2><p>${link("wiki/buildings/", "건물 목록")}에는 차지하는 가로와 세로 칸 수, 필요한 재료가 있습니다. 건물 이름을 고르면 재료의 다른 사용처도 볼 수 있습니다.</p>
    <h2>전투 장비를 강화하려면</h2><p>생존 던전의 장비는 카드로 강화합니다. ${link("wiki/evolutions/", "진화 조건")}에서 장비별로 필요한 카드와 횟수를 확인하세요.</p>`,
  );
  const characters = [
    [
      "yawn",
      "욘",
      "잠 많은 마녀",
      "깊은 숲, 거대한 나무 아래 반지하 집에 사는 마녀. 사람을 행복하게 만드는 주문을 연구합니다.",
      "헝클어진 주황 머리, 둥근 안경, 졸린 눈매. 늘어진 모자와 나선 무늬 귀마개를 씁니다.",
      "귀찮다는 말을 입에 달고 있지만 마음은 따뜻합니다. 소파와 이불을 좋아하고, 인형들과 함께 지냅니다.",
    ],
    [
      "ring",
      "링",
      "장난기 많은 강시 메이드",
      "강시 혈통의 메이드. 장난기와 애교로 저택의 일상에 활기를 더합니다.",
      "성실하게 집을 돌보는 알리사와는 다른 방식으로 저택의 동료들과 어울립니다.",
      "욘과 알리사가 함께하는 저택의 일원입니다.",
    ],
    [
      "alisa",
      "알리사",
      "저택을 돌보는 메이드",
      "나무 저택의 일상을 돌보는 메이드. 냉정해 보이지만 맡은 일을 성실하게 해냅니다.",
      "욘이 집 안에서 보내는 긴 시간 곁에는 저택을 돌보는 알리사가 있습니다.",
      "욘과 링, 서로 다른 성격의 동료들과 함께 저택에서 지냅니다.",
    ],
  ];
  for (const [slug, name, role, intro, appearance, relations] of characters)
    add(
      `wiki/world/${slug}/`,
      name,
      role,
      `<div class="wiki-character"><img src="/official/assets/${slug}.webp" alt="${esc(name)}의 상반신 일러스트" width="520" height="520"><div><h2>인물 소개</h2><p>${esc(intro)}</p><p>${esc(appearance)}</p><h2>저택의 일상</h2><p>${esc(relations)}</p><ul>${characters
        .filter((c) => c[0] !== slug)
        .map((c) => `<li>${link(`wiki/world/${c[0]}/`, c[1])}</li>`)
        .join("")}</ul></div></div>`,
      "world",
    );
  add(
    "wiki/world/undo/",
    "운도, 가마와 한울",
    "빛을 향한 면과 등진 면이 다른 행성.",
    `<p>운도는 항성 가마를 도는 행성입니다. 동주기자전을 하므로 가마를 향한 면과 반대 면 사이에 온도 차이가 있습니다. 한울은 운도의 위성입니다.</p>${table(
      ["천체", "이름", "관계"],
      [
        ["항성", "가마", "운도가 도는 별"],
        ["행성", "운도", "가마를 향한 면과 반대 면의 온도 차이"],
        ["위성", "한울", "운도의 위성"],
      ],
    )}<p>욘의 집은 운도의 숲에 자리합니다. ${link("wiki/world/places/", "집과 마을, 슬라임 숲")}에서 일상의 무대를 둘러보세요.</p>`,
    "world",
  );
  add(
    "wiki/world/places/",
    "저택에서 슬라임 숲까지",
    "집, 마을, 숲이 이어지는 작은 생활권.",
    `<h2>욘의 집</h2><p>깊은 숲 속, 거대한 나무 아래 반지하 집. 집 앞은 나무가 빽빽하지 않아 시야가 트여 있습니다. 집 밖을 좋아하지 않는 욘은 창가에서 바깥을 바라보곤 합니다.</p><h2>흰색 마을</h2><p>욘의 집에서 걸어서 갈 수 있는 따뜻한 시골 마을. 주민들의 생활과 작은 작업장이 모이는 곳입니다.</p><h2>슬라임 숲</h2><p>슬라임이 많이 살아서 붙은 이름. 축축한 곳, 그늘진 곳, 햇빛 드는 곳마다 조금씩 다른 슬라임을 만날 수 있습니다. 평소의 숲과 던전에서의 전투는 같은 모습의 생물을 다르게 만나게 합니다.</p><p>${link("wiki/guide/survival/", "슬라임 숲에서의 첫 전투")}, ${link("wiki/world/slimes/", "슬라임의 생태")}</p>`,
    "world",
  );
  add(
    "wiki/world/slimes/",
    "운도의 슬라임",
    "기원은 몰라도, 어디에나 있는 생물.",
    `<p>슬라임은 이 세계에 원래부터 있던 생물입니다. 반투명한 젤리 몸체에 눈과 입이 있고, 환경에 따라 색과 질감이 조금씩 다릅니다.</p><p>습한 곳에서는 더 투명하고 물기가 많아 보이고, 그늘에서는 어두운 빛을 띱니다. 마나 농도가 높은 곳을 좋아하는 듯하지만 이유는 분명하지 않습니다.</p><h2>분열과 흡수</h2><p>분열하거나 합쳐지는 일이 자연스럽게 일어납니다. 몸속에 무언가를 품는 경우도 있고 오래된 개체일수록 많이 담고 있기도 합니다.</p><p>평소의 슬라임은 공격적이지 않습니다. 생태 설정과 던전의 적 출현 규칙은 구분해서 읽어 주세요. 전투 중 등장 시점은 ${link("wiki/enemies/", "숲의 적 도감")}에서 확인할 수 있습니다.</p>`,
    "world",
  );
  add(
    "wiki/world/",
    "세계와 인물",
    "잠 많은 마녀 욘과, 저택에서 함께 지내는 동료들.",
    `
    <h2>저택의 사람들</h2>${cards(characters.map((c) => ({ path: `wiki/world/${c[0]}/`, title: c[1], description: c[2] })))}<h2>저택 바깥의 세계</h2>${cards(
      [
        {
          path: "wiki/world/undo/",
          title: "운도, 가마와 한울",
          description: "행성과 두 천체의 관계",
        },
        {
          path: "wiki/world/places/",
          title: "저택에서 숲까지",
          description: "마을과 숲의 일상",
        },
        {
          path: "wiki/world/slimes/",
          title: "슬라임의 생태",
          description: "젤리 몸체 안에 품은 것들",
        },
      ],
    )}`,
    "world",
  );
  add(
    "wiki/items/",
    "아이템 도감",
    `${data.items.length}개 아이템의 보관 수량과 제작 연결.`,
    table(
      ["아이템", "최대 보관 수량"],
      data.items.map((i) => [
        link(`wiki/items/${i.id}/`, i.name),
        esc(i.maxAmount),
      ]),
    ),
    "items",
  );
  for (const item of data.items) {
    const recipes = data.crafts.filter((c) => c.resultItemId === item.id);
    const uses = data.crafts.filter((c) =>
      c.items.some((i) => i.itemId === item.id),
    );
    const buildings = data.buildings.filter((b) => b.costItemId === item.id);
    add(
      `wiki/items/${item.id}/`,
      item.name,
      `한 묶음에 최대 ${item.maxAmount}개 보관.`,
      `${definition([
        ["한 묶음 수량", item.maxAmount],
      ])}${recipes.length ? `<h2>제작</h2><ul>${recipes.map((c) => `<li>${link(`wiki/crafts/${c.id}/`, c.name)}: ${esc(c.resultAmount)}개, 성공 ${esc(c.percentage)}%</li>`).join("")}</ul>` : ""}${uses.length || buildings.length ? `<h2>사용처</h2><ul>${uses.map((c) => `<li>${link(`wiki/crafts/${c.id}/`, c.name)} 제작</li>`).join("")}${buildings.map((b) => `<li>${link(`wiki/buildings/${b.id}/`, b.name)} 건설</li>`).join("")}</ul>` : ""}${weaponMap.has(item.id) ? `<p>${link(`wiki/weapons/${item.id}/`, `${item.name} 무기 정보`)}</p>` : ""}`,
      "items",
    );
  }
  add(
    "wiki/crafts/",
    "제작과 재료",
    `${data.crafts.length}개 제작법의 결과물과 성공 확률.`,
    table(
      ["제작법", "결과물", "개수", "성공 확률"],
      data.crafts.map((c) => [
        link(`wiki/crafts/${c.id}/`, c.name),
        itemLink(c.resultItemId),
        esc(c.resultAmount),
        `${esc(c.percentage)}%`,
      ]),
    ),
    "crafts",
  );
  for (const c of data.crafts)
    add(
      `wiki/crafts/${c.id}/`,
      `${c.name} 제작`,
      `${c.resultAmount}개 제작, 성공 확률 ${c.percentage}%.`,
      `<p>결과물: ${itemLink(c.resultItemId)}</p>${definition([
        ["완성 수량", c.resultAmount],
        ["성공 확률", `${c.percentage}%`],
      ])}<h2>필요한 재료</h2>${table(
        ["재료", "수량"],
        c.items.map((i) => [itemLink(i.itemId), esc(i.amount)]),
      )}`,
      "crafts",
    );
  add(
    "wiki/buildings/",
    "건물 도감",
    `${data.buildings.length}개 건물의 크기와 건설 재료.`,
    table(
      ["건물", "크기", "재료", "수량"],
      data.buildings.map((b) => [
        link(`wiki/buildings/${b.id}/`, b.name),
        `${esc(b.w)} × ${esc(b.l)}`,
        itemLink(b.costItemId),
        esc(b.costAmount),
      ]),
    ),
    "buildings",
  );
  for (const b of data.buildings)
    add(
      `wiki/buildings/${b.id}/`,
      b.name,
      `${b.w} × ${b.l}칸, ${itemName(b.costItemId)} ${b.costAmount}개 필요.`,
      `${definition([
        ["크기", `${b.w} × ${b.l}칸`],
        ...(b.slots ? [["보관 슬롯", b.slots]] : []),
      ])}<h2>건설 재료</h2><p>${itemLink(b.costItemId)} ${esc(b.costAmount)}개</p>`,
      "buildings",
    );
  add(
    "wiki/weapons/",
    "무기 도감",
    `${data.weapons.length}개 무기의 기본 가격과 보관 정보.`,
    table(
      ["무기", "구매가", "판매가"],
      data.weapons.map((w) => [
        link(`wiki/weapons/${w.id}/`, w.name),
        esc(w.purchasePrice),
        esc(w.salePrice),
      ]),
    ),
    "weapons",
  );
  for (const w of data.weapons)
    add(
      `wiki/weapons/${w.id}/`,
      w.name,
      w.description || `구매가 ${w.purchasePrice}, 판매가 ${w.salePrice}.`,
      `${definition([
        ["한 묶음 수량", w.maxAmount],
        ["기본 구매가", w.purchasePrice],
        ["기본 판매가", w.salePrice],
      ])}${itemMap.has(w.id) ? `<p>${link(`wiki/items/${w.id}/`, "제작과 사용처")}</p>` : ""}`,
      "weapons",
    );
  const entries = pages
    .filter((p) => p.path.split("/").length > 3 || p.path === "wiki/guide/")
    .map(({ path, title, description, category, searchText }) => ({
      path: url(path),
      title,
      description,
      category,
      text: searchText.slice(0, 12000),
    }));
  add(
    "wiki/",
    "도감",
    "슬라임 숲 공략, 장비와 제작법.",
    `<form class="wiki-search" method="get" action="/official/wiki/" role="search"><label for="wiki-query">도감 검색</label><div><input id="wiki-query" name="q" type="search" placeholder="아이템, 무기, 재료 이름" maxlength="160"><button type="submit">찾기</button></div><label for="wiki-category">분류</label><select id="wiki-category" name="category"><option value="">전체</option>${[...categories, ["guide", "안내"], ["world", "세계"]].map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></form><p id="wiki-search-status" role="status" aria-live="polite"></p><div id="wiki-search-results"></div><div id="wiki-browse"><h2>공략</h2>${cards(featuredWiki)}<h2>도감</h2>${cards(categories.map(([key, title]) => ({ path: `wiki/${key}/`, title, description: `${data[key].length}종` })))}<h2>세계와 인물</h2>${cards([{ path: "wiki/world/", title: "운도와 저택의 사람들", description: "욘, 알리사, 링과 숲의 생활" }])}</div><script type="application/json" id="wiki-search-data">${JSON.stringify(entries).replace(/</g, "\\u003c")}</script>`,
  );
  const categoryLabel = Object.fromEntries([
    ...categories,
    ["guide", "안내"],
    ["world", "세계"],
  ]);
  return pages.map(({ category, searchText, ...page }) => ({
    ...page,
    title: `${page.title} | ${categoryLabel[category]}`,
  }));
}
