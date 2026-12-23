const CRAWL_TIMEOUT_MS = 6500;
const MAX_PAGE_CHARS = 1500;

const GREETING_REGEX =
  /^(halo|hai|hi|hello|hey|p|tes|test|selamat\s+(pagi|siang|sore|malam)|assalamualaikum|terima\s*kasih|makasih|thanks|ok|oke|siap)[!.,?\s]*$/i;

export const isSimpleGreeting = (text: string): boolean => {
  const trimmed = text.trim();
  return trimmed.length < 30 && GREETING_REGEX.test(trimmed);
};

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

const decodeXmlEntities = (str: string): string =>
  str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const htmlToPlainText = (html: string): { title: string; text: string } => {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : "";

  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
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

export const crawlUrl = async (
  url: string
): Promise<{ url: string; title: string; content: string } | null> => {
  if (!isSafePublicUrl(url)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CRAWL_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,text/plain",
        "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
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

    if (!text || text.length < 40) return null;
    return {
      url: res.url || url,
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

const searchBingRss = async (query: string): Promise<SearchResultItem[]> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CRAWL_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://www.bing.com/search?format=rss&cc=id&setlang=id&q=${encodeURIComponent(query)}`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "application/rss+xml,application/xml,text/xml",
        },
      }
    );
    if (!res.ok) return [];
    const xml = await res.text();

    const items: SearchResultItem[] = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    let match: RegExpExecArray | null;

    while ((match = itemRegex.exec(xml)) !== null && items.length < 4) {
      const block = match[1];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
      const descMatch = block.match(/<description>([\s\S]*?)<\/description>/i);

      const url = linkMatch ? decodeXmlEntities(linkMatch[1]) : "";
      const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : "";
      const snippet = descMatch ? decodeXmlEntities(descMatch[1]) : "";

      if (isSafePublicUrl(url) && title) {
        items.push({ title, url, snippet });
      }
    }

    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
};

const searchDuckDuckGoLite = async (query: string): Promise<SearchResultItem[]> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CRAWL_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "text/html",
        },
      }
    );
    if (!res.ok) return [];
    const html = await res.text();

    const items: SearchResultItem[] = [];
    const linkRegex = /<a[^>]*class=['"]result-link['"][^>]*href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
    let match: RegExpExecArray | null;

    while ((match = linkRegex.exec(html)) !== null && items.length < 3) {
      let href = match[1];
      const uddgMatch = href.match(/[?&]uddg=([^&]+)/);
      if (uddgMatch?.[1]) {
        href = decodeURIComponent(uddgMatch[1]);
      }
      const title = decodeXmlEntities(match[2]);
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

const searchWikipediaId = async (query: string): Promise<SearchResultItem[]> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(
      `https://id.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=&format=json&srlimit=2`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent": "AISA-HPI-Sidoarjo-Bot/1.0 (https://www.hpisidoarjo.web.id)",
        },
      }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const results = data?.query?.search || [];
    return results.map((r: any) => ({
      title: `${r.title} - Wikipedia`,
      url: `https://id.wikipedia.org/wiki/${encodeURIComponent(String(r.title).replace(/ /g, "_"))}`,
      snippet: decodeXmlEntities(String(r.snippet || "")),
    }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
};

export const searchAndCrawlWeb = async (
  query: string
): Promise<{ contextText: string; sources: Array<{ title: string; url: string }> }> => {
  if (isSimpleGreeting(query)) {
    return { contextText: "", sources: [] };
  }

  // Run multi-source web search in parallel
  const [bingRes, ddgRes, wikiRes] = await Promise.allSettled([
    searchBingRss(query),
    searchDuckDuckGoLite(query),
    searchWikipediaId(query),
  ]);

  const combined: SearchResultItem[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (items: SearchResultItem[]) => {
    for (const item of items) {
      const normalized = item.url.replace(/\/$/, "");
      if (!seenUrls.has(normalized)) {
        seenUrls.add(normalized);
        combined.push(item);
      }
    }
  };

  if (bingRes.status === "fulfilled") pushUnique(bingRes.value);
  if (ddgRes.status === "fulfilled") pushUnique(ddgRes.value);
  if (wikiRes.status === "fulfilled") pushUnique(wikiRes.value);

  const topItems = combined.slice(0, 4);
  if (topItems.length === 0) {
    return { contextText: "", sources: [] };
  }

  // Actively crawl top 2 result pages in parallel for concise full content
  const crawledPages = await Promise.allSettled(
    topItems.slice(0, 2).map((item) => crawlUrl(item.url))
  );

  const sections: string[] = [];
  const sources: Array<{ title: string; url: string }> = [];

  for (let i = 0; i < topItems.length; i++) {
    const item = topItems[i];
    const pageResult = i < crawledPages.length ? crawledPages[i] : null;
    if (pageResult && pageResult.status === "fulfilled" && pageResult.value) {
      sources.push({ title: pageResult.value.title, url: pageResult.value.url });
      sections.push(
        `=== HASIL CRAWLING INTERNET: ${pageResult.value.title} (${pageResult.value.url}) ===\n${pageResult.value.content}`
      );
    } else if (item.snippet) {
      sources.push({ title: item.title, url: item.url });
      sections.push(
        `=== RINGKASAN PENCARIAN INTERNET: ${item.title} (${item.url}) ===\n${item.snippet}`
      );
    }
  }

  return {
    contextText: sections.join("\n\n").slice(0, 4500),
    sources: sources.slice(0, 2),
  };
};
