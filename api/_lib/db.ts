import { neon } from "@neondatabase/serverless";

const getDatabaseUrl = () =>
  process.env.DATABASE_URL || process.env.VITE_DATABASE_URL || "";

const isValidUrl = (url: string) => {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
};

const databaseUrl = getDatabaseUrl();
const sql = isValidUrl(databaseUrl) ? neon(databaseUrl) : null;

let initPromise: Promise<void> | null = null;

const ensureTable = async () => {
  if (!sql) return;
  if (!initPromise) {
    initPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS chat_history (
          id SERIAL PRIMARY KEY,
          session_id TEXT NOT NULL DEFAULT 'default',
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )
      `;
      await sql`
        ALTER TABLE chat_history
        ADD COLUMN IF NOT EXISTS session_id TEXT NOT NULL DEFAULT 'default'
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_chat_history_session_created
        ON chat_history (session_id, created_at)
      `;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
};

export const saveMessage = async (
  sessionId: string,
  role: "user" | "assistant",
  content: string
) => {
  if (!sql) return;
  await ensureTable();
  await sql`
    INSERT INTO chat_history (session_id, role, content)
    VALUES (${sessionId}, ${role}, ${content})
  `;
};

export const getHistory = async (sessionId: string) => {
  if (!sql) return [];
  await ensureTable();
  return sql`
    SELECT id, role, content, created_at
    FROM chat_history
    WHERE session_id = ${sessionId}
    ORDER BY created_at ASC
    LIMIT 50
  `;
};

export const clearHistory = async (sessionId: string) => {
  if (!sql) return;
  await ensureTable();
  await sql`
    DELETE FROM chat_history
    WHERE session_id = ${sessionId}
  `;
};
