import { GoogleGenerativeAI } from "@google/generative-ai";
import { saveMessage } from "./_lib/db.js";
import { getHpiWebsiteKnowledge } from "./_lib/hpiKnowledge.js";
import { buildSystemPrompt } from "./_lib/prompt.js";

interface HistoryItem {
  role: "user" | "assistant";
  content: string;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Gemini API key is not configured on the server." });
  }

  const { sessionId = "default", message, history = [] } = req.body || {};
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Message is required" });
  }

  const safeSessionId =
    typeof sessionId === "string" && sessionId.trim() ? sessionId.trim().slice(0, 128) : "default";

  // Save user message in background; don't block stream start if DB is slow/unconfigured
  saveMessage(safeSessionId, "user", message).catch((err) =>
    console.error("Failed to save user message:", err)
  );

  try {
    const liveHpiKnowledge = await getHpiWebsiteKnowledge();
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      systemInstruction: buildSystemPrompt(liveHpiKnowledge),
    });

    const sanitizedHistory = Array.isArray(history)
      ? (history as HistoryItem[])
          .filter(
            (m) =>
              m &&
              (m.role === "user" || m.role === "assistant") &&
              typeof m.content === "string" &&
              m.content.trim().length > 0
          )
          .slice(-30)
          .map((m) => ({
            role: m.role === "user" ? "user" : "model",
            parts: [{ text: m.content }],
          }))
      : [];

    const chat = model.startChat({ history: sanitizedHistory });
    const result = await chat.sendMessageStream(message);

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");

    let assistantContent = "";
    for await (const chunk of result.stream) {
      const chunkText = chunk.text();
      if (chunkText) {
        assistantContent += chunkText;
        res.write(chunkText);
      }
    }

    res.end();

    if (assistantContent.trim()) {
      saveMessage(safeSessionId, "assistant", assistantContent).catch((err) =>
        console.error("Failed to save assistant message:", err)
      );
    }
  } catch (error: any) {
    console.error("Gemini Chat API error:", error);
    if (!res.headersSent) {
      return res.status(500).json({ error: error?.message || "Failed to generate response" });
    }
    res.end();
  }
}
