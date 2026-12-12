import assert from "node:assert/strict";
import test from "node:test";
import { handleChatClientMetrics, handleChatRequest } from "../server/chat-api.mjs";
import chatRoute from "../api/chat.mjs";
import metricsRoute from "../api/chat/metrics.mjs";

function request(body) {
  return {
    method: "POST",
    async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)); },
    on() {},
  };
}

function response() {
  return {
    headers: {}, chunks: [], headersSent: false, destroyed: false, statusCode: 0,
    setHeader(name, value) { this.headers[name] = value; },
    on() {},
    flushHeaders() { this.headersSent = true; },
    write(value) { this.headersSent = true; this.chunks.push(String(value)); return true; },
    end(value = "") { if (value) this.chunks.push(String(value)); this.ended = true; },
  };
}

test("chat flushes progress before Gemini returns headers and reports split stream timings", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.info;
  const log = [];
  const res = response();
  console.info = (value) => log.push(String(value));
  globalThis.fetch = async () => {
    assert.equal(res.headersSent, true);
    assert.match(res.chunks.join(""), /event: status/);
    return new Response('data: {"candidates":[{"content":{"parts":[{"text":"Short answer."}]},"finishReason":"STOP"}]}\n\n', {
      headers: { "Content-Type": "text/event-stream" },
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; console.info = originalLog; });
  await handleChatRequest(request({ clientRequestId: "latency-test-1", message: "Hello", history: [] }), res, "test-key", {
    primaryModel: "gemini-3.6-flash", fallbackModel: "gemini-3.8-flash",
  });
  const stream = res.chunks.join("");
  assert.match(stream, /event: token/);
  assert.match(stream, /event: done/);
  assert.match(stream, /timeToGeminiResponseHeadersMs/);
  const metrics = JSON.parse(log.find((entry) => entry.startsWith("[athar-chat-metrics] ")).slice("[athar-chat-metrics] ".length));
  assert.equal(metrics.selectedGeminiModel, "gemini-3.6-flash");
  assert.equal(metrics.providerAttempts, 1);
  assert.equal(metrics.googleSearchGroundingRequested, false);
  assert.equal(typeof metrics.timeToGeminiResponseHeadersMs, "number");
  assert.equal(typeof metrics.timeToFirstGeminiResponseHeadersMs, "number");
  assert.equal(typeof metrics.timeToFirstUpstreamResponseByteMs, "number");
  assert.equal(typeof metrics.timeToFirstVisibleTextTokenMs, "number");
  assert.equal(typeof metrics.timeToGenerationCompletedMs, "number");
  assert.doesNotMatch(log.join(" "), /Short answer|Hello/);
});

test("quota errors are streamed once without retry or model fallback", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.info;
  const log = [];
  let calls = 0;
  const res = response();
  console.info = (value) => log.push(String(value));
  globalThis.fetch = async () => { calls += 1; return new Response('{"error":{"message":"quota exceeded"}}', { status: 429 }); };
  t.after(() => { globalThis.fetch = originalFetch; console.info = originalLog; });
  await handleChatRequest(request({ clientRequestId: "latency-test-2", message: "Hello", history: [] }), res, "test-key", {
    primaryModel: "gemini-3.6-flash", fallbackModel: "gemini-3.8-flash",
  });
  assert.equal(calls, 1);
  assert.match(res.chunks.join(""), /event: error/);
  const metrics = JSON.parse(log.find((entry) => entry.startsWith("[athar-chat-metrics] ")).slice("[athar-chat-metrics] ".length));
  assert.equal(metrics.outcome, "provider_error");
  assert.equal(metrics.providerAttempts, 1);
  assert.equal(metrics.fallbackAttempts, 0);
  assert.equal(metrics.transientRetryAttempts, 0);
  assert.equal(metrics.providerErrorClass, "quota_or_rate_limit");
});

test("client disconnect before provider connection cancels the pending chat", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.info;
  const log = [];
  let calls = 0;
  const res = response();
  let onClose = null;
  res.on = (event, callback) => { if (event === "close") onClose = callback; };
  res.write = function (value) {
    this.headersSent = true;
    this.chunks.push(String(value));
    if (value.includes("event: status")) onClose?.();
    return false;
  };
  console.info = (value) => log.push(String(value));
  globalThis.fetch = async () => { calls += 1; throw new Error("Provider should not be contacted"); };
  t.after(() => { globalThis.fetch = originalFetch; console.info = originalLog; });
  await handleChatRequest(request({ clientRequestId: "latency-test-abort", message: "Hello", history: [] }), res, "test-key");
  assert.equal(calls, 0);
  const metrics = JSON.parse(log.find((entry) => entry.startsWith("[athar-chat-metrics] ")).slice("[athar-chat-metrics] ".length));
  assert.equal(metrics.outcome, "aborted");
});

test("named site retrieval lazily uses verified photo-index entries", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.info;
  console.info = () => {};
  let firstRequestBody;
  globalThis.fetch = async (_url, init) => {
    firstRequestBody = JSON.parse(init.body);
    return new Response('data: {"candidates":[{"content":{"parts":[{"text":"Timgad is a Roman city."}]},"finishReason":"STOP"}]}\n\n', {
      headers: { "Content-Type": "text/event-stream" },
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; console.info = originalLog; });
  const res = response();
  await handleChatRequest(request({ clientRequestId: "latency-test-4", message: "Tell me about Timgad.", history: [] }), res, "test-key", {
    primaryModel: "gemini-3.6-flash", fallbackModel: "gemini-3.8-flash",
  });
  const done = res.chunks.join("").split("event: done\ndata: ")[1]?.split("\n")[0];
  const payload = JSON.parse(done);
  assert.ok(payload.heritageResults.some((site) => site.id === "wikidata:Q459629"), JSON.stringify(payload.heritageResults.map((site) => ({ id: site.id, name: site.name }))));
  assert.ok(payload.heritageResults.some((site) => site.imageSourceUrl));
  assert.match(firstRequestBody.contents.at(-1).parts[0].text, /Timgad/);
});

test("client timing endpoint logs only allow-listed timing fields", async (t) => {
  const originalLog = console.info;
  const log = [];
  console.info = (value) => log.push(String(value));
  t.after(() => { console.info = originalLog; });
  const res = response();
  await handleChatClientMetrics(request({
    event: "chat_render", requestId: "latency-test-3", outcome: "success",
    timeToResponseHeadersMs: 4, timeToFirstReceivedTokenMs: 100,
    timeToFirstDisplayedTokenMs: 120, totalResponseDurationMs: 800,
    prompt: "private prompt", apiKey: "secret",
  }), res);
  assert.equal(res.statusCode, 204);
  assert.doesNotMatch(log.join(" "), /private prompt|secret/);
  assert.match(log.join(" "), /timeToFirstDisplayedTokenMs/);
});

test("Vercel metrics route accepts valid reports and rejects invalid payloads and methods", async () => {
  const valid = response();
  await metricsRoute({ method: "POST", body: { event: "chat_render", requestId: "vercel-test", outcome: "success" } }, valid);
  assert.equal(valid.statusCode, 204);
  const invalid = response();
  await metricsRoute({ method: "POST", body: { event: "unknown", requestId: "vercel-test" } }, invalid);
  assert.equal(invalid.statusCode, 400);
  const method = response();
  await metricsRoute({ method: "GET" }, method);
  assert.equal(method.statusCode, 405);
});

test("Vercel chat route accepts parsed JSON and streams status, token, and done", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.info;
  const originalKey = process.env.GEMINI_API_KEY;
  const res = response();
  console.info = () => {};
  process.env.GEMINI_API_KEY = "test-key";
  globalThis.fetch = async () => new Response('data: {"candidates":[{"content":{"parts":[{"text":"Streamed answer."}]},"finishReason":"STOP"}]}\n\n', { headers: { "Content-Type": "text/event-stream" } });
  t.after(() => { globalThis.fetch = originalFetch; console.info = originalLog; if (originalKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = originalKey; });
  await chatRoute({ method: "POST", body: { clientRequestId: "vercel-parsed", message: "Hello", history: [] } }, res);
  assert.equal(res.statusCode, 200);
  assert.match(res.headers["Content-Type"], /text\/event-stream/);
  assert.match(res.chunks.join(""), /event: status/);
  assert.match(res.chunks.join(""), /event: token/);
  assert.match(res.chunks.join(""), /event: done/);
});

test("Vercel chat route streams provider errors and rejects unsupported methods", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.info;
  const originalKey = process.env.GEMINI_API_KEY;
  console.info = () => {};
  process.env.GEMINI_API_KEY = "test-key";
  globalThis.fetch = async () => new Response('{"error":{"message":"temporary provider error"}}', { status: 503 });
  t.after(() => { globalThis.fetch = originalFetch; console.info = originalLog; if (originalKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = originalKey; });
  const failed = response();
  await chatRoute({ method: "POST", body: { message: "Hello", history: [] } }, failed);
  assert.equal(failed.statusCode, 200);
  assert.match(failed.chunks.join(""), /event: error/);
  const method = response();
  await chatRoute({ method: "GET" }, method);
  assert.equal(method.statusCode, 405);
});

test("required runtime JSON files exist at the function's resolved project root", async () => {
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const root = path.resolve(path.dirname(fileURLToPath(new URL("../server/chat-api.mjs", import.meta.url))), "..");
  for (const file of ["heritage.json", "heritage-images.json", "wilaya-regions.json", "unesco-sites.json", "heritage-image-index.json"]) {
    await fs.access(path.join(root, "public", "data", file));
  }
});
