import historyData from "./sidoarjo_history.json" with { type: "json" };

interface HistoryEntry {
  id: number;
  tahun: string;
  era: string;
  judul: string;
  ringkasan: string;
  lokasi?: string;
  tags: string[];
  kepastian: string;
}

const formatHistoryKnowledge = (): string => {
  const lines: string[] = [
    `KNOWLEDGE BASE: ${historyData.dataset}`,
    `Catatan: ${historyData.catatan_umum}`,
    "",
  ];

  for (const entry of historyData.entri as HistoryEntry[]) {
    const lokasiPart = entry.lokasi ? ` | Lokasi: ${entry.lokasi}` : "";
    lines.push(
      `[${entry.tahun}] (${entry.era}) ${entry.judul}: ${entry.ringkasan}${lokasiPart} [Kepastian tanggal: ${entry.kepastian}]`
    );
  }

  return lines.join("\n");
};

export const SIDOARJO_HISTORY_KNOWLEDGE = formatHistoryKnowledge();
