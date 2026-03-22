"use client";

interface AudioButtonProps {
  audioUrl: string;
  isPlaying: boolean;
  currentUrl: string | null;
  onPlay: (url: string) => void;
  onStop: () => void;
}

export default function AudioButton({
  audioUrl,
  isPlaying,
  currentUrl,
  onPlay,
  onStop,
}: AudioButtonProps) {
  const isThisPlaying = isPlaying && currentUrl === audioUrl;

  return (
    <button
      onClick={() => (isThisPlaying ? onStop() : onPlay(audioUrl))}
      className="inline-flex items-center justify-center w-8 h-8 rounded-full
        bg-blue-100 hover:bg-blue-200 text-blue-600
        transition-colors duration-150"
      aria-label={isThisPlaying ? "Stop audio" : "Play audio"}
    >
      {isThisPlaying ? (
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
          <rect x="5" y="4" width="3" height="12" rx="1" />
          <rect x="12" y="4" width="3" height="12" rx="1" />
        </svg>
      ) : (
        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
          <path d="M6.3 2.84A1.5 1.5 0 004 4.11v11.78a1.5 1.5 0 002.3 1.27l9.344-5.891a1.5 1.5 0 000-2.538L6.3 2.841z" />
        </svg>
      )}
    </button>
  );
}
