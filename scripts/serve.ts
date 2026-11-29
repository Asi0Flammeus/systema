// PORT=<port> bun scripts/serve.ts
// Dev server for dist/, mounted under a sub-path to prove the app does not depend on being at the root.
import { join, normalize } from "node:path";
import { ROOT } from "./registry";

const dist = join(ROOT, "dist");
const server = Bun.serve({
  port: Number(process.env.PORT ?? 0), // 0 lets the system pick a free port
  hostname: "localhost",
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/" || pathname === "/systema") return Response.redirect("/systema/", 302);
    if (!pathname.startsWith("/systema/")) return new Response("Not found", { status: 404 });
    const name = normalize(pathname.slice("/systema/".length)) || "index.html";
    const file = Bun.file(join(dist, name === "." ? "index.html" : name));
    if (name.startsWith("..") || !(await file.exists())) return new Response("Not found", { status: 404 });
    const type = name.endsWith(".webmanifest") ? "application/manifest+json" : file.type;
    return new Response(file, { headers: { "content-type": type } });
  },
});
console.log(`Serving dist/ at ${server.url}systema/`);
