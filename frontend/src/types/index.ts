export interface ChatResponsePayload {
  japanese_text: string;
  romaji: string;
  english_translation: string;
  coaching_note: string | null;
  feedback_type?: "correct" | "correction" | "tip";
  user_translation?: string | null;
  audio_url: string | null;
  coaching_audio_url: string | null;
}

export interface ChatResponse {
  session_id: string;
  response: ChatResponsePayload;
  turn_number: number;
}

export interface ScenarioInfo {
  id: string;
  name: string;
  description: string;
}

export interface ScenariosResponse {
  scenarios: ScenarioInfo[];
}

export interface CreateSessionResponse {
  session_id: string;
  scenario: string;
  opening_message: ChatResponsePayload;
}

export interface Message {
  id: string;
  type: "bot" | "user" | "coaching";
  japanese_text?: string;
  romaji?: string;
  english_translation?: string;
  coaching_note?: string;
  feedback_type?: "correct" | "correction" | "tip";
  user_text?: string;
  user_translation?: string | null;
  audio_url?: string | null;
}

export interface ErrorDetail {
  code: string;
  message: string;
  recoverable: boolean;
}
