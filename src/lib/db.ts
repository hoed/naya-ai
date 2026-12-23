const SESSION_STORAGE_KEY = "aisa_session_id";

export const getSessionId = (): string => {
  if (typeof window === "undefined") return "default";
  let sessionId = window.localStorage.getItem(SESSION_STORAGE_KEY);
  if (!sessionId) {
    sessionId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(SESSION_STORAGE_KEY, sessionId);
  }
  return sessionId;
};

export interface DbMessage {
  id: number | string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

export const saveMessage = async (role: "user" | "assistant", content: string) => {
  try {
    const sessionId = getSessionId();
    await fetch("/api/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, role, content }),
    });
  } catch (error) {
    console.error("Failed to save message:", error);
  }
};

export const getHistory = async (): Promise<DbMessage[]> => {
  try {
    const sessionId = getSessionId();
    const res = await fetch(`/api/history?sessionId=${encodeURIComponent(sessionId)}`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.messages) ? data.messages : [];
  } catch (error) {
    console.warn("Failed to load chat history:", error);
    return [];
  }
};

export const clearHistory = async () => {
  try {
    const sessionId = getSessionId();
    await fetch(`/api/history?sessionId=${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    });
  } catch (error) {
    console.error("Failed to clear history:", error);
  }
};
