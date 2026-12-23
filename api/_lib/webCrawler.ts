const CRAWL_TIMEOUT_MS = 4500;
const MAX_PAGE_CHARS = 3500;

const isSafePublicUrl = (rawUrl: string): boolean => {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
};

const htmlToPlainText = (html: string): { title: string; text: string } => {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? titleMatch[1].replace(/\s+/g, " ").trim()
    : "";

  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<\/(p|div|li|h1|h2|h3|h4|h5|h6|tr|section|article|br)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();

  return { title, text };
};

export const crawlUrl = async (url: string): Promise<{ url: string; title: string; content: string } | null> => {
  if (!isSafePublicUrl(url)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CRAWL_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; AISA-Tourism-Crawler/1.0)",
        Accept: "text/html,application/xhtml+xml,text/plain",
      },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/html") && !contentType.includes("text/plain")) {
      return null;
    }

    const raw = await res.text();
    const { title, text } = contentType.includes("text/html")
      ? htmlToPlainText(raw)
      : { title: "", text: raw.trim() };

    if (!text) return null;
    return {
      url,
      title: title || url,
      content: text.slice(0, MAX_PAGE_CHARS),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

export const extractUrlsFromText = (text: string): string[] => {
  const matches = text.match(/https?:\/\/[^\s<>"')]+/gi) || [];
  const cleaned = matches
    .map((u) => u.replace(/[.,;:!?]+$/, ""))
    .filter((u) => isSafePublicUrl(u));
  return Array.from(new Set(cleaned)).slice(0, 3);
};

export const crawlUrlsInText = async (text: string): Promise<string> => {
  const urls = extractUrlsFromText(text);
  if (urls.length === 0) return "";

  const results = await Promise.allSettled(urls.map((url) => crawlUrl(url)));
  const sections: string[] = [];

  for (const res of results) {
    if (res.status === "fulfilled" && res.value) {
      sections.push(
        `=== HASIL CRAWLING URL: ${res.value.title} (${res.value.url}) ===\n${res.value.content}`
      );
    }
  }

  return sections.join("\n\n");
};

interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

const searchDuckDuckGo = async (query: string): Promise<SearchResultItem[]> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CRAWL_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; AISA-Tourism-Crawler/1.0)",
          Accept: "text/html",
        },
      }
    );
    if (!res.ok) return [];
    const html = await res.text();

    const items: SearchResultItem[] = [];
    const linkRegex = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let match: RegExpExecArray | null;

    while ((match = linkRegex.exec(html)) !== null && items.length < 3) {
      let href = match[1];
      const uddgMatch = href.match(/[?&]uddg=([^&]+)/);
      if (uddgMatch?.[1]) {
        href = decodeURIComponent(uddgMatch[1]);
      }
      const title = match[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      if (isSafePublicUrl(href) && title) {
        items.push({ title, url: href, snippet: "" });
      }
    }

    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
};

export const searchAndCrawlWeb = async (
  query: string
): Promise<{ contextText: string; sources: Array<{ title: string; url: string }> }> => {
  const searchResults = await searchDuckDuckGo(query);
  if (searchResults.length === 0) {
    return { contextText: "", sources: [] };
  }

  const crawled = await Promise.allSettled(
    searchResults.slice(0, 2).map((item) => crawlUrl(item.url))
  );

  const sections: string[] = [];
  const sources: Array<{ title: string; url: string }> = [];

  for (let i = 0; i < searchResults.length; i++) {
    const item = searchResults[i];
    const pageResult = i < crawled.length ? crawled[i] : null;
    if (pageResult && pageResult.status === "fulfilled" && pageResult.value) {
      sources.push({ title: pageResult.value.title, url: pageResult.value.url });
      sections.push(
        `=== HASIL CRAWLING INTERNET: ${pageResult.value.title} (${pageResult.value.url}) ===\n${pageResult.value.content}`
      );
    } else {
      sources.push({ title: item.title, url: item.url });
      sections.push(`=== REFERENSI INTERNET: ${item.title} (${item.url}) ===`);
    }
  }

  return {
    contextText: sections.join("\n\n").slice(0, 8000),
    sources,
  };
};
