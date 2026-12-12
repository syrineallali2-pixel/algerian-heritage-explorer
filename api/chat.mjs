import { handleChatRequest } from "../server/chat-api.mjs";

export default function chat(req, res) {
  return handleChatRequest(req, res);
}
