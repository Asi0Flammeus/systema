// bun scripts/validate.ts [--allow-missing] [--json]
// Schema, unique ids, links, placement in the tree, levels, atoms, counts. Exit 0 only with zero errors.
import { isPending, loadRegistry } from "./registry";

const allowMissing = process.argv.includes("--allow-missing");
const registry = loadRegistry();
const errors = allowMissing ? registry.errors.filter((error) => !isPending(error)) : registry.errors;
const pending = allowMissing ? registry.errors.filter(isPending) : [];

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ counts: registry.counts, expected: registry.expected, levels: registry.levelCounts, links: registry.linkCount, brokenLinks: registry.brokenLinks, errors, pending: pending.length, doubts: registry.doubts }, null, 2));
} else {
  for (const error of errors) console.log(`ERROR  ${error}`);
  if (pending.length) console.log(`PENDING  ${pending.length} roster entries, links or unrooted structures wait for a file (--allow-missing)`);
  console.log("");
  console.log("Species per kingdom (files / roster):");
  for (const [kingdom, count] of Object.entries(registry.counts)) console.log(`  ${kingdom.padEnd(10)} ${count} / ${registry.expected[kingdom]}`);
  console.log("Species per level:");
  for (const level of registry.levels.levels) console.log(`  ${level.id.padEnd(10)} ${registry.levelCounts[level.id] ?? 0}${level.status === "provisional" ? "  (provisional)" : ""}`);
  console.log(`Links checked: ${registry.linkCount}, broken: ${registry.brokenLinks}`);
  console.log(`Species with doubt [UNVERIFIED]: ${registry.doubts.length}`);
  for (const { id, doubt } of registry.doubts) console.log(`  [UNVERIFIED] ${id}: ${doubt}`);
  console.log(errors.length ? `\n${errors.length} error(s).` : "\nRegistry is valid.");
}
process.exit(errors.length ? 1 : 0);
