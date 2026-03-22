"use client";

import { useState, useRef, useCallback } from "react";

interface SpeechRecognitionEvent {
  results: SpeechRecognitionResultList;
}

interface UseSpeechRecognitionOptions {
  onResult: (transcript: string) => void;
}

export function useSpeechRecognition({ onResult }: UseSpeechRecognitionOptions) {
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<unknown>(null);
  const transcriptRef = useRef("");
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const isSupported =
    typeof window !== "undefined" &&
    ("webkitSpeechRecognition" in window || "SpeechRecognition" in window);

  const start = useCallback(() => {
    if (!isSupported) {
      setError("Speech recognition not supported in this browser.");
      return;
    }

    setError(null);
    transcriptRef.current = "";

    const SpeechRecognition =
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition ||
      (window as unknown as Record<string, unknown>).SpeechRecognition;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition = new (SpeechRecognition as any)();
    recognition.lang = "ja-JP";
    recognition.interimResults = false;
    recognition.continuous = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      // Accumulate all final results — sent only when onend fires after stop()
      let fullTranscript = "";
      for (let i = 0; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          fullTranscript += event.results[i][0].transcript;
        }
      }
      transcriptRef.current = fullTranscript;
    };

    recognition.onerror = (event: { error: string }) => {
      switch (event.error) {
        case "not-allowed":
          setError("Microphone access denied.");
          break;
        case "no-speech":
          setError("No speech detected. Try again.");
          break;
        default:
          setError("Speech recognition unavailable.");
      }
      setIsListening(false);
    };

    // onend fires after stop() completes and all final results are delivered
    recognition.onend = () => {
      setIsListening(false);
      const transcript = transcriptRef.current.trim();
      if (transcript) {
        onResultRef.current(transcript);
      }
      transcriptRef.current = "";
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  }, [isSupported]);

  const stop = useCallback(() => {
    if (recognitionRef.current) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (recognitionRef.current as any).stop();
    }
  }, []);

  return { start, stop, isListening, error, isSupported };
}
