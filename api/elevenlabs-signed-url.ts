export default async function handler(req: any, res: any) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.ELEVENLABS_API_KEY || process.env.VITE_ELEVENLABS_API_KEY;
  const agentId = process.env.ELEVENLABS_AGENT_ID || process.env.VITE_ELEVENLABS_AGENT_ID;

  if (!apiKey || !agentId) {
    return res.status(200).json({ signedUrl: null });
  }

  try {
    const response = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(agentId)}`,
      {
        headers: {
          "xi-api-key": apiKey,
        },
      }
    );

    if (!response.ok) {
      return res.status(200).json({ signedUrl: null });
    }

    const data = await response.json();
    return res.status(200).json({ signedUrl: data?.signed_url || null });
  } catch (error) {
    console.error("ElevenLabs signed URL error:", error);
    return res.status(200).json({ signedUrl: null });
  }
}
