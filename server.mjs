import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { handleChatClientMetrics, handleChatRequest } from "./server/chat-api.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(root, "dist");
const port = Number(process.env.PORT || 3000);
try {
  const env = fs.readFileSync(path.join(root, ".env"), "utf8");
  for (const line of env.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[match[1]] = value;
  }
} catch { /* Production secrets should be configured by the host. */ }

const mime = { ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".ico": "image/x-icon", ".jpeg": "image/jpeg", ".jpg": "image/jpeg", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff": "font/woff", ".woff2": "font/woff2" };
http.createServer((req, res) => {
  const route = new URL(req.url || "/", "http://localhost").pathname;
  if (route === "/api/chat/metrics") {
    void handleChatClientMetrics(req, res).catch(() => {
      if (!res.headersSent && !res.destroyed) { res.statusCode = 500; res.setHeader("Cache-Control", "no-store"); res.end(); }
    });
    return;
  }
  if (route === "/api/chat") {
    void handleChatRequest(req, res).catch(() => {
      if (!res.headersSent && !res.destroyed) { res.statusCode = 500; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify({ error: "The chat service encountered an internal error." })); }
    });
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") { res.statusCode = 405; res.setHeader("Allow", "GET, HEAD"); res.end("Method not allowed"); return; }
  let decoded;
  try { decoded = decodeURIComponent(route); } catch { res.statusCode = 400; res.end("Invalid path"); return; }
  const filename = path.resolve(dist, "." + (decoded === "/" ? "/index.html" : decoded));
  if (!filename.startsWith(dist + path.sep)) { res.statusCode = 403; res.end("Forbidden"); return; }
  let file = filename;
  try { if (!fs.statSync(file).isFile()) file = path.join(dist, "index.html"); } catch { file = path.join(dist, "index.html"); }
  res.setHeader("Content-Type", mime[path.extname(file).toLowerCase()] || "application/octet-stream");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", path.basename(file) === "index.html" ? "no-cache" : "public, max-age=86400");
  if (req.method === "HEAD") { res.end(); return; }
  fs.createReadStream(file).on("error", () => { if (!res.headersSent) res.statusCode = 404; res.end("Not found"); }).pipe(res);
}).listen(port, "0.0.0.0", () => console.log("ATHAR is serving on port " + port));
