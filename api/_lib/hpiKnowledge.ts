const HPI_BASE_URL = "https://www.hpisidoarjo.web.id";
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes so website updates appear quickly
const FETCH_TIMEOUT_MS = 6000;
const MAX_TOTAL_CHARS = 24000;

interface CachedKnowledge {
  content: string;
  fetchedAt: number;
}

let cached: CachedKnowledge | null = null;

const fetchWithTimeout = async (url: string): Promise<string | null> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "AISA-HPI-Sidoarjo-Bot/1.0 (+https://www.hpisidoarjo.web.id)",
        Accept: "text/html,application/xhtml+xml,application/json",
      },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/html") && !contentType.includes("application/json")) {
      return null;
    }
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const extractNextData = (html: string): string => {
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!match?.[1]) return "";
  try {
    const parsed = JSON.parse(match[1]);
    const pageProps = parsed?.props?.pageProps;
    if (pageProps && typeof pageProps === "object") {
      return JSON.stringify(pageProps);
    }
  } catch {
    // ignore invalid JSON
  }
  return "";
};

const htmlToReadableText = (html: string): string => {
  const nextData = extractNextData(html);
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<\/(p|div|li|h1|h2|h3|h4|h5|h6|tr|section|article|header|footer|br)>/gi, "\n")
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

  if (nextData && cleaned.length < 300) {
    return `${cleaned}\n[Structured Data]: ${nextData}`.trim();
  }
  return cleaned;
};

const extractInternalLinks = (html: string): string[] => {
  const links = new Set<string>();
  const hrefRegex = /href=["']([^"'#]+)["']/gi;
  let match: RegExpExecArray | null;

  while ((match = hrefRegex.exec(html)) !== null) {
    const raw = match[1].trim();
    if (
      !raw ||
      raw.startsWith("mailto:") ||
      raw.startsWith("tel:") ||
      raw.startsWith("javascript:")
    ) {
      continue;
    }

    let resolved: URL;
    try {
      resolved = new URL(raw, HPI_BASE_URL);
    } catch {
      continue;
    }

    const host = resolved.hostname.replace(/^www\./, "");
    if (host !== "hpisidoarjo.web.id") continue;

    // Skip static asset files
    if (/\.(png|jpe?g|gif|webp|svg|ico|css|js|woff2?|ttf|pdf|mp3|mp4|zip)$/i.test(resolved.pathname)) {
      continue;
    }

    const normalized = `${resolved.origin}${resolved.pathname}`.replace(/\/$/, "");
    if (normalized !== HPI_BASE_URL) {
      links.add(normalized);
    }
  }

  return Array.from(links).slice(0, 10);
};

export const getHpiWebsiteKnowledge = async (): Promise<string> => {
  const now = Date.now();
  if (cached && now - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.content;
  }

  try {
    const homeHtml = await fetchWithTimeout(HPI_BASE_URL);
    if (!homeHtml) {
      return (
        cached?.content ||
        `Sumber resmi DPC HPI Sidoarjo: ${HPI_BASE_URL} (saat ini halaman tidak dapat dijangkau secara langsung).`
      );
    }

    const sections: string[] = [];
    const homeText = htmlToReadableText(homeHtml);
    if (homeText) {
      sections.push(`=== HALAMAN UTAMA (${HPI_BASE_URL}) ===\n${homeText}`);
    }

    const subLinks = extractInternalLinks(homeHtml);
    if (subLinks.length > 0) {
      const subResults = await Promise.allSettled(
        subLinks.map(async (url) => {
          const html = await fetchWithTimeout(url);
          if (!html) return null;
          const text = htmlToReadableText(html);
          if (!text) return null;
          return `=== HALAMAN (${url}) ===\n${text}`;
        })
      );

      for (const result of subResults) {
        if (result.status === "fulfilled" && result.value) {
          sections.push(result.value);
        }
      }
    }

    const combined = sections.join("\n\n").slice(0, MAX_TOTAL_CHARS);
    const formatted = `DATA LIVE WEBSITE DPC HPI SIDOARJO (${HPI_BASE_URL}) — Diambil pada ${new Date().toISOString()}:\n\n${combined}`;

    cached = {
      content: formatted,
      fetchedAt: now,
    };

    return formatted;
  } catch (error) {
    console.error("Failed to fetch HPI Sidoarjo website:", error);
    return (
      cached?.content ||
      `Sumber resmi DPC HPI Sidoarjo: ${HPI_BASE_URL} (gagal mengambil pembaruan terbaru).`
    );
  }
};
