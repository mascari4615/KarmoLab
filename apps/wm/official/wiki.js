(() => {
  const source = document.getElementById("wiki-search-data");
  const form = document.querySelector(".wiki-search");
  if (!source || !form) return;
  let entries;
  try {
    entries = JSON.parse(source.textContent);
  } catch {
    return;
  }
  const query = document.getElementById("wiki-query");
  const category = document.getElementById("wiki-category");
  const results = document.getElementById("wiki-search-results");
  const status = document.getElementById("wiki-search-status");
  const browse = document.getElementById("wiki-browse");
  const normalize = (value) =>
    value.normalize("NFKC").toLocaleLowerCase("ko").replace(/\s+/g, " ").trim();
  function render() {
    const words = normalize(query.value).split(" ").filter(Boolean);
    const selected = category.value;
    const active = words.length > 0 || selected !== "";
    results.replaceChildren();
    browse.hidden = active;
    if (!active) {
      status.textContent = "";
      return;
    }
    const matches = entries.filter(
      (entry) =>
        (!selected || entry.category === selected) &&
        words.every((word) =>
          normalize(
            `${entry.title} ${entry.description} ${entry.text}`,
          ).includes(word),
        ),
    );
    matches.sort(
      (a, b) =>
        Number(normalize(b.title).includes(normalize(query.value))) -
        Number(normalize(a.title).includes(normalize(query.value))),
    );
    status.textContent = `${matches.length}건`;
    if (!matches.length) {
      const message = document.createElement("p");
      message.textContent =
        "검색 결과가 없습니다. 단어를 줄이거나 다른 분류를 선택하세요.";
      results.append(message);
      return;
    }
    const list = document.createElement("ul");
    list.className = "wiki-cards wiki-results";
    for (const entry of matches) {
      const row = document.createElement("li");
      const anchor = document.createElement("a");
      anchor.href = entry.path;
      anchor.textContent = entry.title;
      const description = document.createElement("p");
      description.textContent = entry.description;
      row.append(anchor, description);
      list.append(row);
    }
    results.append(list);
  }
  function fromUrl() {
    const params = new URL(location.href).searchParams;
    query.value = (params.get("q") || "").slice(0, 160);
    category.value = params.get("category") || "";
    render();
  }
  function submit(event) {
    event?.preventDefault();
    const next = new URL(location.href);
    next.search = "";
    if (query.value.trim()) next.searchParams.set("q", query.value.trim());
    if (category.value) next.searchParams.set("category", category.value);
    if (next.href !== location.href) history.pushState(null, "", next);
    render();
  }
  form.addEventListener("submit", submit);
  category.addEventListener("change", submit);
  window.addEventListener("popstate", fromUrl);
  fromUrl();
})();
