"use client";

import type { ConversationState } from "@/hooks/useConversationLoop";

interface InputBarProps {
  state: ConversationState;
  speechError: string | null;
  isSupported: boolean;
}

export default function InputBar({ state, speechError, isSupported }: InputBarProps) {
  const isRecording = state === "recording";
  const isDisabled = state === "idle" || state === "processing" || state === "playing_bot";

  let label: string;
  if (isRecording) {
    label = "Listening...";
  } else if (!isSupported) {
    label = "Speech recognition not supported";
  } else {
    switch (state) {
      case "processing":
        label = "Waiting for reply...";
        break;
      case "playing_bot":
        label = "Sayaka is speaking...";
        break;
      default:
        label = "Hold Space to Talk";
    }
  }

  return (
    <div className="border-t border-gray-200 bg-white px-4 py-4">
      {speechError && (
        <p className="text-xs text-red-500 mb-2 text-center">{speechError}</p>
      )}
      <div
        className={`flex flex-col items-center justify-center gap-2 rounded-2xl py-6
          transition-colors duration-150 select-none
          ${
            isRecording
              ? "bg-red-50 border-2 border-red-300"
              : isDisabled
                ? "bg-gray-50 border-2 border-gray-200"
                : "bg-gray-50 border-2 border-gray-200 hover:border-sky-300 hover:bg-sky-50"
          }`}
      >
        <div
          className={`w-12 h-12 rounded-full flex items-center justify-center
            transition-colors duration-150
            ${
              isRecording
                ? "bg-red-500 text-white animate-pulse"
                : isDisabled
                  ? "bg-gray-200 text-gray-400"
                  : "bg-sky-500 text-white"
            }`}
        >
          <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
            <path d="M7 4a3 3 0 016 0v4a3 3 0 01-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z" />
          </svg>
        </div>
        <span
          className={`text-sm font-medium
            ${
              isRecording
                ? "text-red-600"
                : isDisabled
                  ? "text-gray-400"
                  : "text-gray-500"
            }`}
        >
          {label}
        </span>
      </div>
    </div>
  );
}
