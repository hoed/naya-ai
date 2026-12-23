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
    // Always fetch live HPI site, any direct URLs in the message, AND actively crawl internet search results
    const [liveHpiKnowledge, directUrlContext, crawledWeb] = await Promise.all([
      getHpiWebsiteKnowledge(),
      crawlUrlsInText(message),
      searchAndCrawlWeb(message),
    ]);

    const combinedWebContext = [directUrlContext, crawledWeb.contextText]
      .filter(Boolean)
      .join("\n\n");

    const systemInstruction = buildSystemPrompt(
      liveHpiKnowledge,
      combinedWebContext
    );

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
          .slice(-10)
          .map((m) => ({
            role: m.role === "user" ? "user" : "model",
            parts: [{ text: m.content }],
          }))
      : [];

    const generationConfig = {
      maxOutputTokens: 450,
      temperature: 0.7,
    };

    let result: any;

    // Combine our actively crawled pages with Gemini's native Google Search Grounding
    try {
      const groundedModel = genAI.getGenerativeModel({
        model: "gemini-2.5-flash",
        systemInstruction,
        generationConfig,
        tools: [{ googleSearch: {} }] as any,
      });
      const chat = groundedModel.startChat({ history: sanitizedHistory });
      result = await chat.sendMessageStream(message);
    } catch (groundingError) {
      console.warn(
        "Google Search grounding unavailable, using crawled web context:",
        groundingError
      );
      const standardModel = genAI.getGenerativeModel({
        model: "gemini-2.5-flash",
        systemInstruction,
        generationConfig,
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

    // Merge verified sources from Gemini Grounding + our live web crawler
    try {
      const finalResponse = await result.response;
      const groundingSources = extractGroundingSources(finalResponse);
      const mergedMap = new Map<string, { title: string; url: string }>();

      for (const s of [...groundingSources, ...crawledWeb.sources]) {
        const key = s.url.replace(/\/$/, "");
        if (!mergedMap.has(key)) {
          mergedMap.set(key, s);
        }
      }

      const missingSources = Array.from(mergedMap.values())
        .filter((s) => !assistantContent.includes(s.url))
        .slice(0, 2);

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
