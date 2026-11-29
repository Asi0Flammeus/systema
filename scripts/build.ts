// bun scripts/build.ts [--allow-missing] [--out <dir>]
// Validates the registry, then writes the app to dist/ (or <dir>): index.html, one self-contained page (data,
// styles, script, fonts inline), and what makes it installable: manifest.webmanifest, the icons and sw.js.
// Every address in those files is relative, so the directory works at any path of any static host.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { drawIcon, ICONS, SHELL } from "./icons";
import { isPending, loadRegistry, ROOT } from "./registry";

const allowMissing = process.argv.includes("--allow-missing");
const outFlag = process.argv.indexOf("--out");
const outDir = resolve(ROOT, outFlag > 0 ? process.argv[outFlag + 1] ?? "dist" : "dist");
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

// Shipped species: the hidden checks stay behind (they are for check-snippets.ts).
const present = new Set(registry.species.map((entry) => entry.id));
const species = registry.species.map((entry) => ({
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
  .replace("{{THEME}}", () => SHELL)
  .replace("{{CSS}}", () => css)
  .replace("{{NOSCRIPT}}", () => noscript)
  .replace("{{DATA}}", () => JSON.stringify(bundle).replace(/</g, "\\u003c"))
  .replace("{{JS}}", () => src("app.js"));

// The installed app opens where it is served ("./"), inside the colours of the shell.
const icon = (name: string, purpose: string) => ({ src: name, sizes: `${ICONS[name].size}x${ICONS[name].size}`, type: "image/png", purpose });
const manifest = JSON.stringify({
  name: config.title,
  short_name: config.title,
  description: config.description,
  start_url: "./",
  scope: "./",
  display: "standalone",
  theme_color: SHELL,
  background_color: SHELL,
  icons: [icon("icon-192.png", "any"), icon("icon-512.png", "any"), icon("icon-maskable-192.png", "maskable"), icon("icon-maskable-512.png", "maskable")],
}, null, 2);

// What the service worker keeps: the page under its own address, and everything it links to.
const files = new Map<string, string | Uint8Array>([["index.html", html], ["manifest.webmanifest", manifest]]);
for (const [name, shape] of Object.entries(ICONS)) files.set(name, drawIcon(shape.size, shape));
// Its cache is named after a hash of those files: any change in a build is a new version.
const hash = createHash("sha256");
for (const [name, content] of files) hash.update(name).update(content);
const kept = [...files.keys()].map((name) => (name === "index.html" ? "./" : name));
files.set("sw.js", src("sw.js").replace("{{VERSION}}", () => hash.digest("hex").slice(0, 12)).replace("{{FILES}}", () => JSON.stringify(kept)));

mkdirSync(outDir, { recursive: true });
for (const [name, content] of files) writeFileSync(join(outDir, name), content);
const counts = Object.entries(registry.counts).map(([kingdom, count]) => `${kingdom} ${count}`).join(", ");
console.log(`${outDir}: ${files.size} files, index.html ${(html.length / 1024).toFixed(0)} KiB, species: ${counts}`);
