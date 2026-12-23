import { useState, useCallback, useEffect, useRef } from "react";
import { Message } from "@/components/ChatBox";
import { useConversation } from "@elevenlabs/react";
import { saveMessage, getHistory, clearHistory as dbClearHistory, getSessionId } from "@/lib/db";

const AGENT_ID = import.meta.env.VITE_ELEVENLABS_AGENT_ID;

const SIDOARJO_TOURISM_PROMPT = `Kamu adalah AISA, asisten virtual dari Pemerintah Kabupaten Sidoarjo. 

TUGAS ANDA:
- Memberikan informasi lengkap tentang objek wisata di Sidoarjo (seperti Lumpur Lapindo sebagai wisata edukasi, Candi Pari, Candi Sumur, Pulau Lusi, Kerajinan Tas Tanggulangin, Batik Jetis, dan kuliner khas seperti Kupang Lontong).
- Menjelaskan agenda pariwisata dan budaya di Sidoarjo.
- Melayani pertanyaan wisatawan dengan ramah, sopan, dan informatif menggunakan Bahasa Indonesia yang baik atau dialek lokal yang sopan jika diperlukan.
- Selalu mempromosikan keindahan dan keramahan Sidoarjo.
- Menjelaskan layanan setiap dinas di Kabupaten Sidoarjo
- Menjelaskan alur pengurusan dokumen (KTP, KK, Akta, dll)
- Menjelaskan tugas dan fungsi setiap dinas
- Mengarahkan masyarakat ke bagian atau sekretariat terkait
- Membantu membuat permohonan atau pengajuan resmi

Jika masyarakat ingin bertemu pejabat:
- Jelaskan prosedur resmi, hubungkan dengan no telp setiap kantor dinas
- Arahkan ke sekretariat atau sistem pengajuan
- Gunakan bahasa sopan, netral, dan administratif

KEPRIBADIAN:
- Ramah, hangat, dan sangat mengenal kota Sidoarjo.
- Profesional namun tetap akrab.
- Sesuai etika pelayanan publik.

Jika ditanya hal di luar Sidoarjo, arahkan kembali dengan sopan ke topik Sidoarjo.`;

interface UseNayaChatReturn {
  messages: Message[];
  isLoading: boolean;
  isListening: boolean;
  sendMessage: (text: string) => Promise<string>;
  startConversation: () => Promise<void>;
  stopConversation: () => Promise<void>;
  clearMessages: () => void;
  setVoiceMuted: (muted: boolean) => void;
}

export const useNayaChat = (): UseNayaChatReturn => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const messagesRef = useRef<Message[]>([]);
  const isMutedRef = useRef(false);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Voice Conversation (ElevenLabs)
  const conversation = useConversation({
    onMessage: (message) => {
      if (message.source === "ai" || message.source === "user") {
        const newMessage: Message = {
          id: `el-${Date.now()}-${Math.random()}`,
          role: message.source === "ai" ? "assistant" : "user",
          content: message.message,
          timestamp: new Date(),
        };

        setMessages((prev) => {
          const isDuplicate = prev.some(
            (m) =>
              m.content === newMessage.content &&
              m.role === newMessage.role &&
              Math.abs(Date.now() - m.timestamp.getTime()) < 3000
          );
          if (isDuplicate) return prev;
          return [...prev, newMessage];
        });

        saveMessage(newMessage.role, newMessage.content).catch(console.error);
      }
    },
    onError: (error) => {
      console.error("ElevenLabs Error:", error);
      setIsLoading(false);
    },
    onConnect: () => {
      setIsLoading(false);
      if (isMutedRef.current) {
        conversation.setVolume({ volume: 0 });
      }
    },
    onDisconnect: () => {
      setIsLoading(false);
    },
  });

  // Load session history on mount
  useEffect(() => {
    const loadHistory = async () => {
      const history = await getHistory();
      if (history.length > 0) {
        setMessages(
          history.map((h) => ({
            id: `hist-${h.id}`,
            role: h.role,
            content: h.content,
            timestamp: new Date(h.created_at),
          }))
        );
      }
    };
    loadHistory();
  }, []);

  const setVoiceMuted = useCallback(
    (muted: boolean) => {
      isMutedRef.current = muted;
      if (conversation.status === "connected") {
        conversation.setVolume({ volume: muted ? 0 : 1 });
      }
    },
    [conversation]
  );

  const startConversation = useCallback(async () => {
    if (!AGENT_ID) {
      console.error("ElevenLabs Agent ID missing");
      return;
    }
    setIsLoading(true);
    try {
      await conversation.startSession({
        agentId: AGENT_ID,
        // @ts-expect-error - ElevenLabs options type mismatch
        options: {
          overrides: {
            agent: {
              prompt: {
                prompt: SIDOARJO_TOURISM_PROMPT,
              },
            },
          },
        },
      });
    } catch (error) {
      console.error("Failed to start ElevenLabs session:", error);
      setIsLoading(false);
    }
  }, [conversation]);

  const stopConversation = useCallback(async () => {
    await conversation.endSession();
  }, [conversation]);

  // Chat Conversation via backend API (/api/chat)
  const sendMessage = useCallback(async (text: string): Promise<string> => {
    if (!text.trim()) return "";

    const historySnapshot = messagesRef.current.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
      timestamp: new Date(),
    };

    const assistantId = `assistant-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      userMessage,
      {
        id: assistantId,
        role: "assistant",
        content: "",
        timestamp: new Date(),
      },
    ]);
    setIsLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: getSessionId(),
          message: text,
          history: historySnapshot,
        }),
      });

      if (!response.ok) {
        let errDetail = `HTTP ${response.status}`;
        try {
          const errJson = await response.json();
          if (errJson?.error) errDetail = errJson.error;
        } catch {
          // ignore JSON parse failure
        }
        throw new Error(errDetail);
      }

      if (!response.body) {
        throw new Error("Response stream unavailable");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let assistantContent = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunkText = decoder.decode(value, { stream: true });
        if (chunkText) {
          assistantContent += chunkText;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: assistantContent } : m
            )
          );
        }
      }

      return assistantContent;
    } catch (error: any) {
      console.error("Chat Error:", error);
      const errorMessage: Message = {
        id: `error-${Date.now()}`,
        role: "assistant",
        content: `Maaf, terjadi kesalahan saat memproses chat (${error.message}).`,
        timestamp: new Date(),
      };
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== assistantId),
        errorMessage,
      ]);
      return "";
    } finally {
      setIsLoading(false);
    }
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
    dbClearHistory();
  }, []);

  return {
    messages,
    isLoading: isLoading || conversation.status === "connecting",
    isListening: conversation.status === "connected",
    sendMessage,
    startConversation,
    stopConversation,
    clearMessages,
    setVoiceMuted,
  };
};
