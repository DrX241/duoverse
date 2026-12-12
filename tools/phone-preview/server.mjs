// Phone-sized preview of the local app (http://localhost:3000), for VS Code's Simple Browser.
// Usage: pnpm phone   then open http://localhost:3333
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const PORT = Number(process.env.PHONE_PREVIEW_PORT ?? 3333);
const page = new URL("./index.html", import.meta.url);

createServer(async (_req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(await readFile(page));
}).listen(PORT, "127.0.0.1", () => console.log(`Aperçu mobile : http://localhost:${PORT}`));
