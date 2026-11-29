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

  // page: "chain" | kingdom id | "index". level: filter, or the provisional level shown in the card pane.
  // fromIndex: the full card was opened from the index, so it stays in the index and its way back leads to the page.
  const view = { page: "chain", species: null, level: "all", query: "", unknownOnly: false, fromIndex: false };
  const closedTaxa = new Set();

  const treePane = document.getElementById("tree-pane");
  const cardPane = document.getElementById("card-pane");
  const tabsNav = document.getElementById("tabs");
  const searchInput = document.getElementById("search");
  const leadPane = document.getElementById("lead-pane");
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const dexList = document.getElementById("dex-list");
  const dexPage = document.getElementById("dex-page");
  const dexControls = document.getElementById("dex-controls");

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
    const shownPage = view.fromIndex ? "index" : view.page;
    const current = (page) => (page === shownPage ? ' aria-current="page"' : "");
    let html = `<a class="tab" data-kingdom="chain" href="#/chain"${current("chain")}>${escapeHtml(tabLabels.chain)}</a>`;
    for (const kingdom of taxonomy.kingdoms) {
      const all = speciesOf(kingdom.id);
      const count = searching ? all.filter(matchesQuery).length : all.length;
      html += `<a class="tab" data-kingdom="${kingdom.id}" href="#/${kingdom.id}"${current(kingdom.id)}>${escapeHtml(tabLabels[kingdom.id])} <span class="count">${count}</span></a>`;
    }
    const indexed = searching ? order.filter(matchesQuery).length : order.length;
    html += `<a class="tab" href="#/index"${current("index")}>${escapeHtml(tabLabels.index)} <span class="count">${indexed}</span></a>`;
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
    // A card opened from the index keeps its links in the index, so following one does not leave it.
    const href = view.fromIndex ? `#/index/${id}/full` : `#/${kingdomId}/${id}`;
    return `<a class="ref" data-kingdom="${kingdomId}" href="${href}">${escapeHtml(target.name)}</a>`;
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

  // The full card in two halves: the lead says what the species is and what it costs, the rest shows it at work and
  // among its neighbours. Two screens show one half each; a single screen shows one after the other.
  function renderCard(entry, direction = 0) {
    const { kingdom, cls, family } = placement.get(entry.id);
    const level = levelById.get(entry.level);
    const isKnown = known.has(entry.id);
    const from = direction > 0 ? " from-next" : direction < 0 ? " from-previous" : "";
    let html = `<div class="card card-lead${from}" data-species-card="${entry.id}">`;
    html += `<header class="dex-head"><div><p class="dex-no">No. ${entryNumber(entry)}<span class="dex-lineage">${escapeHtml(kingdom.name)} / ${escapeHtml(cls.name)}</span></p><h1>${escapeHtml(entry.name)}</h1>`;
    if (entry.aliases.length) html += `<p class="aliases">Also called ${entry.aliases.map(escapeHtml).join(", ")}</p>`;
    html += `</div><button type="button" class="dex-known" data-known="${entry.id}" aria-pressed="${isKnown}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">${TICK_PATH}</svg><span>${isKnown ? "Known" : "Mark as known"}</span></button></header>`;
    html += `<p class="dex-type"><span class="dex-family">${escapeHtml(family.name)}</span><span class="dex-level">${levelGlyph(entry.level)}${escapeHtml(level.name)}</span>`;
    for (const tag of entry.tags ?? []) html += `<button type="button" class="tag" data-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>`;
    html += "</p>";
    html += chainStrip(entry);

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
    const lead = html + "</div>";

    html = `<div class="card card-rest${from}">`;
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
    return { lead, rest: html + "</div>" };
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
    let html = `<div class="overview"><h1>${escapeHtml(level.plural)}</h1><p class="lede">${escapeHtml(level.definition)}</p>`;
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
  // In three parts, so that two screens can show the nested figure beside the list of levels.
  function renderChain() {
    const countOf = (level) => registry.species.filter((entry) => entry.level === level.id).length;
    const intro = `<h1>The chain</h1><p class="lede">${escapeHtml(registry.levels.principle)} Data is what travels on an edge of a graph; code is what transforms it, the inside of a node.</p>`;
    let html = `<div class="holon" data-figure="chain" data-figure-label="Seven nested levels, primitive innermost, graph outermost">`;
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
    const holon = html + "</div>";
    html = '<h2 class="chain-sub">The seven levels, from part to whole</h2><ol class="levels">';
    for (const level of levels) {
      html += `<li data-kingdom="${level.kingdom}"><h3>${escapeHtml(level.name)} <span class="lv-meta">${escapeHtml(tabLabels[level.kingdom])}, ${level.status === "populated" ? `${countOf(level)} species` : "provisional"}</span></h3><p>${escapeHtml(level.definition)}</p></li>`;
    }
    html += '</ol><p class="synthesis">Reading a card: "Built from" goes down the chain to the atoms; "Used by" goes up towards the graph.</p>';
    return { intro, holon, levels: html };
  }

  // ---------- Index: a numbered list of entries and one data page per entry ----------
  // The number is the position in tree order. It is derived for display only: never stored, never part of a link.
  const order = [];
  for (const kingdom of taxonomy.kingdoms) {
    for (const cls of kingdom.children) {
      for (const family of cls.children) {
        for (const id of family.species) if (speciesById.has(id)) order.push(speciesById.get(id));
      }
    }
  }
  const numberOf = new Map(order.map((entry, index) => [entry.id, index + 1]));
  const entryNumber = (entry) => String(numberOf.get(entry.id)).padStart(3, "0");
  // kingdom and level narrow the index only; "not yet known" and the search are shared with the tree.
  const dex = { kingdom: "all", level: "all", last: null };
  const isNarrow = () => window.matchMedia("(max-width: 720px)").matches;

  function dexDeck() {
    return order.filter((entry) => {
      if (dex.kingdom !== "all" && placement.get(entry.id).kingdom.id !== dex.kingdom) return false;
      if (dex.level !== "all" && entry.level !== dex.level) return false;
      if (view.unknownOnly && known.has(entry.id)) return false;
      return matchesQuery(entry);
    });
  }
  // The entry on the page: the one in the address, else the last one read, else the head of the list.
  const dexShown = (deck) => speciesById.get(view.species ?? dex.last) ?? deck[0] ?? null;
  function dexNeighbour(entry, deck, step) {
    const number = numberOf.get(entry.id);
    if (step > 0) return deck.find((other) => numberOf.get(other.id) > number) ?? null;
    return deck.findLast((other) => numberOf.get(other.id) < number) ?? null;
  }

  // One mark per level, drawn the same wherever a species is named.
  const LEVEL_GLYPHS = {
    primitive: '<rect x="4.5" y="4.5" width="7" height="7" fill="currentColor"/>',
    abstract: '<circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2.3 2"/>',
    concrete: '<path d="M2.5 5h11v6h-11zM6.2 5v6M9.8 5v6" fill="none" stroke="currentColor" stroke-width="1.5"/>',
    pattern: '<path d="M2.8 2.8h6.6v6.6H2.8zM6.6 6.6h6.6v6.6H6.6z" fill="none" stroke="currentColor" stroke-width="1.5"/>',
    algorithm: '<path d="M2.5 12.8h3.7V9h3.7V5.2h3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M11 3l2.4 2.2L11 7.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  };
  const levelGlyph = (levelId) => `<svg class="glyph" viewBox="0 0 16 16" width="16" height="16" role="img" aria-label="${escapeHtml(levelById.get(levelId).name)} level">${LEVEL_GLYPHS[levelId]}</svg>`;

  // Rung of a stated bound on a six-step ladder (constant, logarithmic, linear, linear times a logarithm,
  // polynomial, exponential). A reading aid only: the bound itself is always printed beside it.
  function costRung(time) {
    let rung = 0;
    for (const [, inner] of time.matchAll(/O\(((?:[^()]|\([^()]*\))*)\)/g)) {
      if (/[\w)]\^[a-z]/i.test(inner)) rung = Math.max(rung, 6);
      else if (/\^\d/.test(inner)) rung = Math.max(rung, 5);
      else {
        for (const term of inner.split("+")) {
          const withoutLog = term.replace(/log\d*\s+\w+|alpha\([^)]*\)/gi, "");
          const names = (withoutLog.match(/[A-Za-z]+/g) ?? []).filter((name) => name !== "min" && name !== "max");
          const product = names.filter((name) => name.length === 1).length > 1 && !term.includes("/");
          if (withoutLog !== term) rung = Math.max(rung, names.length ? 4 : 2);
          else rung = Math.max(rung, !names.length ? 1 : product ? 5 : 3);
        }
      }
    }
    return rung;
  }

  // The specimen is drawn from the entry's own links: the whole, the parts inside it, and what it is a part of.
  function specimenPart(link) {
    const target = link.id ? speciesById.get(link.id) : null;
    if (!target) return `<span class="dex-part is-term">${escapeHtml(link.term ?? link.id)}</span>`;
    return `<a class="dex-part" data-kingdom="${placement.get(target.id).kingdom.id}" href="#/index/${target.id}">${levelGlyph(target.level)}<span>${escapeHtml(target.name)}</span></a>`;
  }
  function specimenRow(label, links, limit = links.length) {
    const more = links.length - limit;
    return `<p class="dex-links"><span class="dex-dir">${label}</span>${links.slice(0, limit).map(specimenPart).join("")}${more > 0 ? `<span class="dex-more">and ${more} more</span>` : ""}</p>`;
  }
  function specimenBits(layout) {
    if (layout.width_bits === 0) return '<p class="dex-dir">0 bits: one possible value, so nothing is stored.</p>';
    const groups = layout.example.bits.split(" ").filter(Boolean);
    const cells = (group) => [...group].map((bit) => `<i${bit === "1" ? ' class="on"' : ""}></i>`).join("");
    let html = `<div class="dex-bits" role="img" aria-label="${layout.width_bits} bits: ${escapeHtml(layout.example.bits)}">${groups.map((group) => `<span style="flex-basis:${group.length * 19}px">${cells(group)}</span>`).join("")}</div>`;
    html += `<p class="dex-bitkey">${layout.fields.map((field) => `<span>${escapeHtml(field.name)} ${field.bits}</span>`).join("")}<b>holds ${escapeHtml(layout.example.value)}</b></p>`;
    return html;
  }
  function renderSpecimen(entry) {
    const above = (usedBy.get(entry.id) ?? []).map((other) => ({ id: other.id }));
    const contracts = (fulfils.get(entry.id) ?? []).map((other) => ({ id: other.id }));
    const layouts = entry.fulfilled_by ?? [];
    let html = `<figure class="dex-specimen"><figcaption class="visually-hidden">Specimen of ${escapeHtml(entry.name)}: what it is used by, what it is built from.</figcaption>`;
    if (above.length) html += specimenRow("Used by", above, 3);
    html += `<div class="dex-whole" data-level="${entry.level}">`;
    if (entry.bit_layout) html += specimenBits(entry.bit_layout);
    if (entry.primitives.length) html += specimenRow("Built from", entry.primitives);
    if (layouts.length) html += specimenRow("Fulfilled by", layouts);
    if (!entry.bit_layout && !entry.primitives.length && !layouts.length) html += '<p class="dex-dir">No parts on record: it stands on its own.</p>';
    html += "</div>";
    if (contracts.length) html += specimenRow("Fulfils", contracts, 3);
    return html + "</figure>";
  }

  // Each stat is a count read off the entry: [label, count, unit].
  function dexStats(entry) {
    const stats = [];
    const push = (label, count, one, many = `${one}s`) => stats.push([label, count, count === 1 ? one : many]);
    if (entry.bit_layout) {
      push("Width", entry.bit_layout.width_bits, "bit");
      push("Bit fields", entry.bit_layout.fields.length, "field");
    }
    if (entry.fulfilled_by?.length) push("Fulfilled by", entry.fulfilled_by.length, "layout");
    push("Built from", entry.primitives.length, "part");
    push("Used by", (usedBy.get(entry.id) ?? []).length, "species", "species");
    if (fulfils.get(entry.id)?.length) push("Fulfils", fulfils.get(entry.id).length, "contract");
    if (entry.operations.length) push("Operations", entry.operations.length, "costed", "costed");
    return stats.slice(0, 4);
  }

  function renderDexPage(entry, deck, direction) {
    if (!entry) {
      return '<div class="dex-entry dex-empty"><h1>No entry matches</h1><p>Loosen the search or the filters to bring entries back.</p><button type="button" class="chip" data-dex-clear>Clear the filters</button></div>';
    }
    const { kingdom, cls, family } = placement.get(entry.id);
    const isKnown = known.has(entry.id);
    const from = direction > 0 ? " from-next" : direction < 0 ? " from-previous" : "";
    let html = `<div class="dex-entry${from}">`;
    html += `<header class="dex-head"><div><p class="dex-no">No. ${entryNumber(entry)}<span class="dex-lineage">${escapeHtml(kingdom.name)} / ${escapeHtml(cls.name)}</span></p><h1>${escapeHtml(entry.name)}</h1></div>`;
    html += `<button type="button" class="dex-known" data-dex-known="${entry.id}" aria-pressed="${isKnown}"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">${TICK_PATH}</svg><span>${isKnown ? "Known" : "Mark as known"}</span></button></header>`;
    html += `<p class="dex-type"><span class="dex-family">${escapeHtml(family.name)}</span><span class="dex-level">${levelGlyph(entry.level)}${escapeHtml(levelById.get(entry.level).name)}</span></p>`;
    html += renderSpecimen(entry);
    html += `<dl class="dex-stats">${dexStats(entry).map(([label, count, word]) => `<div><dt>${label}</dt><dd>${count ? `<b>${count}</b>${word}` : "<b>none</b>"}</dd></div>`).join("")}</dl>`;
    const firstSentence = entry.definition.match(/^.*?[.!?](?=\s+[A-Z("]|$)/s)?.[0] ?? entry.definition;
    html += `<p class="dex-definition">${escapeHtml(firstSentence)}</p>`;
    if (entry.operations.length) {
      const shownOperations = entry.operations.slice(0, 3);
      html += '<ul class="dex-costs">';
      for (const operation of shownOperations) {
        const rung = costRung(operation.time);
        const ladder = rung ? `<span class="dex-ladder" aria-hidden="true">${"<i class=\"on\"></i>".repeat(rung)}${"<i></i>".repeat(6 - rung)}</span>` : "";
        html += `<li><span class="dex-op">${escapeHtml(operation.name)}</span>${ladder}<code>${escapeHtml(operation.time)}</code></li>`;
      }
      html += "</ul>";
    }
    if (deck.length !== order.length) {
      const position = deck.indexOf(entry);
      html += `<p class="dex-position">${position < 0 ? "Outside the current selection" : `${position + 1} of ${deck.length} in this selection`}</p>`;
    }
    return html + "</div>";
  }

  function renderDexList(deck, shown) {
    const chip = (label, pressed, attrs) => `<button type="button" class="chip" aria-pressed="${pressed}" ${attrs}>${escapeHtml(label)}</button>`;
    let html = '<div class="dex-filters" role="group" aria-label="Narrow the index">';
    html += chip("All", dex.kingdom === "all", 'data-dex-kingdom="all"');
    for (const kingdom of taxonomy.kingdoms) html += chip(tabLabels[kingdom.id], dex.kingdom === kingdom.id, `data-dex-kingdom="${kingdom.id}"`);
    html += chip("Not yet known", view.unknownOnly, "data-dex-unknown");
    html += `<span class="dex-count">${deck.length === order.length ? `${order.length} entries` : `${deck.length} of ${order.length}`}</span>`;
    if (dex.kingdom !== "all") {
      html += '<span class="dex-levels">';
      html += chip("Every level", dex.level === "all", 'data-dex-level="all"');
      for (const level of levels) if (level.kingdom === dex.kingdom && level.status === "populated") html += chip(level.name, dex.level === level.id, `data-dex-level="${level.id}"`);
      html += "</span>";
    }
    html += "</div>";
    if (!deck.length) {
      html += '<p class="dex-none">No entry matches. <button type="button" class="plain-button" data-dex-clear>Clear the filters</button></p>';
    } else {
      html += '<ol class="dex-rows">';
      for (const entry of deck) {
        const current = entry === shown ? ' aria-current="true"' : "";
        html += `<li><a class="dex-row${known.has(entry.id) ? " is-known" : ""}" data-kingdom="${placement.get(entry.id).kingdom.id}" data-entry="${entry.id}" href="#/index/${entry.id}"${current}><span class="no">${entryNumber(entry)}</span>${levelGlyph(entry.level)}<span class="nm">${escapeHtml(entry.name)}</span><span class="lv">${escapeHtml(levelById.get(entry.level).name.toLowerCase())}</span><svg class="mark" viewBox="0 0 16 16" width="14" height="14" role="img" aria-label="known">${TICK_PATH}</svg></a></li>`;
      }
      html += "</ol>";
    }
    dexList.innerHTML = html;
  }

  // ---------- Keys: the same row under every view ----------
  const SECTIONS = ["chain", ...taxonomy.kingdoms.map((kingdom) => kingdom.id), "index"];
  const inIndex = () => view.page === "index" || view.fromIndex;
  // The species of the open kingdom that the tree lists, in tree order.
  const treeDeck = () => order.filter((entry) => placement.get(entry.id).kingdom.id === view.page && matches(entry));
  // What an arrow key, a sideways swipe or a keyboard arrow leads to: the neighbouring entry when an entry is on
  // the screen, else the neighbouring view.
  function stepTarget(direction) {
    const listAlone = document.body.dataset.view === "dex-list" && isNarrow();
    if (inIndex() && !listAlone) {
      const deck = dexDeck();
      const shown = dexShown(deck);
      const entry = shown ? dexNeighbour(shown, deck, direction) : null;
      return entry ? { entry } : null;
    }
    if (!inIndex() && view.species) {
      const entry = dexNeighbour(speciesById.get(view.species), treeDeck(), direction);
      return entry ? { entry } : null;
    }
    const section = SECTIONS[SECTIONS.indexOf(inIndex() ? "index" : view.page) + direction];
    return section ? { section } : null;
  }
  function step(direction) {
    const target = stepTarget(direction);
    if (!target) return;
    if (target.section) location.hash = `#/${target.section}`;
    else if (view.page === "index") dexOpen(target.entry.id, direction);
    else {
      // A full card gives way to its neighbour in place: back still leads to where the card was opened from.
      const id = target.entry.id;
      history.replaceState(history.state, "", view.fromIndex ? `#/index/${id}/full` : `#/${view.page}/${id}`);
      view.species = id;
      if (view.fromIndex) {
        view.page = placement.get(id).kingdom.id;
        dex.last = id;
      }
      render({ resetScroll: true, direction });
    }
  }

  function renderKeys() {
    const name = document.body.dataset.view;
    const arrow = (path) => `<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const targets = { "-1": stepTarget(-1), 1: stepTarget(1) };
    const betweenViews = Boolean((targets[-1] ?? targets[1])?.section);
    const stepKey = (direction, path) => {
      const target = targets[direction];
      const word = direction < 0 ? "Previous" : "Next";
      const label = !betweenViews ? `${word} entry` : target ? `${word} view: ${tabLabels[target.section]}` : `${word} view`;
      return `<button type="button" class="dex-key" data-dex-step="${direction}" aria-label="${escapeHtml(label)}"${target ? "" : " disabled"}>${arrow(path)}</button>`;
    };
    const main = (href, label, cls = "", attrs = "") => `<a class="dex-key dex-main${cls}" href="${href}"${attrs}>${escapeHtml(label)}</a>`;
    let middle;
    if (name === "full") middle = main(`#/index/${view.species}`, "Back to page", " dex-to-page");
    else if (name === "card") middle = main(`#/${view.page}`, `Back to ${tabLabels[view.page]}`, " dex-to-kingdom");
    else if (name === "tree") middle = main("#/index", `${tabLabels[view.page]} in the index`, "", ` data-dex-kingdom="${view.page}"`);
    else if (name === "chain") middle = main("#/index", "Open the index");
    else {
      const shown = dexShown(dexDeck());
      if (!shown) middle = '<span class="dex-key dex-main dex-details" aria-disabled="true">Full details</span>';
      else if (name === "dex-list" && isNarrow()) middle = main(`#/index/${shown.id}`, `Open No. ${entryNumber(shown)}`, " dex-open");
      else middle = '<a class="dex-key dex-to-list" href="#/index">List</a>' + main(`#/index/${shown.id}/full`, "Full details", " dex-details");
    }
    dexControls.innerHTML = stepKey(-1, "M10 3L5 8l5 5") + middle + stepKey(1, "M6 3l5 5-5 5");
  }
  // The browser's own bar takes the colour of the shell.
  function paintShell() {
    themeMeta.content = getComputedStyle(document.body).backgroundColor;
  }

  // list: false keeps the list and its scroll position, and only moves the current row.
  function renderDex({ list, direction = 0 }) {
    const deck = dexDeck();
    const shown = dexShown(deck);
    document.body.dataset.kingdom = shown ? placement.get(shown.id).kingdom.id : "chain";
    document.body.classList.toggle("dex-lit", Boolean(shown && known.has(shown.id)));
    if (list) renderDexList(deck, shown);
    else {
      dexList.querySelector('[aria-current="true"]')?.removeAttribute("aria-current");
      if (shown) dexList.querySelector(`[data-entry="${shown.id}"]`)?.setAttribute("aria-current", "true");
    }
    dexPage.innerHTML = renderDexPage(shown, deck, direction);
    dexPage.scrollTop = 0;
    renderKeys();
    paintShell();
    dexList.querySelector('[aria-current="true"]')?.scrollIntoView({ block: list ? "center" : "nearest" });
    document.title = `${view.species && shown ? `${shown.name} | ` : ""}${tabLabels.index} | ${registry.title}`;
  }

  // Moving between entries replaces the address instead of stacking it: back leaves the page for the list.
  function dexOpen(id, direction) {
    history.replaceState(history.state, "", `#/index/${id}`);
    view.species = id;
    dex.last = id;
    document.body.dataset.view = "dex-page";
    renderDex({ list: false, direction });
  }
  // After the selection changed: an entry it no longer holds gives way to the head of the list.
  function dexRefilter() {
    const deck = dexDeck();
    const shown = dexShown(deck);
    if (shown && !deck.includes(shown)) {
      dex.last = null;
      if (view.species) {
        view.species = null;
        history.replaceState(null, "", "#/index");
      }
    }
    render({ resetScroll: false });
  }

  // ---------- Routing ----------
  // #/chain | #/<kingdom> | #/<kingdom>/<species> | #/<kingdom>/level/<level>
  // #/index | #/index/<species> | #/index/<species>/full (the full card, with its way back to the index)
  function readRoute() {
    const [, first, second, third] = location.hash.split("/");
    if (first === "index") {
      const species = speciesById.has(second) ? second : null;
      if (species && third === "full") return { page: placement.get(species).kingdom.id, species, level: null, fromIndex: true };
      return { page: "index", species, level: null, fromIndex: false };
    }
    if (!kingdomById.has(first)) return { page: "chain", species: null, level: "all", fromIndex: false };
    if (second === "level" && levelById.get(third)?.kingdom === first) return { page: first, species: null, level: third, fromIndex: false };
    if (second && speciesById.has(second)) return { page: placement.get(second).kingdom.id, species: second, level: null, fromIndex: false };
    return { page: first, species: null, level: "all", fromIndex: false };
  }

  function render({ resetScroll, direction = 0 }) {
    if (view.page === "index") {
      document.body.dataset.view = view.species ? "dex-page" : "dex-list";
      renderTabs();
      treePane.innerHTML = "";
      cardPane.innerHTML = "";
      leadPane.innerHTML = "";
      renderDex({ list: true });
      return;
    }
    const kingdom = kingdomById.get(view.page);
    const provisional = levelById.get(view.level)?.status === "provisional" ? levelById.get(view.level) : null;
    const entry = view.species ? speciesById.get(view.species) : null;
    document.body.dataset.kingdom = view.page;
    document.body.dataset.view = !kingdom ? "chain" : view.fromIndex ? "full" : entry || provisional ? "card" : "tree";
    document.body.classList.toggle("dex-lit", Boolean(entry && known.has(entry.id)));
    dexList.innerHTML = "";
    dexPage.innerHTML = "";
    renderTabs();
    if (view.fromIndex) treePane.innerHTML = "";
    else renderTree();
    // Two screens: the opening half on the left, the rest on the right. One screen: one after the other.
    const twoScreens = !isNarrow();
    let lead = "";
    let main;
    if (!kingdom) {
      const chain = renderChain();
      if (twoScreens) {
        lead = `<div class="chain">${chain.intro}${chain.levels}</div>`;
        main = `<div class="chain">${chain.holon}</div>`;
      } else main = `<div class="chain">${chain.intro}${chain.holon}${chain.levels}</div>`;
    } else if (entry) {
      const card = renderCard(entry, direction);
      if (view.fromIndex && twoScreens) {
        lead = card.lead;
        main = card.rest;
      } else main = card.lead + card.rest;
    } else if (provisional) main = renderProvisional(provisional);
    else main = renderOverview(kingdom);
    leadPane.innerHTML = lead;
    cardPane.innerHTML = main;
    renderKeys();
    paintShell();
    document.title = `${entry ? entry.name : kingdom ? kingdom.name : "The chain"} | ${registry.title}`;
    if (resetScroll) {
      cardPane.scrollTop = 0;
      leadPane.scrollTop = 0;
      treePane.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "center" });
    }
  }

  function onRoute() {
    const route = readRoute();
    // Back from a full card that moved on to other entries lands on the page of the entry last read, not the one
    // left. Only the page the card was opened from carries the mark, so an address typed or followed is left alone.
    if (view.fromIndex && history.state?.fullAhead && route.page === "index" && route.species && dex.last && route.species !== dex.last) {
      route.species = dex.last;
      history.replaceState(history.state, "", `#/index/${dex.last}`);
    }
    // A species route keeps the level filter of the tree it was opened from, within the same kingdom.
    if (route.level !== null) view.level = route.level;
    else if (route.page !== view.page || levelById.get(view.level)?.status === "provisional") view.level = "all";
    view.page = route.page;
    view.species = route.species;
    view.fromIndex = route.fromIndex;
    if (route.species && (route.page === "index" || route.fromIndex)) dex.last = route.species;
    render({ resetScroll: true });
  }

  // ---------- Events ----------
  window.addEventListener("hashchange", onRoute);

  function applySearch() {
    view.query = searchInput.value;
    const searching = view.query.trim() !== "";
    if (view.page === "index") {
      if (searching && view.species && isNarrow()) location.hash = "#/index"; // one pane: searching returns to the list
      else dexRefilter();
      return;
    }
    if (searching && view.fromIndex) {
      location.hash = "#/index"; // a card opened from the index: searching returns to its list
      return;
    }
    if (searching && view.page === "chain") {
      location.hash = `#/${taxonomy.kingdoms[0].id}`; // the chain has no list: search lands in the first kingdom
      return;
    }
    if (searching && view.species && isNarrow()) {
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

  // A full card may sit on one screen or on both: either screen answers its buttons.
  function onCardClick(event) {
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
      document.body.classList.toggle("dex-lit", isKnown);
      if (!view.fromIndex) renderTree();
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
      if (view.fromIndex) location.hash = "#/index";
      else if (isNarrow()) location.hash = `#/${view.page}`;
      else {
        renderTabs();
        renderTree();
      }
    }
  }
  cardPane.addEventListener("click", onCardClick);
  leadPane.addEventListener("click", onCardClick);

  // ---------- Index events ----------
  function dexClearFilters() {
    dex.kingdom = "all";
    dex.level = "all";
    view.unknownOnly = false;
    view.query = "";
    searchInput.value = "";
  }
  dexList.addEventListener("click", (event) => {
    const row = event.target.closest(".dex-row");
    if (row) {
      event.preventDefault();
      if (isNarrow()) {
        // One pane: the page is a step forward. The step remembers that the list is right behind it.
        history.pushState({ listBehind: true }, "", `#/index/${row.dataset.entry}`);
        onRoute();
      } else dexOpen(row.dataset.entry, 0); // two panes: the page follows the list without stacking history
      return;
    }
    const button = event.target.closest("button");
    if (!button) return;
    let refocus = null;
    if (button.dataset.dexKingdom) {
      dex.kingdom = button.dataset.dexKingdom;
      dex.level = "all";
      refocus = `[data-dex-kingdom="${dex.kingdom}"]`;
    } else if (button.dataset.dexLevel) {
      dex.level = button.dataset.dexLevel;
      refocus = `[data-dex-level="${dex.level}"]`;
    } else if ("dexUnknown" in button.dataset) {
      view.unknownOnly = !view.unknownOnly;
      refocus = "[data-dex-unknown]";
    } else if ("dexClear" in button.dataset) {
      dexClearFilters();
      refocus = '[data-dex-kingdom="all"]';
    } else return;
    dexRefilter();
    dexList.querySelector(refocus)?.focus({ preventScroll: true });
  });
  dexPage.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if ("dexClear" in button.dataset) {
      dexClearFilters();
      dexRefilter();
    } else if (button.dataset.dexKnown) {
      const id = button.dataset.dexKnown;
      if (known.has(id)) known.delete(id);
      else known.add(id);
      persist();
      const isKnown = known.has(id);
      dex.last = id; // the entry stays on the page even when "not yet known" drops it from the list
      if (view.unknownOnly) renderDex({ list: true });
      else {
        button.setAttribute("aria-pressed", String(isKnown));
        button.querySelector("span").textContent = isKnown ? "Known" : "Mark as known";
        dexList.querySelector(`[data-entry="${id}"]`)?.classList.toggle("is-known", isKnown);
        document.body.classList.toggle("dex-lit", isKnown);
      }
      dexPage.querySelector("[data-dex-known]")?.focus({ preventScroll: true });
    }
  });
  dexControls.addEventListener("click", (event) => {
    const key = event.target.closest(".dex-key");
    if (!key) return;
    if (key.dataset.dexStep) {
      const direction = Number(key.dataset.dexStep);
      step(direction);
      dexControls.querySelector(`[data-dex-step="${direction}"]`)?.focus({ preventScroll: true });
    } else if (key.classList.contains("dex-to-list")) {
      event.preventDefault();
      if (history.state?.listBehind) history.back();
      else {
        view.species = null;
        history.replaceState(null, "", "#/index");
        render({ resetScroll: false });
      }
    } else if (key.classList.contains("dex-open")) {
      event.preventDefault();
      history.pushState({ listBehind: true }, "", key.getAttribute("href"));
      onRoute();
    } else if (key.classList.contains("dex-details")) {
      if (!key.hasAttribute("href")) return;
      // The full card is a step forward from the page. Each side remembers the other.
      event.preventDefault();
      history.replaceState({ ...history.state, fullAhead: true }, "");
      history.pushState({ pageBehind: true }, "", key.getAttribute("href"));
      onRoute();
    } else if (key.classList.contains("dex-to-page")) {
      if (!history.state?.pageBehind) return; // opened by its address: the link itself leads to the page
      event.preventDefault();
      history.back();
    } else if (key.dataset.dexKingdom) {
      dex.kingdom = key.dataset.dexKingdom;
      dex.level = "all";
    }
  });
  // A sideways swipe on an entry, page or full card, turns to its neighbour; a vertical one still scrolls.
  let swipeStart = null;
  for (const screen of [dexPage, cardPane, leadPane]) {
    screen.addEventListener("touchstart", (event) => {
      // A snippet wider than the screen scrolls sideways under the finger instead.
      const snippet = event.target.closest(".code");
      const scrollsSideways = snippet && snippet.scrollWidth > snippet.clientWidth;
      swipeStart = event.touches.length === 1 && !scrollsSideways ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
    }, { passive: true });
    screen.addEventListener("touchend", (event) => {
      if (!swipeStart) return;
      const dx = event.changedTouches[0].clientX - swipeStart.x;
      const dy = event.changedTouches[0].clientY - swipeStart.y;
      swipeStart = null;
      const direction = dx < 0 ? 1 : -1;
      if (Math.abs(dx) > 48 && Math.abs(dx) > 1.5 * Math.abs(dy) && stepTarget(direction)?.entry) step(direction);
    }, { passive: true });
  }
  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest("input, textarea, select")) return;
    // Up and down turn the page only where an entry fits its screen: a full card scrolls with them.
    const arrows = view.page === "index" ? { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } : { ArrowRight: 1, ArrowLeft: -1 };
    const direction = arrows[event.key];
    if (direction) {
      if (!stepTarget(direction)?.entry) return; // no entry on the screen: the arrows scroll
      event.preventDefault();
      step(direction);
    } else if (event.key === "Escape" && view.species) dexControls.querySelector(".dex-to-page, .dex-to-list, .dex-to-kingdom")?.click();
  });

  // Folding or unfolding changes how many screens a view has.
  window.matchMedia("(max-width: 720px)").addEventListener("change", () => render({ resetScroll: false }));

  onRoute();

  // Installed or not, the service worker keeps the whole app for offline reading. When a new build takes over
  // from an older one, the page reloads once to show it; the address and the marks survive that.
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    const replacesOlder = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (replacesOlder) location.reload();
    });
    navigator.serviceWorker.register("sw.js").catch(() => {
      /* refused (private mode, insecure origin): the app still works online */
    });
  }
})();
