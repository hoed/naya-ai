import { clearHistory, getHistory, saveMessage } from "./_lib/db.js";

const getSessionId = (req: any): string => {
  const fromQuery = req.query?.sessionId;
  if (typeof fromQuery === "string" && fromQuery.trim()) {
    return fromQuery.trim().slice(0, 128);
  }
  const fromBody = req.body?.sessionId;
  if (typeof fromBody === "string" && fromBody.trim()) {
    return fromBody.trim().slice(0, 128);
  }
  return "default";
};

export default async function handler(req: any, res: any) {
  const sessionId = getSessionId(req);

  try {
    if (req.method === "GET") {
      const messages = await getHistory(sessionId);
      return res.status(200).json({ messages });
    }

    if (req.method === "POST") {
      const { role, content } = req.body || {};
      if (
        (role !== "user" && role !== "assistant") ||
        typeof content !== "string" ||
        !content.trim()
      ) {
        return res.status(400).json({ error: "Invalid message payload" });
      }
      await saveMessage(sessionId, role, content);
      return res.status(201).json({ ok: true });
    }

    if (req.method === "DELETE") {
      await clearHistory(sessionId);
      return res.status(200).json({ ok: true });
    }

    res.setHeader("Allow", "GET, POST, DELETE");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error: any) {
    console.error("History API error:", error);
    return res.status(500).json({ error: error?.message || "Internal server error" });
  }
}
