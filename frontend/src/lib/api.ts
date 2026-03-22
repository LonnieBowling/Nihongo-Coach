import type {
  ChatResponse,
  CreateSessionResponse,
  ScenariosResponse,
} from "@/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function getScenarios(): Promise<ScenariosResponse> {
  const res = await fetch(`${API_BASE}/api/scenarios`);
  if (!res.ok) throw new Error("Failed to fetch scenarios");
  return res.json();
}

export async function createSession(
  scenario: string,
  level: string
): Promise<CreateSessionResponse> {
  const res = await fetch(`${API_BASE}/api/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenario, language_level: level }),
  });
  if (!res.ok) throw new Error("Failed to create session");
  return res.json();
}

export async function sendMessage(
  sessionId: string,
  message: string,
  level: string
): Promise<ChatResponse> {
  const res = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: sessionId,
      user_message: message,
      user_language_level: level,
    }),
  });
  if (!res.ok) throw new Error("Failed to send message");
  return res.json();
}

export function getAudioUrl(path: string): string {
  return `${API_BASE}${path}`;
}
