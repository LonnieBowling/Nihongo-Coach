"use client";

import { useEffect, useRef } from "react";
import type { Message } from "@/types";
import MessageBubble from "./MessageBubble";

interface ChatWindowProps {
  messages: Message[];
  isPlaying: boolean;
  currentUrl: string | null;
  onPlay: (url: string) => void;
  onStop: () => void;
}

export default function ChatWindow({
  messages,
  isPlaying,
  currentUrl,
  onPlay,
  onStop,
}: ChatWindowProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div className="flex-1 overflow-y-auto px-4 py-4">
      {messages.length === 0 && (
        <div className="flex items-center justify-center h-full text-gray-400">
          <p>Select a scenario to begin practicing.</p>
        </div>
      )}
      {messages.map((msg) => (
        <MessageBubble
          key={msg.id}
          message={msg}
          isPlaying={isPlaying}
          currentUrl={currentUrl}
          onPlay={onPlay}
          onStop={onStop}
        />
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
