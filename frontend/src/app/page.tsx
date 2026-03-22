"use client";

import { useChat } from "@/hooks/useChat";
import { useAudio } from "@/hooks/useAudio";
import { useConversationLoop } from "@/hooks/useConversationLoop";
import ChatWindow from "@/components/ChatWindow";
import InputBar from "@/components/InputBar";
import ScenarioSelector from "@/components/ScenarioSelector";
import SettingsPanel from "@/components/SettingsPanel";

export default function Home() {
  const audio = useAudio();
  const chat = useChat({ onNewBotAudio: audio.play });
  const loop = useConversationLoop({
    onSend: chat.send,
    isPlayingAudio: audio.isPlaying,
    isChatLoading: chat.isLoading,
  });

  return (
    <div className="flex flex-col h-dvh max-w-2xl mx-auto bg-white shadow-sm border-x border-gray-200">
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-white">
        <h1 className="text-lg font-bold text-gray-800">Nihongo Coach</h1>
        <div className="flex items-center gap-2">
          {chat.scenario && (
            <button
              onClick={() => {
                chat.resetSession();
                loop.reset();
              }}
              className="text-sm text-gray-500 hover:text-gray-700 px-3 py-1
                rounded-lg border border-gray-200 hover:bg-gray-50
                transition-colors duration-150"
            >
              New
            </button>
          )}
        </div>
      </header>

      {/* Main content */}
      {!chat.scenario ? (
        <ScenarioSelector
          onSelect={chat.startSession}
          isLoading={chat.isLoading}
        />
      ) : (
        <>
          <ChatWindow
            messages={chat.messages}
            isPlaying={audio.isPlaying}
            currentUrl={audio.currentUrl}
            onPlay={audio.play}
            onStop={audio.stop}
          />

          {/* Error toast */}
          {chat.error && (
            <div className="mx-4 mb-2 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {chat.error}
            </div>
          )}

          {/* Loading indicator */}
          {chat.isLoading && (
            <div className="flex justify-start px-4 mb-2">
              <div className="bg-sky-50 border border-sky-200 rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
                <div className="flex gap-1">
                  <span className="w-2 h-2 bg-sky-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                  <span className="w-2 h-2 bg-sky-400 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                  <span className="w-2 h-2 bg-sky-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                </div>
              </div>
            </div>
          )}

          <InputBar
            state={loop.state}
            speechError={loop.speechError}
            isSupported={loop.isSupported}
          />
          <SettingsPanel
            speed={chat.speed}
            onSpeedChange={chat.setSpeed}
          />
        </>
      )}
    </div>
  );
}
