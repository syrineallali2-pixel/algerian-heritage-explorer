import { handleChatClientMetrics } from "../../server/chat-api.mjs";

export default function metrics(req, res) {
  return handleChatClientMetrics(req, res);
}
