"use client";

import { useState } from "react";
import type { Message } from "@/types";
import AudioButton from "./AudioButton";

interface MessageBubbleProps {
  message: Message;
  isPlaying: boolean;
  currentUrl: string | null;
  onPlay: (url: string) => void;
  onStop: () => void;
}

export default function MessageBubble({
  message,
  isPlaying,
  currentUrl,
  onPlay,
  onStop,
}: MessageBubbleProps) {
  const [showTranslation, setShowTranslation] = useState(false);

  if (message.type === "user") {
    return (
      <div className="flex justify-end mb-3">
        <div className="max-w-[80%] bg-white border border-gray-200 rounded-2xl rounded-br-sm px-4 py-3 shadow-sm">
          <p className="text-gray-800">{message.user_text}</p>
          {message.user_translation && (
            <p className="text-xs text-gray-400 italic mt-1">{message.user_translation}</p>
          )}
        </div>
      </div>
    );
  }

  if (message.type === "coaching") {
    const feedbackType = message.feedback_type ?? "correction";

    // Correct: small green pill with checkmark
    if (feedbackType === "correct") {
      return (
        <div className="flex justify-start mb-3">
          <div className="inline-flex items-center gap-1.5 bg-green-50 border border-green-200 rounded-full px-3 py-1.5">
            <svg className="w-4 h-4 text-green-600" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
            </svg>
            <span className="text-sm font-medium text-green-700">Correct!</span>
          </div>
        </div>
      );
    }

    // Tip: blue/indigo bubble with lightbulb
    if (feedbackType === "tip") {
      return (
        <div className="flex justify-start mb-3">
          <div className="max-w-[80%] bg-indigo-50 border border-indigo-200 rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
            <div className="flex items-start gap-2">
              <svg className="w-4 h-4 text-indigo-500 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 001.5-.189m-1.5.189a6.01 6.01 0 01-1.5-.189m3.75 7.478a12.06 12.06 0 01-4.5 0m3.75 2.383a14.406 14.406 0 01-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 10-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
              </svg>
              <p className="flex-1 text-indigo-900 text-sm">{message.coaching_note}</p>
              {message.audio_url && (
                <div className="flex-shrink-0">
                  <AudioButton
                    audioUrl={message.audio_url}
                    isPlaying={isPlaying}
                    currentUrl={currentUrl}
                    onPlay={onPlay}
                    onStop={onStop}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    // Correction: amber coaching bubble (existing style)
    return (
      <div className="flex justify-start mb-3">
        <div className="max-w-[80%] bg-amber-50 border border-amber-200 rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
          <div className="flex items-start gap-2">
            <p className="flex-1 text-amber-900 text-sm">{message.coaching_note}</p>
            {message.audio_url && (
              <div className="flex-shrink-0">
                <AudioButton
                  audioUrl={message.audio_url}
                  isPlaying={isPlaying}
                  currentUrl={currentUrl}
                  onPlay={onPlay}
                  onStop={onStop}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Bot Japanese dialogue bubble
  return (
    <div className="flex justify-start mb-3">
      <div className="max-w-[80%] bg-sky-50 border border-sky-200 rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <p className="text-lg text-gray-900 font-medium">
              {message.japanese_text}
            </p>
            <p className="text-sm text-gray-500 mt-0.5">{message.romaji}</p>
            {message.english_translation && (
              <p
                className={`text-sm mt-1 cursor-pointer select-none transition-colors duration-150 ${
                  showTranslation
                    ? "text-gray-600 italic"
                    : "text-sky-400 hover:text-sky-500"
                }`}
                onClick={() => setShowTranslation((s) => !s)}
              >
                {showTranslation ? message.english_translation : "Show translation"}
              </p>
            )}
          </div>
          {message.audio_url && (
            <div className="flex-shrink-0 pt-1">
              <AudioButton
                audioUrl={message.audio_url}
                isPlaying={isPlaying}
                currentUrl={currentUrl}
                onPlay={onPlay}
                onStop={onStop}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
