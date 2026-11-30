(() => {
  const form = document.querySelector(".wiki-search");
  if (!form) return;
  const query = document.getElementById("wiki-query");
  const category = document.getElementById("wiki-category");
  const results = document.getElementById("wiki-search-results");
  const status = document.getElementById("wiki-search-status");
  const browse = document.getElementById("wiki-browse");
  let index = null;
  const normalize = (value) =>
    value.normalize("NFKC").toLocaleLowerCase("ko").replace(/\s+/g, " ").trim();
  function render() {
    const words = normalize(query.value).split(" ").filter(Boolean),
      selected = category.value;
    const active = words.length > 0 || selected !== "";
    results.replaceChildren();
    browse.hidden = active && index !== null;
    if (!index) return;
    if (!active) {
      status.textContent = "";
      return;
    }
    const matches = index.entries.filter(
      (entry) =>
        (!selected || entry.category === selected) &&
        words.every((word) =>
          normalize(
            `${entry.title} ${entry.description} ${entry.text}`,
          ).includes(word),
        ),
    );
    const phrase = normalize(query.value);
    matches.sort(
      (a, b) =>
        Number(normalize(b.title).includes(phrase)) -
        Number(normalize(a.title).includes(phrase)),
    );
    status.textContent = index.labels.count.replace(
      "{{count}}",
      String(matches.length),
    );
    if (!matches.length) {
      const p = document.createElement("p");
      p.textContent = index.labels.empty;
      results.append(p);
      return;
    }
    const list = document.createElement("ul");
    list.className = "wiki-cards wiki-results";
    for (const entry of matches) {
      const row = document.createElement("li"),
        a = document.createElement("a"),
        p = document.createElement("p");
      a.href = entry.path;
      a.textContent = entry.title;
      p.textContent = entry.description;
      row.append(a, p);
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
  fetch("/official/wiki-search.json", { cache: "no-cache" })
    .then((response) => {
      if (!response.ok) throw new Error("Search index unavailable");
      return response.json();
    })
    .then((value) => {
      if (
        !Array.isArray(value?.entries) ||
        value.entries.length > 10000 ||
        typeof value.labels?.count !== "string" ||
        typeof value.labels?.empty !== "string"
      )
        throw new Error("Invalid search index");
      for (const entry of value.entries) {
        if (
          !/^\/official\/wiki\/(?:[a-z0-9-]+\/)*$/.test(entry.path) ||
          ["title", "description", "text", "category"].some(
            (key) => typeof entry[key] !== "string",
          )
        )
          throw new Error("Invalid search record");
      }
      index = value;
      render();
    })
    .catch(() => {
      status.textContent =
        form.dataset.searchError ||
        "Search is unavailable. Browse the categories below.";
      browse.hidden = false;
    });
})();
