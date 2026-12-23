import { GoogleGenerativeAI } from "@google/generative-ai";
import { saveMessage } from "./_lib/db.js";
import { getHpiWebsiteKnowledge } from "./_lib/hpiKnowledge.js";
import { buildSystemPrompt } from "./_lib/prompt.js";
import { crawlUrlsInText, searchAndCrawlWeb } from "./_lib/webCrawler.js";

interface HistoryItem {
  role: "user" | "assistant";
  content: string;
}

const extractGroundingSources = (
  response: any
): Array<{ title: string; url: string }> => {
  const chunks =
    response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const seen = new Set<string>();
  const sources: Array<{ title: string; url: string }> = [];

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (typeof uri === "string" && uri.startsWith("http") && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title: title || uri, url: uri });
      if (sources.length >= 4) break;
    }
  }

  return sources;
};

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
  if (!apiKey) {
    return res
      .status(500)
      .json({ error: "Gemini API key is not configured on the server." });
  }

  const { sessionId = "default", message, history = [] } = req.body || {};
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Message is required" });
  }

  const safeSessionId =
    typeof sessionId === "string" && sessionId.trim()
      ? sessionId.trim().slice(0, 128)
      : "default";

  saveMessage(safeSessionId, "user", message).catch((err) =>
    console.error("Failed to save user message:", err)
  );

  try {
    const [liveHpiKnowledge, directUrlContext] = await Promise.all([
      getHpiWebsiteKnowledge(),
      crawlUrlsInText(message),
    ]);

    const genAI = new GoogleGenerativeAI(apiKey);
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

    let result: any;
    let fallbackSources: Array<{ title: string; url: string }> = [];

    // Primary: Gemini 2.5 Flash with native Google Search Grounding + direct URL crawling
    try {
      const groundedModel = genAI.getGenerativeModel({
        model: "gemini-2.5-flash",
        systemInstruction: buildSystemPrompt(liveHpiKnowledge, directUrlContext),
        tools: [{ googleSearch: {} }] as any,
      });
      const chat = groundedModel.startChat({ history: sanitizedHistory });
      result = await chat.sendMessageStream(message);
    } catch (groundingError) {
      console.warn(
        "Google Search grounding unavailable, falling back to live web crawler:",
        groundingError
      );
      const crawled = await searchAndCrawlWeb(message);
      fallbackSources = crawled.sources;
      const combinedWebContext = [directUrlContext, crawled.contextText]
        .filter(Boolean)
        .join("\n\n");

      const standardModel = genAI.getGenerativeModel({
        model: "gemini-2.5-flash",
        systemInstruction: buildSystemPrompt(liveHpiKnowledge, combinedWebContext),
      });
      const chat = standardModel.startChat({ history: sanitizedHistory });
      result = await chat.sendMessageStream(message);
    }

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

    // Append verified web sources if returned by search/crawler and not already cited
    try {
      const finalResponse = await result.response;
      const groundingSources = extractGroundingSources(finalResponse);
      const sources = groundingSources.length > 0 ? groundingSources : fallbackSources;
      const missingSources = sources.filter(
        (s) => !assistantContent.includes(s.url)
      );

      if (missingSources.length > 0) {
        const sourceBlock =
          "\n\n**Sumber:**\n" +
          missingSources.map((s) => `- [${s.title}](${s.url})`).join("\n");
        assistantContent += sourceBlock;
        res.write(sourceBlock);
      }
    } catch {
      // Ignore metadata extraction errors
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
      return res
        .status(500)
        .json({ error: error?.message || "Failed to generate response" });
    }
    res.end();
  }
}
