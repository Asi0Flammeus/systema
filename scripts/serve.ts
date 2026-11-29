// PORT=<port> bun scripts/serve.ts
// Dev server for dist/, mounted under a sub-path to prove the page does not depend on being at the root.
import { join } from "node:path";
import { ROOT } from "./registry";

const page = join(ROOT, "dist", "index.html");
const server = Bun.serve({
  port: Number(process.env.PORT ?? 0), // 0 lets the system pick a free port
  hostname: "localhost",
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/systema/" || pathname === "/systema/index.html") return new Response(Bun.file(page));
    if (pathname === "/" || pathname === "/systema") return Response.redirect("/systema/", 302);
    return new Response("Not found", { status: 404 });
  },
});
console.log(`Serving dist/ at ${server.url}systema/`);
