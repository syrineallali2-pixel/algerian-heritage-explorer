import fs from "node:fs";
import path from "node:path";
import { handleChatRequest } from "./chat-api.mjs";
import type { Plugin } from "vite";

export default function atharChatApi(_mode: string): Plugin {
  const projectRoot = process.cwd();
  const readApiKey = () => {
    try {
      const envFile = fs.readFileSync(path.join(projectRoot, ".env"), "utf8").replace(/^\uFEFF/, "");
      const line = envFile.split(/\r?\n/).find((value) => /^\s*GEMINI_API_KEY\s*=/.test(value));
      if (line) {
        let value = line.slice(line.indexOf("=") + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
        if (value) return value;
      }
    } catch { /* Use the hosting or shell environment when no local .env is present. */ }
    return process.env.GEMINI_API_KEY;
  };

  return {
    name: "athar-gemini-chat-api",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (new URL(req.url || "/", "http://localhost").pathname !== "/api/chat") { next(); return; }
        void handleChatRequest(req, res, readApiKey()).catch(() => {
          if (!res.headersSent && !res.destroyed) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify({ error: "The chat service encountered an internal error." }));
          }
        });
      });
    },
  };
}
