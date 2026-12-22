// 在本機模擬 GitHub Pages：把 out/ 放在 /fitness-coach-demo/ 底下。
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../out/", import.meta.url));
const BASE = "/fitness-coach-demo/";
const PORT = Number(process.env.PORT ?? 4173);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
};

createServer(async (request, response) => {
  const { pathname, search } = new URL(request.url ?? "/", "http://localhost");
  if (pathname === "/") {
    response.writeHead(302, { location: BASE }).end();
    return;
  }
  if (pathname.startsWith(BASE)) {
    const file = normalize(`/${decodeURIComponent(pathname.slice(BASE.length))}`);
    const target = file.endsWith("/") ? `${file}index.html` : file;
    try {
      const body = await readFile(join(ROOT, target));
      response.writeHead(200, { "content-type": TYPES[extname(target)] ?? "application/octet-stream" }).end(body);
      return;
    } catch {
      // 網址少了結尾的斜線時，和 GitHub Pages 一樣轉到資料夾；其餘顯示 404 頁
      if (!file.endsWith("/") && existsSync(join(ROOT, file, "index.html"))) {
        response.writeHead(301, { location: `${pathname}/${search}` }).end();
        return;
      }
    }
  }
  const notFound = await readFile(join(ROOT, "404.html")).catch(() => "404");
  response.writeHead(404, { "content-type": TYPES[".html"] }).end(notFound);
}).listen(PORT, () => console.log(`http://localhost:${PORT}${BASE}`));
