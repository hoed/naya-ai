import { getHpiWebsiteKnowledge } from "./_lib/hpiKnowledge.js";

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const knowledge = await getHpiWebsiteKnowledge();
    return res.status(200).json({ knowledge });
  } catch (error: any) {
    console.error("HPI Context API error:", error);
    return res.status(500).json({ error: error?.message || "Failed to fetch HPI context" });
  }
}
