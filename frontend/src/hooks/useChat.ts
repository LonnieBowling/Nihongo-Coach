"use client";

import { useState, useCallback } from "react";
import { sendMessage, createSession } from "@/lib/api";
import type { Message, ChatResponsePayload } from "@/types";

interface UseChatOptions {
  onNewBotAudio?: (audioUrl: string) => void;
}

export function useChat(options: UseChatOptions = {}) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState("beginner");
  const [speed, setSpeed] = useState(1.0);
  const [scenario, setScenario] = useState<string | null>(null);

  const addBotMessages = useCallback((payload: ChatResponsePayload, isOpening = false) => {
    const botMsg: Message = {
      id: crypto.randomUUID(),
      type: "bot",
      japanese_text: payload.japanese_text,
      romaji: payload.romaji,
      english_translation: payload.english_translation,
      audio_url: payload.audio_url,
    };
    const newMessages: Message[] = [botMsg];

    // Only show feedback for responses to user input, not for opening messages
    if (!isOpening) {
      const feedbackType = payload.feedback_type ?? "correct";

      if (feedbackType === "correct") {
        newMessages.push({
          id: crypto.randomUUID(),
          type: "coaching",
          feedback_type: "correct",
        });
      } else if (payload.coaching_note) {
        newMessages.push({
          id: crypto.randomUUID(),
          type: "coaching",
          coaching_note: payload.coaching_note,
          feedback_type: feedbackType,
          audio_url: payload.coaching_audio_url,
        });
      }
    }

    setMessages((prev) => {
      let updated = prev;
      // Attach user_translation to the most recent user message
      if (payload.user_translation) {
        const lastUserIdx = prev.findLastIndex((m) => m.type === "user");
        if (lastUserIdx !== -1) {
          updated = [...prev];
          updated[lastUserIdx] = { ...updated[lastUserIdx], user_translation: payload.user_translation };
        }
      }
      return [...updated, ...newMessages];
    });

    // Auto-play bot audio when first generated
    if (payload.audio_url && options.onNewBotAudio) {
      options.onNewBotAudio(payload.audio_url);
    }

    return botMsg;
  }, [options.onNewBotAudio]);

  const startSession = useCallback(
    async (scenarioId: string) => {
      setIsLoading(true);
      setError(null);
      setMessages([]);

      try {
        const res = await createSession(scenarioId, level);
        setSessionId(res.session_id);
        setScenario(scenarioId);
        addBotMessages(res.opening_message, true);
      } catch {
        setError("Failed to start session. Is the backend running?");
      } finally {
        setIsLoading(false);
      }
    },
    [level, addBotMessages]
  );

  const send = useCallback(
    async (text: string) => {
      if (!sessionId || !text.trim()) return;

      const userMsg: Message = {
        id: crypto.randomUUID(),
        type: "user",
        user_text: text,
      };
      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);
      setError(null);

      try {
        const res = await sendMessage(sessionId, text, level);
        addBotMessages(res.response);
      } catch {
        setError("Failed to get response. Please try again.");
      } finally {
        setIsLoading(false);
      }
    },
    [sessionId, level, addBotMessages]
  );

  const resetSession = useCallback(() => {
    setSessionId(null);
    setMessages([]);
    setScenario(null);
    setError(null);
  }, []);

  return {
    sessionId,
    messages,
    isLoading,
    error,
    level,
    speed,
    scenario,
    setLevel,
    setSpeed,
    startSession,
    send,
    resetSession,
  };
}
