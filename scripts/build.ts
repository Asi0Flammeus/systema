// bun scripts/build.ts [--allow-missing]
// Validates the registry, then writes dist/index.html: one self-contained file (data, styles, script, fonts inline).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isPending, loadRegistry, ROOT } from "./registry";

const allowMissing = process.argv.includes("--allow-missing");
const registry = loadRegistry();
const blocking = allowMissing ? registry.errors.filter((error) => !isPending(error)) : registry.errors;
if (blocking.length) {
  for (const error of blocking) console.error(`ERROR  ${error}`);
  console.error(`\nBuild stopped: ${blocking.length} validation error(s). Run bun scripts/validate.ts.`);
  process.exit(1);
}

const src = (name: string) => readFileSync(join(ROOT, "src", name), "utf8");
const font = (name: string) => readFileSync(join(ROOT, "src", "fonts", name)).toString("base64");
const config: { title: string; description: string; tabs: Record<string, string> } = JSON.parse(src("config.json"));
const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (char) => HTML_ESCAPES[char]);

// Shipped species: the hidden checks stay behind (they are for check-snippets.ts), and so does the draft field nature.
const present = new Set(registry.species.map((entry) => entry.id));
const species = registry.species.map(({ nature: _nature, ...entry }) => ({
  ...entry,
  implementations: entry.implementations.map(({ check: _check, ...shown }) => shown),
  // Only with --allow-missing can a link point at a species that has no file yet; the page shows what exists.
  primitives: entry.primitives.filter((link) => !link.id || present.has(link.id)),
  often_used_with: entry.often_used_with.filter((link) => link.id && present.has(link.id)),
  confused_with: entry.confused_with.filter((link) => link.id && present.has(link.id)),
}));
const bundle = { title: config.title, tabs: config.tabs, taxonomy: registry.taxonomy, levels: registry.levels, species };

// Without JavaScript the page still lists the levels and every species with its definition.
const byId = new Map(species.map((entry) => [entry.id, entry]));
let noscript = `<h1>${escapeHtml(config.title)}</h1><p>${escapeHtml(config.description)} JavaScript is off, so this is the plain list.</p>`;
noscript += `<h2>The chain of levels</h2><ol>${registry.levels.levels.map((level) => `<li><b>${escapeHtml(level.name)}.</b> ${escapeHtml(level.definition)}</li>`).join("")}</ol>`;
for (const kingdom of registry.taxonomy.kingdoms) {
  for (const cls of kingdom.children ?? []) {
    for (const family of cls.children ?? []) {
      noscript += `<h2>${escapeHtml(kingdom.name)} / ${escapeHtml(cls.name)} / ${escapeHtml(family.name)}</h2><ul>`;
      for (const id of family.species ?? []) {
        const entry = byId.get(id);
        if (entry) noscript += `<li><b>${escapeHtml(entry.name)}.</b> ${escapeHtml(entry.definition)}</li>`;
      }
      noscript += "</ul>";
    }
  }
}

// Replacement functions keep "$" sequences in the payloads literal.
const css = src("app.css").replace("{{FONT_ROMAN}}", () => font("IMFeENrm28P.woff2")).replace("{{FONT_ITALIC}}", () => font("IMFeENit28P.woff2"));
const html = src("index.html")
  .replaceAll("{{TITLE}}", () => escapeHtml(config.title))
  .replace("{{DESCRIPTION}}", () => escapeHtml(config.description))
  .replace("{{CSS}}", () => css)
  .replace("{{NOSCRIPT}}", () => noscript)
  .replace("{{DATA}}", () => JSON.stringify(bundle).replace(/</g, "\\u003c"))
  .replace("{{JS}}", () => src("app.js"));

mkdirSync(join(ROOT, "dist"), { recursive: true });
writeFileSync(join(ROOT, "dist", "index.html"), html);
const counts = Object.entries(registry.counts).map(([kingdom, count]) => `${kingdom} ${count}`).join(", ");
console.log(`dist/index.html written: ${(html.length / 1024).toFixed(0)} KiB, species: ${counts}`);
