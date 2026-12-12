import { performance } from "node:perf_hooks";

const baseUrl = (process.env.ATHAR_BENCH_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const runsPerQuestion = Math.max(1, Math.min(3, Number(process.env.ATHAR_BENCH_RUNS || 2)));
const questions = [
  "Tell me about Timgad.",
  "What are the main differences between Kabyle and Chaoui traditions?",
  "Explain the history of Algerian couscous.",
  "What are Algeria's five atlas regions?",
  "Which Algerian sites are UNESCO World Heritage Sites?",
  "What are the latest tourism developments in Algeria?",
];

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

async function run(question, questionIndex, runIndex) {
  const startedAt = performance.now();
  const requestId = `bench-${Date.now().toString(36)}-${questionIndex}-${runIndex}`;
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({ clientRequestId: requestId, message: question, history: [] }),
    signal: AbortSignal.timeout(150_000),
  });
  const headersAt = performance.now();
  if (!response.ok) throw new Error(`Chat request failed (${response.status}): ${(await response.text()).slice(0, 240)}`);
  if (!response.body) throw new Error("Chat response has no stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let eventName = "";
  let data = [];
  let firstTokenAt = null;
  let metadata = {};
  let statusMetrics = {};
  let providerError = null;
  let responseText = "";
  const accept = () => {
    if (!data.length) { eventName = ""; return; }
    let value;
    try { value = JSON.parse(data.join("\n")); } catch { data = []; eventName = ""; return; }
    data = [];
    if (eventName === "token" && typeof value.text === "string") {
      firstTokenAt ??= performance.now();
      responseText += value.text;
    } else if (eventName === "status") {
      statusMetrics = { ...statusMetrics, ...(value.performance || {}) };
    } else if (eventName === "done") metadata = value.performance || value;
    else if (eventName === "error") providerError = value;
    eventName = "";
  };
  const line = (value) => {
    if (!value) { accept(); return; }
    if (value.startsWith("event:")) eventName = value.slice(6).trim();
    else if (value.startsWith("data:")) data.push(value.slice(5).trimStart());
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      let newline;
      while ((newline = buffer.indexOf("\n")) >= 0) {
        line(buffer.slice(0, newline).replace(/\r$/, ""));
        buffer = buffer.slice(newline + 1);
      }
      if (done) break;
    }
    if (buffer) line(buffer.replace(/\r$/, ""));
    line("");
  } finally { reader.releaseLock(); }
  if (!responseText.trim() && !providerError) throw new Error("Chat stream contained no text.");
  const result = {
    requestId,
    questionIndex,
    runIndex,
    cold: questionIndex === 0 && runIndex === 0,
    outcome: providerError ? "provider_error" : "success",
    providerStatus: providerError?.status || null,
    selectedModel: metadata.selectedGeminiModel || metadata.modelUsed || null,
    searchGroundingUsed: metadata.googleSearchGroundingUsed ?? metadata.searchUsed ?? null,
    providerAttempts: metadata.providerAttempts ?? null,
    fallbackAttempts: metadata.fallbackAttempts ?? null,
    transientRetryAttempts: metadata.transientRetryAttempts ?? null,
    browserResponseHeadersMs: Math.round((headersAt - startedAt) * 10) / 10,
    firstReceivedTokenMs: firstTokenAt == null ? null : Math.round((firstTokenAt - startedAt) * 10) / 10,
    totalRequestMs: Math.round((performance.now() - startedAt) * 10) / 10,
    serverGeminiResponseHeadersMs: metadata.timeToFirstGeminiResponseHeadersMs ?? statusMetrics.timeToFirstGeminiResponseHeadersMs ?? metadata.timeToGeminiResponseHeadersMs ?? statusMetrics.timeToGeminiResponseHeadersMs ?? null,
    serverFirstUpstreamByteMs: metadata.timeToFirstUpstreamResponseByteMs ?? statusMetrics.timeToFirstUpstreamResponseByteMs ?? null,
    serverFirstVisibleTokenMs: metadata.timeToFirstVisibleTextTokenMs ?? null,
    serverGenerationCompletedMs: metadata.timeToGenerationCompletedMs ?? null,
    serverTotalRequestMs: metadata.totalRequestDurationMs ?? null,
    serverGenerationDurationMs: metadata.generationDurationMs ?? null,
    localDataLoadMs: metadata.localDataLoadDurationMs ?? metadata.localDataLoadMs ?? null,
    localRetrievalMs: metadata.localRetrievalDurationMs ?? metadata.localRetrievalMs ?? null,
  };
  console.log(JSON.stringify(result));
  return result;
}

const results = [];
for (let runIndex = 0; runIndex < runsPerQuestion; runIndex += 1) {
  for (let questionIndex = 0; questionIndex < questions.length; questionIndex += 1) {
    try { results.push(await run(questions[questionIndex], questionIndex, runIndex)); }
    catch (error) {
      console.log(JSON.stringify({ questionIndex, runIndex, error: String(error?.message || error) }));
    }
  }
}

for (const [label, selector] of [
  ["all", () => true],
  ["cold", (row) => row.cold],
  ["warm", (row) => !row.cold],
]) {
  const subset = results.filter(selector);
  const fields = ["browserResponseHeadersMs", "firstReceivedTokenMs", "totalRequestMs", "serverGeminiResponseHeadersMs", "serverFirstUpstreamByteMs", "serverFirstVisibleTokenMs", "serverGenerationCompletedMs", "serverGenerationDurationMs", "localDataLoadMs", "localRetrievalMs"];
  const summary = { group: label, sampleCount: subset.length };
  for (const field of fields) {
    const values = subset.map((row) => row[field]).filter((value) => Number.isFinite(value));
    if (!values.length) continue;
    summary[field] = { median: Math.round(median(values) * 10) / 10, average: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 10) / 10 };
  }
  console.log(JSON.stringify({ summary }));
}
