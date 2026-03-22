"use client";

import { useState, useRef, useCallback } from "react";
import { getAudioUrl } from "@/lib/api";

export function useAudio() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentUrl, setCurrentUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const play = useCallback((audioPath: string) => {
    // Stop any current playback
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    const url = getAudioUrl(audioPath);
    const audio = new Audio(url);
    audioRef.current = audio;
    setCurrentUrl(audioPath);
    setIsPlaying(true);

    audio.onended = () => {
      setIsPlaying(false);
      setCurrentUrl(null);
    };

    audio.onerror = () => {
      setIsPlaying(false);
      setCurrentUrl(null);
    };

    audio.play().catch(() => {
      setIsPlaying(false);
      setCurrentUrl(null);
    });
  }, []);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setIsPlaying(false);
    setCurrentUrl(null);
  }, []);

  return { play, stop, isPlaying, currentUrl };
}
