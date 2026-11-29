// bun scripts/check-snippets.ts [family-or-species-id ...]
// Runs every implementation: code + check, TypeScript under Bun, Python under python3.
// A snippet passes when the process exits 0 within the time limit.
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRegistry } from "./registry";

const only = new Set(process.argv.slice(2));
const registry = loadRegistry();
const work = mkdtempSync(join(tmpdir(), "snippets-"));
const TIMEOUT_MS = 10_000;
const MAX_LINE = 78;

type Job = { label: string; file: string; command: string[] };
const jobs: Job[] = [];
const style: string[] = [];
for (const species of registry.species) {
  if (only.size && !only.has(species.id) && !only.has(species.family)) continue;
  species.implementations.forEach((implementation, index) => {
    const extension = implementation.language === "typescript" ? "ts" : "py";
    const file = join(work, `${species.id}.${index}.${extension}`);
    writeFileSync(file, `${implementation.code}\n\n${implementation.check}\n`);
    jobs.push({ label: `${species.id} (${implementation.language})`, file, command: extension === "ts" ? ["bun", "run", file] : ["python3", file] });
    const lines = implementation.code.split("\n");
    const widest = Math.max(...lines.map((line) => line.length));
    if (widest > MAX_LINE) style.push(`${species.id} (${implementation.language}): a line is ${widest} characters wide (max ${MAX_LINE})`);
    if (/\t/.test(implementation.code)) style.push(`${species.id} (${implementation.language}): contains a tab`);
  });
}

const failures: string[] = [];
const run = async (job: Job) => {
  const child = Bun.spawn(job.command, { stdout: "pipe", stderr: "pipe", cwd: work });
  const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
  const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  clearTimeout(timer);
  if (code !== 0) failures.push(`FAIL  ${job.label}: exit ${code}\n${stderr.trim().split("\n").slice(-6).join("\n")}`);
};
const queue = [...jobs];
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) await run(job);
}));
rmSync(work, { recursive: true, force: true });

for (const failure of failures.sort()) console.log(failure + "\n");
for (const warning of style) console.log(`STYLE  ${warning}`);
console.log(`Snippets run: ${jobs.length}, failed: ${failures.length}, style warnings: ${style.length}`);
process.exit(failures.length ? 1 : 0);
