import type { IncomingMessage, ServerResponse } from "node:http";

export function handleChatRequest(
  request: IncomingMessage,
  response: ServerResponse,
  apiKey?: string,
  model?: string,
): Promise<void>;