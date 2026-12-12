import fs from "node:fs";
import path from "node:path";
import { handleChatClientMetrics, handleChatRequest } from "./chat-api.mjs";
import type { Plugin } from "vite";

export default function atharChatApi(_mode: string): Plugin {
  const projectRoot = process.cwd();
  const readChatConfig = () => {
    const config: Record<string, string> = {
      apiKey: process.env.GEMINI_API_KEY || "",
      primaryModel: process.env.GEMINI_MODEL || "",
      fallbackModel: process.env.GEMINI_FALLBACK_MODEL || "",
    };
    try {
      const envFile = fs.readFileSync(path.join(projectRoot, ".env"), "utf8").replace(/^\uFEFF/, "");
      for (const line of envFile.split(/\r?\n/)) {
        const match = line.match(/^\s*(GEMINI_API_KEY|GEMINI_MODEL|GEMINI_FALLBACK_MODEL)\s*=\s*(.*?)\s*$/);
        if (!match) continue;
        const name = match[1] === "GEMINI_API_KEY" ? "apiKey" : match[1] === "GEMINI_MODEL" ? "primaryModel" : "fallbackModel";
        if (!config[name]) {
          let value = match[2];
          if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
          config[name] = value;
        }
      }
    } catch { /* Use the hosting or shell environment when no local .env is present. */ }
    return config;
  };

  return {
    name: "athar-gemini-chat-api",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const route = new URL(req.url || "/", "http://localhost").pathname;
        if (route === "/api/chat/metrics") {
          void handleChatClientMetrics(req, res).catch(() => {
            if (!res.headersSent && !res.destroyed) { res.statusCode = 500; res.setHeader("Cache-Control", "no-store"); res.end(); }
          });
          return;
        }
        if (route !== "/api/chat") { next(); return; }
        const config = readChatConfig();
        void handleChatRequest(req, res, config.apiKey, config).catch(() => {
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
