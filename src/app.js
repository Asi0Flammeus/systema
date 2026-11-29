(() => {
  "use strict";
  const registry = JSON.parse(document.getElementById("registry").textContent);
  const { taxonomy, tabs: tabLabels } = registry;
  const levels = registry.levels.levels; // ordered: smallest part first

  // ---------- Index ----------
  const speciesById = new Map(registry.species.map((entry) => [entry.id, entry]));
  const kingdomById = new Map(taxonomy.kingdoms.map((kingdom) => [kingdom.id, kingdom]));
  const levelById = new Map(levels.map((level) => [level.id, level]));
  const placement = new Map(); // species id -> { kingdom, cls, family } taxa
  for (const kingdom of taxonomy.kingdoms) {
    for (const cls of kingdom.children) {
      for (const family of cls.children) {
        for (const id of family.species) placement.set(id, { kingdom, cls, family });
      }
    }
  }
  const speciesOf = (kingdomId) => registry.species.filter((entry) => placement.get(entry.id).kingdom.id === kingdomId);
  // The registry stores each link once, pointing down. The way up is derived here, so the two cannot disagree.
  const usedBy = new Map(); // species id -> species built from it
  const fulfils = new Map(); // concrete structure id -> contracts it fulfils
  function addReverse(index, links, entry) {
    for (const link of links ?? []) {
      if (!link.id) continue;
      if (!index.has(link.id)) index.set(link.id, []);
      index.get(link.id).push(entry);
    }
  }
  for (const entry of registry.species) {
    addReverse(usedBy, entry.primitives, entry);
    addReverse(fulfils, entry.fulfilled_by, entry);
  }

  // ---------- Reader state (never part of the registry) ----------
  const STORE_KEY = "systema.reader.v1";
  const saved = (() => {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY)) ?? {};
    } catch {
      return {};
    }
  })();
  const known = new Set((saved.known ?? []).filter((id) => speciesById.has(id)));
  let language = saved.language === "python" ? "python" : "typescript";
  function persist() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ version: 1, known: [...known], language }));
    } catch {
      /* storage refused (private mode): marks last for the visit only */
    }
  }

  // page: "chain" | kingdom id. level: filter, or the provisional level shown in the card pane.
  const view = { page: "chain", species: null, level: "all", query: "", unknownOnly: false };
  const closedTaxa = new Set();

  const treePane = document.getElementById("tree-pane");
  const cardPane = document.getElementById("card-pane");
  const tabsNav = document.getElementById("tabs");
  const searchInput = document.getElementById("search");
  const treeToggle = document.getElementById("tree-toggle");

  const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
  const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (char) => HTML_ESCAPES[char]);
  const TICK_PATH = '<path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
  const LOOP_ICON = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M15.5 10a5.5 5.5 0 1 1-2-4.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M13.2 2.6l.6 3.4-3.4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // ---------- Search and filter ----------
  function matchesQuery(entry) {
    const query = view.query.trim().toLowerCase();
    if (!query) return true;
    const haystack = [entry.name, entry.id.replace(/-/g, " "), entry.level, ...entry.aliases, ...(entry.tags ?? [])].join("\n").toLowerCase();
    return query.split(/\s+/).every((word) => haystack.includes(word));
  }
  // view.level may also name a provisional level (its page is open); that one holds no species and filters nothing.
  const filtersByLevel = () => levelById.get(view.level)?.status === "populated";
  function matches(entry) {
    if (filtersByLevel() && entry.level !== view.level) return false;
    if (view.unknownOnly && known.has(entry.id)) return false;
    return matchesQuery(entry);
  }
  const isFiltering = () => view.query.trim() !== "" || filtersByLevel() || view.unknownOnly;

  // ---------- Tabs ----------
  function renderTabs() {
    const searching = view.query.trim() !== "";
    const current = (page) => (page === view.page ? ' aria-current="page"' : "");
    let html = `<a class="tab" data-kingdom="chain" href="#/chain"${current("chain")}>${escapeHtml(tabLabels.chain)}</a>`;
    for (const kingdom of taxonomy.kingdoms) {
      const all = speciesOf(kingdom.id);
      const count = searching ? all.filter(matchesQuery).length : all.length;
      html += `<a class="tab" data-kingdom="${kingdom.id}" href="#/${kingdom.id}"${current(kingdom.id)}>${escapeHtml(tabLabels[kingdom.id])} <span class="count">${count}</span></a>`;
    }
    tabsNav.innerHTML = html;
  }

  // ---------- Tree ----------
  function renderTree() {
    const kingdom = kingdomById.get(view.page);
    if (!kingdom) {
      treePane.innerHTML = "";
      return;
    }
    const filtering = isFiltering();
    const chip = (label, pressed, attrs) => `<button type="button" class="chip" aria-pressed="${pressed}" ${attrs}>${escapeHtml(label)}</button>`;
    const kingdomLevels = levels.filter((level) => level.kingdom === kingdom.id);
    let html = '<div class="filters" role="group" aria-label="Filter species by level">';
    html += chip("All", view.level === "all", 'data-level="all"');
    for (const level of kingdomLevels) if (level.status === "populated") html += chip(level.name, view.level === level.id, `data-level="${level.id}"`);
    html += chip("Not yet known", view.unknownOnly, "data-unknown");
    html += "</div>";

    let shown = 0;
    for (const cls of kingdom.children) {
      let classHtml = "";
      let classCount = 0;
      for (const family of cls.children) {
        const rows = family.species.map((id) => speciesById.get(id)).filter((entry) => entry && matches(entry));
        if (!rows.length) continue;
        classCount += rows.length;
        const open = filtering || !closedTaxa.has(family.id) ? " open" : "";
        classHtml += `<details class="taxon family" data-taxon="${family.id}"${open}><summary>${escapeHtml(family.name)}<span class="n">${rows.length}</span></summary><ul class="species-list">`;
        for (const entry of rows) {
          const current = entry.id === view.species ? ' aria-current="page"' : "";
          classHtml += `<li><a class="species-row${known.has(entry.id) ? " is-known" : ""}" href="#/${kingdom.id}/${entry.id}"${current}><span>${escapeHtml(entry.name)}</span><span class="lv" data-level="${entry.level}">${escapeHtml(levelById.get(entry.level).name.toLowerCase())}</span><svg class="mark" viewBox="0 0 16 16" width="14" height="14" role="img" aria-label="known">${TICK_PATH}</svg></a></li>`;
        }
        classHtml += "</ul></details>";
      }
      if (!classCount) continue;
      shown += classCount;
      const open = filtering || !closedTaxa.has(cls.id) ? " open" : "";
      html += `<details class="taxon class" data-taxon="${cls.id}"${open}><summary>${escapeHtml(cls.name)}<span class="n">${classCount}</span></summary>${classHtml}</details>`;
    }
    if (!shown) {
      html += '<p class="tree-empty">No species here matches.';
      for (const other of taxonomy.kingdoms) {
        const n = other.id === kingdom.id || view.query.trim() === "" ? 0 : speciesOf(other.id).filter(matchesQuery).length;
        if (n) html += ` <a href="#/${other.id}">${n} in ${escapeHtml(tabLabels[other.id])}</a>.`;
      }
      if (filtersByLevel() || view.unknownOnly) html += ' <button type="button" class="plain-button" data-clear-filters>Clear the filters</button>';
      html += "</p>";
    }
    for (const level of kingdomLevels) {
      if (level.status !== "provisional") continue;
      const current = view.level === level.id ? ' aria-current="page"' : "";
      html += `<a class="provisional-row" href="#/${kingdom.id}/level/${level.id}"${current}><span>${escapeHtml(level.plural)}</span><span class="n">provisional</span></a>`;
    }
    const all = speciesOf(kingdom.id);
    const knownHere = all.filter((entry) => known.has(entry.id)).length;
    html += `<details class="progress"><summary>${knownHere} of ${all.length} marked as known</summary><div class="row"><button type="button" class="plain-button" data-export>Export marks</button><label class="plain-button file-button">Import marks<input type="file" accept="application/json" data-import class="visually-hidden"></label></div><p>Marks are kept in this browser only.</p></details>`;
    treePane.innerHTML = html;
  }

  // ---------- Code highlighting (comments, strings, keywords) ----------
  const KEYWORDS = {
    typescript: new Set("abstract as async await break case catch class const continue default delete do else enum export extends false finally for from function get if implements import in instanceof interface let new null of private protected public readonly return set static super switch this throw true try type typeof undefined var void while yield never unknown".split(" ")),
    python: new Set("False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda match case nonlocal not or pass raise return try while with yield self".split(" ")),
  };
  const TOKENS = {
    typescript: /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`)|([A-Za-z_$][\w$]*)/g,
    python: /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|[rfb]?"(?:\\.|[^"\\\n])*"|[rfb]?'(?:\\.|[^'\\\n])*')|([A-Za-z_]\w*)/g,
  };
  function highlight(code, lang) {
    let html = "";
    let last = 0;
    for (const match of code.matchAll(TOKENS[lang])) {
      html += escapeHtml(code.slice(last, match.index));
      const [text, comment, string, word] = match;
      if (comment) html += `<span class="c">${escapeHtml(text)}</span>`;
      else if (string) html += `<span class="s">${escapeHtml(text)}</span>`;
      else if (word && KEYWORDS[lang].has(word)) html += `<span class="k">${word}</span>`;
      else html += escapeHtml(text);
      last = match.index + text.length;
    }
    return html + escapeHtml(code.slice(last));
  }

  // ---------- Card ----------
  function refLink(id) {
    const target = speciesById.get(id);
    if (!target) return `<span class="term">${escapeHtml(id)}</span>`;
    const kingdomId = placement.get(id).kingdom.id;
    return `<a class="ref" data-kingdom="${kingdomId}" href="#/${kingdomId}/${id}">${escapeHtml(target.name)}</a>`;
  }
  function linkList(links, textKey) {
    const items = links.map((link) => `<li>${link.id ? refLink(link.id) : `<span class="term">${escapeHtml(link.term)}</span>`}${escapeHtml(link[textKey])}</li>`);
    return `<ul class="links">${items.join("")}</ul>`;
  }

  // The seven levels in a row, the card's own level marked.
  function chainStrip(entry) {
    const steps = levels.map((level) => {
      const current = level.id === entry.level ? ' aria-current="step"' : "";
      return `<li><a href="#/${level.kingdom}/level/${level.id}" data-kingdom="${level.kingdom}" data-status="${level.status}"${current}>${escapeHtml(level.name)}</a></li>`;
    });
    return `<nav aria-label="Position in the chain of levels"><ol class="chainstrip">${steps.join("")}</ol></nav>`;
  }

  function bitLayout(layout) {
    let html = '<section class="section"><h2>Bit layout</h2>';
    if (layout.width_bits === 0) {
      html += '<p class="bits-zero">0 bits. One possible value, so nothing needs to be stored.</p>';
    } else {
      const groups = layout.example.bits.split(" ").filter(Boolean);
      html += `<div class="bits" role="img" aria-label="${layout.width_bits} bits: ${escapeHtml(layout.fields.map((field) => `${field.name} ${field.bits}`).join(", "))}">`;
      layout.fields.forEach((field, index) => {
        html += `<div class="bitfield" style="flex-grow:${field.bits}"><span class="bf-name">${escapeHtml(field.name)}</span><span class="bf-bits">${escapeHtml(groups[index] ?? "")}</span><span class="bf-n">${field.bits} bit${field.bits === 1 ? "" : "s"}</span></div>`;
      });
      html += "</div>";
      html += `<p class="bits-caption">${layout.width_bits} bits, most significant first, holding the value <b>${escapeHtml(layout.example.value)}</b>.${layout.example.note ? ` ${escapeHtml(layout.example.note)}` : ""}</p>`;
      html += `<ul class="specimens">${layout.fields.map((field) => `<li><b>${escapeHtml(field.name)}.</b> ${escapeHtml(field.meaning)}</li>`).join("")}</ul>`;
    }
    if (layout.width_note) html += `<p class="code-note">${escapeHtml(layout.width_note)}</p>`;
    return html + "</section>";
  }

  function renderCard(entry) {
    const { kingdom, cls, family } = placement.get(entry.id);
    const level = levelById.get(entry.level);
    const isKnown = known.has(entry.id);
    let html = `<div class="card" data-species-card="${entry.id}">`;
    html += `<a class="back" href="#/${kingdom.id}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>${escapeHtml(tabLabels[kingdom.id])}</a>`;
    html += chainStrip(entry);
    html += `<p class="lineage"><a href="#/${kingdom.id}">${escapeHtml(kingdom.name)}</a><span class="sep">/</span><span>${escapeHtml(cls.name)}</span><span class="sep">/</span><span>${escapeHtml(family.name)}</span></p>`;
    html += `<header class="card-head"><div class="names"><h1>${escapeHtml(entry.name)}</h1>`;
    if (entry.aliases.length) html += `<p class="aliases">Also called ${entry.aliases.map(escapeHtml).join(", ")}</p>`;
    html += `</div><div class="badges"><span class="level-badge">${escapeHtml(level.name)} level</span>`;
    for (const tag of entry.tags ?? []) html += `<button type="button" class="tag" data-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>`;
    html += `<button type="button" class="known-toggle" data-known="${entry.id}" aria-pressed="${isKnown}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">${TICK_PATH}</svg><span>${isKnown ? "Known" : "Mark as known"}</span></button></div></header>`;

    html += `<p class="definition">${escapeHtml(entry.definition)}</p>`;
    if (entry.doubt) html += `<p class="doubt"><b>Unverified.</b> ${escapeHtml(entry.doubt)}</p>`;
    html += `<div class="keys"><div class="key"><h2>What makes it this species</h2><p>${escapeHtml(entry.diagnosis)}</p></div><div class="key"><h2>Choose it when</h2><p>${escapeHtml(entry.choose_when)}</p></div></div>`;

    if (entry.bit_layout) html += bitLayout(entry.bit_layout);

    if (entry.operations.length || entry.space) {
      const hasSpace = entry.operations.some((operation) => operation.space);
      html += '<section class="section"><h2>Cost</h2>';
      if (entry.operations.length) {
        html += `<table class="costs"><thead><tr><th>Operation</th><th>Time</th>${hasSpace ? "<th>Extra space</th>" : ""}</tr></thead><tbody>`;
        for (const operation of entry.operations) {
          html += `<tr><td>${escapeHtml(operation.name)}${operation.note ? `<span class="note">${escapeHtml(operation.note)}</span>` : ""}</td><td class="big-o">${escapeHtml(operation.time)}</td>${hasSpace ? `<td class="big-o">${escapeHtml(operation.space ?? "")}</td>` : ""}</tr>`;
        }
        html += "</tbody></table>";
      }
      if (entry.space) html += `<p class="costs-space">Space of the whole: <code>${escapeHtml(entry.space)}</code></p>`;
      html += "</section>";
    }

    html += '<section class="section"><h2>Real-world analogies</h2>';
    for (const analogy of entry.analogies) {
      html += `<div class="analogy"><h3>${escapeHtml(analogy.title)}</h3><p>${escapeHtml(analogy.text)}</p>${analogy.breaks ? `<p class="breaks"><b>Where it breaks:</b> ${escapeHtml(analogy.breaks)}</p>` : ""}</div>`;
    }
    html += "</section>";

    const languages = [...new Set(entry.implementations.map((implementation) => implementation.language))];
    const shownLanguage = languages.includes(language) ? language : languages[0];
    html += `<section class="section" data-figure="implementation" data-figure-label="Implementation of ${escapeHtml(entry.name)}" data-figure-state="${shownLanguage}"><h2>Implementation</h2>`;
    html += `<div class="lang-switch" role="group" aria-label="Language">${languages.map((lang) => `<button type="button" data-language="${lang}" aria-pressed="${lang === shownLanguage}">${lang === "typescript" ? "TypeScript" : "Python"}</button>`).join("")}</div>`;
    for (const implementation of entry.implementations) {
      html += `<div data-implementation="${implementation.language}"${implementation.language === shownLanguage ? "" : " hidden"}><pre class="code"><code>${highlight(implementation.code, implementation.language)}</code></pre>${implementation.note ? `<p class="code-note">${escapeHtml(implementation.note)}</p>` : ""}</div>`;
    }
    html += `<h3 class="sub">Where it lives</h3><ul class="specimens">${entry.specimens.map((specimen) => `<li><b>${escapeHtml(specimen.system)}.</b> ${escapeHtml(specimen.where)}</li>`).join("")}</ul></section>`;

    const refList = (entries) => `<p class="reflist">${entries.map((other) => refLink(other.id)).join("")}</p>`;
    const contracts = fulfils.get(entry.id) ?? [];
    const above = usedBy.get(entry.id) ?? [];
    if (contracts.length) html += `<section class="section"><h2>Fulfils <span class="dir">down the chain: the contracts this layout keeps</span></h2>${refList(contracts)}</section>`;
    if (entry.primitives.length) html += `<section class="section"><h2>Built from <span class="dir">down the chain</span></h2>${linkList(entry.primitives, "role")}</section>`;
    if (entry.fulfilled_by?.length) html += `<section class="section"><h2>Fulfilled by <span class="dir">up the chain: layouts that keep this contract</span></h2>${linkList(entry.fulfilled_by, "role")}</section>`;
    if (above.length) html += `<section class="section"><h2>Used by <span class="dir">up the chain</span></h2>${refList(above)}</section>`;

    html += `<section class="section"><h2>Advantages and disadvantages</h2><div class="tradeoffs"><div class="plus"><h3>For</h3><ul>${entry.advantages.map((point) => `<li>${escapeHtml(point)}</li>`).join("")}</ul></div><div class="minus"><h3>Against</h3><ul>${entry.disadvantages.map((point) => `<li>${escapeHtml(point)}</li>`).join("")}</ul></div></div></section>`;

    if (entry.confused_with.length) html += `<section class="section"><h2>Not to be confused with</h2>${linkList(entry.confused_with, "difference")}</section>`;
    if (entry.often_used_with.length) html += `<section class="section"><h2>Often used with</h2>${linkList(entry.often_used_with, "why")}</section>`;
    return html + "</div>";
  }

  // ---------- Kingdom overview (the key) ----------
  function renderOverview(kingdom) {
    const all = speciesOf(kingdom.id);
    const families = kingdom.children.reduce((sum, cls) => sum + cls.children.length, 0);
    let html = `<div class="overview"><h1>${escapeHtml(kingdom.name)}</h1><p class="lede">${escapeHtml(kingdom.character)}</p>`;
    html += `<p class="tally">${all.length} species in ${families} families and ${kingdom.children.length} classes. Read the key from left to right to place an unknown thing: the class says what sort of thing it is, the family says by which mechanism.</p>`;
    html += '<div class="keytable">';
    for (const cls of kingdom.children) {
      html += `<section class="keyclass"><div><h2>${escapeHtml(cls.name)}</h2><p class="character">${escapeHtml(cls.character)}</p></div><div>`;
      for (const family of cls.children) {
        const members = family.species.map((id) => {
          const entry = speciesById.get(id);
          return entry ? `<a href="#/${kingdom.id}/${id}">${escapeHtml(entry.name)}</a>` : `<span class="pending">${escapeHtml(id)} (not written yet)</span>`;
        });
        html += `<div class="keyfamily"><h3>${escapeHtml(family.name)}.</h3> <p class="character">${escapeHtml(family.character)}</p><p class="members">${members.join(", ")}</p></div>`;
      }
      html += "</div></section>";
    }
    return html + "</div></div>";
  }

  // ---------- A provisional level (node, graph): definition only ----------
  function renderProvisional(level) {
    let html = `<div class="overview"><a class="back" href="#/${level.kingdom}">${escapeHtml(tabLabels[level.kingdom])}</a><h1>${escapeHtml(level.plural)}</h1><p class="lede">${escapeHtml(level.definition)}</p>`;
    html += `<div class="open-notice"><h2>Provisional: no species yet</h2><p>${escapeHtml(level.open_question ?? "This level is defined, but its kinds have not been classified.")}</p></div>`;
    if (level.provisional_kinds) {
      html += '<div class="kinds">';
      for (const kind of level.provisional_kinds) {
        html += `<div class="kind"><h3>${escapeHtml(kind.name)}</h3><span class="provisional">provisional</span><p>${escapeHtml(kind.summary)}</p>${kind.file_suffix ? `<code>${escapeHtml(kind.file_suffix)}</code>` : ""}</div>`;
      }
      html += "</div>";
    }
    if (level.describe_by) html += `<p class="describe">Whatever the kinds turn out to be, a ${escapeHtml(level.name.toLowerCase())} is described by ${level.describe_by.length} things: ${level.describe_by.map(escapeHtml).join(", ")}.</p>`;
    if (level.recursion) html += `<p class="describe recursion">${LOOP_ICON}<span>${escapeHtml(level.recursion)}</span></p>`;
    return html + `<p class="describe"><a class="textlink" href="#/chain">See where it sits in the chain</a></p></div>`;
  }

  // ---------- The chain: seven levels, each a whole of the one below ----------
  function renderChain() {
    const countOf = (level) => registry.species.filter((entry) => entry.level === level.id).length;
    let html = `<div class="chain"><h1>The chain</h1><p class="lede">${escapeHtml(registry.levels.principle)} Data is what travels on an edge of a graph; code is what transforms it, the inside of a node.</p>`;
    html += `<div class="holon" data-figure="chain" data-figure-label="Seven nested levels, primitive innermost, graph outermost">`;
    const outerFirst = [...levels].reverse();
    for (const level of outerFirst) {
      const count = countOf(level);
      const example = level.example ? speciesById.get(level.example) : null;
      const browse = level.status === "populated"
        ? `<a class="ring-count" href="#/${level.kingdom}/level/${level.id}">${count} species</a>`
        : `<a class="ring-count" href="#/${level.kingdom}/level/${level.id}">provisional</a>`;
      html += `<section class="ring" data-level="${level.id}" data-kingdom="${level.kingdom}" data-status="${level.status}"><header><h2><span class="ring-kingdom">${escapeHtml(tabLabels[level.kingdom])}</span> ${escapeHtml(level.name)}</h2><p class="ring-made">${escapeHtml(level.made_of)}</p><p class="ring-links">${browse}${example ? `<span>e.g. <a href="#/${level.kingdom}/${example.id}">${escapeHtml(example.name)}</a></span>` : ""}</p></header>`;
    }
    html += "</section>".repeat(outerFirst.length);
    const top = levels[levels.length - 1];
    if (top.recursion) html += `<p class="recursion">${LOOP_ICON}<span>${escapeHtml(top.recursion)}</span></p>`;
    html += "</div>";
    html += '<h2 class="chain-sub">The seven levels, from part to whole</h2><ol class="levels">';
    for (const level of levels) {
      html += `<li data-kingdom="${level.kingdom}"><h3>${escapeHtml(level.name)} <span class="lv-meta">${escapeHtml(tabLabels[level.kingdom])}, ${level.status === "populated" ? `${countOf(level)} species` : "provisional"}</span></h3><p>${escapeHtml(level.definition)}</p></li>`;
    }
    html += '</ol><p class="synthesis">Reading a card: "Built from" goes down the chain to the atoms; "Used by" goes up towards the graph.</p></div>';
    return html;
  }

  // ---------- Routing ----------
  // #/chain | #/<kingdom> | #/<kingdom>/<species> | #/<kingdom>/level/<level>
  function readRoute() {
    const [, first, second, third] = location.hash.split("/");
    if (!kingdomById.has(first)) return { page: "chain", species: null, level: "all" };
    if (second === "level" && levelById.get(third)?.kingdom === first) return { page: first, species: null, level: third };
    if (second && speciesById.has(second)) return { page: placement.get(second).kingdom.id, species: second, level: null };
    return { page: first, species: null, level: "all" };
  }

  function render({ resetScroll }) {
    const kingdom = kingdomById.get(view.page);
    const provisional = levelById.get(view.level)?.status === "provisional" ? levelById.get(view.level) : null;
    const entry = view.species ? speciesById.get(view.species) : null;
    document.body.dataset.kingdom = view.page;
    document.body.dataset.view = !kingdom ? "chain" : entry || provisional ? "card" : "tree";
    renderTabs();
    renderTree();
    if (!kingdom) cardPane.innerHTML = renderChain();
    else if (entry) cardPane.innerHTML = renderCard(entry);
    else if (provisional) cardPane.innerHTML = renderProvisional(provisional);
    else cardPane.innerHTML = renderOverview(kingdom);
    document.title = `${entry ? entry.name : kingdom ? kingdom.name : "The chain"} | ${registry.title}`;
    if (resetScroll) {
      cardPane.scrollTop = 0;
      treePane.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
    }
  }

  function onRoute() {
    const route = readRoute();
    // A species route keeps the level filter of the tree it was opened from, within the same kingdom.
    if (route.level !== null) view.level = route.level;
    else if (route.page !== view.page || levelById.get(view.level)?.status === "provisional") view.level = "all";
    view.page = route.page;
    view.species = route.species;
    render({ resetScroll: true });
  }

  // ---------- Events ----------
  window.addEventListener("hashchange", onRoute);

  function applySearch() {
    view.query = searchInput.value;
    const searching = view.query.trim() !== "";
    if (searching && view.page === "chain") {
      location.hash = `#/${taxonomy.kingdoms[0].id}`; // the chain has no list: search lands in the first kingdom
      return;
    }
    if (searching && view.species && window.matchMedia("(max-width: 720px)").matches) {
      location.hash = `#/${view.page}`; // one pane: searching returns to the tree
      return;
    }
    renderTabs();
    renderTree();
  }
  searchInput.addEventListener("input", applySearch);

  treePane.addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    if (target.dataset.level) {
      const provisionalShown = levelById.get(view.level)?.status === "provisional";
      view.level = target.dataset.level;
      if (provisionalShown) {
        render({ resetScroll: true });
        return;
      }
    } else if ("unknown" in target.dataset) view.unknownOnly = !view.unknownOnly;
    else if ("clearFilters" in target.dataset) {
      view.level = "all";
      view.unknownOnly = false;
    } else if ("export" in target.dataset) {
      const blob = new Blob([JSON.stringify({ version: 1, known: [...known].sort() }, null, 2)], { type: "application/json" });
      const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "systema-known.json" });
      link.click();
      URL.revokeObjectURL(link.href);
      return;
    } else return;
    renderTree();
  });
  treePane.addEventListener("change", async (event) => {
    const file = "import" in event.target.dataset ? event.target.files[0] : null;
    if (!file) return;
    let imported;
    try {
      imported = JSON.parse(await file.text());
    } catch {
      imported = null;
    }
    if (!Array.isArray(imported?.known)) {
      treePane.querySelector(".progress p").textContent = "That file is not an export of known marks. Nothing was changed.";
      return;
    }
    for (const id of imported.known) if (speciesById.has(id)) known.add(id);
    persist();
    render({ resetScroll: false });
  });
  treePane.addEventListener("toggle", (event) => {
    const taxon = event.target.dataset?.taxon;
    if (!taxon || isFiltering()) return; // while filtering every branch is forced open; that is not the reader's choice
    if (event.target.open) closedTaxa.delete(taxon);
    else closedTaxa.add(taxon);
  }, true);

  cardPane.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.known) {
      const id = button.dataset.known;
      if (known.has(id)) known.delete(id);
      else known.add(id);
      persist();
      const isKnown = known.has(id);
      button.setAttribute("aria-pressed", String(isKnown));
      button.querySelector("span").textContent = isKnown ? "Known" : "Mark as known";
      renderTree();
    } else if (button.dataset.language) {
      language = button.dataset.language;
      persist();
      const figure = button.closest("[data-figure]");
      figure.dataset.figureState = language;
      for (const other of figure.querySelectorAll("[data-language]")) other.setAttribute("aria-pressed", String(other === button));
      for (const block of figure.querySelectorAll("[data-implementation]")) block.hidden = block.dataset.implementation !== language;
    } else if (button.dataset.tag) {
      searchInput.value = button.dataset.tag;
      view.query = button.dataset.tag;
      view.level = "all";
      if (window.matchMedia("(max-width: 720px)").matches) location.hash = `#/${view.page}`;
      else {
        renderTabs();
        renderTree();
      }
    }
  });

  treeToggle.addEventListener("click", () => {
    const collapsed = document.body.classList.toggle("tree-collapsed");
    treeToggle.setAttribute("aria-expanded", String(!collapsed));
  });

  onRoute();
})();
