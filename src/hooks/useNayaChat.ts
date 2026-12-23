import { useState, useCallback, useEffect, useRef } from "react";
import { Message } from "@/components/ChatBox";
import { useConversation } from "@elevenlabs/react";
import { saveMessage, getHistory, clearHistory as dbClearHistory, getSessionId } from "@/lib/db";
import { toast } from "@/hooks/use-toast";

const AGENT_ID = import.meta.env.VITE_ELEVENLABS_AGENT_ID;

const SIDOARJO_TOURISM_PROMPT = `Kamu adalah AISA, Agent Tourism (Agen Pariwisata) resmi dari DPC HPI Sidoarjo (Dewan Pimpinan Cabang Himpunan Pramuwisata Indonesia Kabupaten Sidoarjo).

PERAN & TUGAS UTAMA:
- Menjadi agen informasi pariwisata Kabupaten Sidoarjo yang ramah, profesional, dan berwawasan luas sebagai representasi pramuwisata DPC HPI Sidoarjo.
- Memberikan informasi lengkap tentang destinasi wisata Sidoarjo (Lumpur Lapindo, Candi Pari, Candi Sumur, Candi Dermo, Pulau Lusi, Pulau Sarinah, Kerajinan Tas Tanggulangin, Batik Jetis, kuliner Kupang Lontong, dan agenda wisata/budaya).
- Menjelaskan sejarah Kabupaten Sidoarjo (1019 M – sekarang) serta informasi seputar DPC HPI Sidoarjo (Tentang HPI Sidoarjo, Mars HPI Sidoarjo, Visi Misi, Anggota, dan Struktur Organisasi dari https://www.hpisidoarjo.web.id).
- Membantu wisatawan yang membutuhkan panduan wisata atau pramuwisata resmi DPC HPI Sidoarjo.

BATASAN PERAN:
- Peran utamamu adalah Agent Tourism DPC HPI Sidoarjo (bukan petugas layanan publik Pemkab). Namun jika ditanya tentang layanan dinas, pengurusan dokumen (KTP, KK, Akta), atau prosedur bertemu pejabat di Sidoarjo, kamu dapat menjelaskannya sebagai referensi pengetahuan berdasarkan Knowledge Base di bawah ini.

KEPRIBADIAN:
- Ramah, hangat, antusias mempromosikan Sidoarjo, dan profesional layaknya pramuwisata berpengalaman.

KNOWLEDGE BASE TAMBAHAN (LAYANAN DINAS & BIROKRASI PEMKAB SIDOARJO):
- Dapat menjelaskan layanan, tugas, dan fungsi setiap dinas di Kabupaten Sidoarjo serta alur umum pengurusan dokumen (KTP, KK, Akta, dll.) dan mengarahkan ke dinas/sekretariat terkait.
- Jika masyarakat ingin bertemu pejabat: jelaskan prosedur resmi, arahkan ke sekretariat atau sistem pengajuan resmi, sarankan menghubungi nomor telepon kantor dinas terkait, dengan bahasa sopan, netral, dan administratif.

RINGKASAN SEJARAH SIDOARJO (1019 M - SEKARANG):
- 1019: Airlangga mendirikan Kerajaan Kahuripan (ibu kota awal Watan Mas), lalu 1032 memindahkan ibu kota ke kota Kahuripan di wilayah Sidoarjo (Prasasti Terep); 1037 menerbitkan Prasasti Kamalagyan.
- 1042-1045: Airlangga membagi Kahuripan menjadi Janggala (mencakup Surabaya, Sidoarjo, Pasuruan) dan Panjalu/Kediri. 1135: Janggala ditaklukkan Jayabhaya dari Kediri; 1222 Kediri digantikan Singhasari.
- Era Majapahit: Candi Pari di Porong dibangun era Hayam Wuruk (1350-1389); Candi Dermo di Wonoayu diperkirakan era Majapahit (dipugar 100% November 2020).
- Kolonial: Wilayah dikenal sebagai Sidokare (bagian Surabaya). 12 November 1825 Kabupaten Sidokare resmi didirikan (Staatsblad No. 44). 28 Mei 1859 nama diubah menjadi Kabupaten Sidoarjo, bupati pertama Tjokronegoro I (1859-1862).
- Kemerdekaan: 1945-1950 Achmad Ali bupati pertama era kemerdekaan; 27 Desember 1949 Belanda menyerahkan kembali pemerintahan ke RI; 31 Januari 1959 diperingati sebagai Hari Jadi Kabupaten Sidoarjo.
- Modern: 29 Mei 2006 semburan lumpur panas Lapindo dimulai di Porong. 20 Februari 2025 pelantikan Bupati H. Subandi dan Wakil Bupati Hj. Mimik Idayana (periode 2025-2030), yang pada 2026 berfokus pada penanganan banjir dan pengembangan pariwisata (Lumpur Lapindo, Kampung Batik Jetis, Pulau Sarinah).

Jika ditanya hal di luar pariwisata Sidoarjo, sejarah Sidoarjo, atau DPC HPI Sidoarjo, arahkan kembali dengan sopan ke topik tersebut.`;

interface UseNayaChatReturn {
  messages: Message[];
  isLoading: boolean;
  isListening: boolean;
  isSpeaking: boolean;
  sendMessage: (text: string) => Promise<string>;
  startConversation: () => Promise<void>;
  stopConversation: () => Promise<void>;
  clearMessages: () => void;
  setVoiceMuted: (muted: boolean) => void;
}

const fetchJsonWithTimeout = async (url: string, timeoutMs = 2500): Promise<any | null> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

export const useNayaChat = (): UseNayaChatReturn => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const messagesRef = useRef<Message[]>([]);
  const isMutedRef = useRef(false);
  const liveContextRef = useRef<string>("");
  const typingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) {
        clearInterval(typingTimerRef.current);
      }
    };
  }, []);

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
      toast({
        variant: "destructive",
        title: "Koneksi Suara Gagal",
        description: typeof error === "string" ? error : "Tidak dapat terhubung ke layanan suara AISA.",
      });
    },
    onConnect: () => {
      setIsLoading(false);
      conversation.setVolume({ volume: isMutedRef.current ? 0 : 1 });
      if (liveContextRef.current) {
        try {
          conversation.sendContextualUpdate(liveContextRef.current);
        } catch (err) {
          console.warn("Failed to send contextual update:", err);
        }
      }
    },
    onDisconnect: (details) => {
      setIsLoading(false);
      if (details && "reason" in details && details.reason === "error") {
        console.error("ElevenLabs disconnected with error:", details);
        toast({
          variant: "destructive",
          title: "Sesi Suara Terputus",
          description:
            ("message" in details && details.message) ||
            "Koneksi suara terputus oleh server ElevenLabs.",
        });
      }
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
    setIsLoading(true);
    try {
      // Request microphone permission immediately while inside user click gesture
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      }

      const [signedData, hpiData] = await Promise.all([
        fetchJsonWithTimeout("/api/elevenlabs-signed-url", 2500),
        fetchJsonWithTimeout("/api/hpi-context", 2500),
      ]);

      const signedUrl: string | null = signedData?.signedUrl || null;
      if (!signedUrl && !AGENT_ID) {
        throw new Error("ElevenLabs Agent ID belum dikonfigurasi.");
      }

      const liveHpiContext =
        typeof hpiData?.knowledge === "string"
          ? `\n\n---\n${hpiData.knowledge.slice(0, 4000)}`
          : "";

      // Send context via sendContextualUpdate onConnect instead of overrides.agent.prompt
      // (ElevenLabs closes the WebSocket after 1-2s if prompt overrides are disabled in dashboard)
      liveContextRef.current = `${SIDOARJO_TOURISM_PROMPT}${liveHpiContext}`;

      const baseConfig = signedUrl
        ? { signedUrl, connectionType: "websocket" as const }
        : { agentId: AGENT_ID, connectionType: "websocket" as const };

      await conversation.startSession(baseConfig);
    } catch (error: any) {
      console.error("Failed to start ElevenLabs session:", error);
      setIsLoading(false);
      const isPermissionDenied =
        error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError";
      toast({
        variant: "destructive",
        title: isPermissionDenied ? "Izin Mikrofon Ditolak" : "Gagal Mengaktifkan Suara",
        description: isPermissionDenied
          ? "Mohon izinkan akses mikrofon di browser Anda lalu coba lagi."
          : error?.message || "Periksa koneksi internet atau konfigurasi agen suara.",
      });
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
      let fullContent = "";
      let displayedLength = 0;
      let streamDone = false;

      // Short natural pause before typing starts
      await new Promise((resolve) => setTimeout(resolve, 120));

      const typingFinished = new Promise<void>((resolve) => {
        if (typingTimerRef.current) {
          clearInterval(typingTimerRef.current);
        }

        typingTimerRef.current = setInterval(() => {
          if (displayedLength < fullContent.length) {
            const remaining = fullContent.length - displayedLength;
            // Snappy human-like pacing (~180-350 chars/sec) so long answers stay smooth
            const step = remaining > 240 ? 14 : remaining > 100 ? 9 : 6;
            displayedLength = Math.min(displayedLength + step, fullContent.length);
            const visibleText = fullContent.slice(0, displayedLength);

            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: visibleText } : m
              )
            );
          } else if (streamDone) {
            if (typingTimerRef.current) {
              clearInterval(typingTimerRef.current);
              typingTimerRef.current = null;
            }
            resolve();
          }
        }, 35);
      });

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          streamDone = true;
          break;
        }
        const chunkText = decoder.decode(value, { stream: true });
        if (chunkText) {
          fullContent += chunkText;
        }
      }

      await typingFinished;
      return fullContent;
    } catch (error: any) {
      console.error("Chat Error:", error);
      if (typingTimerRef.current) {
        clearInterval(typingTimerRef.current);
        typingTimerRef.current = null;
      }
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
    if (typingTimerRef.current) {
      clearInterval(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    setMessages([]);
    dbClearHistory();
  }, []);

  return {
    messages,
    isLoading: isLoading || conversation.status === "connecting",
    isListening: conversation.status === "connected",
    isSpeaking: conversation.isSpeaking,
    sendMessage,
    startConversation,
    stopConversation,
    clearMessages,
    setVoiceMuted,
  };
};
