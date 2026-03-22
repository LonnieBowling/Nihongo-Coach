"use client";

import { useState, useRef, useEffect, useCallback } from "react";

export type ConversationState =
  | "idle"
  | "playing_bot"
  | "ready"
  | "recording"
  | "processing";

interface SpeechRecognitionEvent {
  results: SpeechRecognitionResultList;
}

interface UseConversationLoopOptions {
  onSend: (text: string) => void;
  isPlayingAudio: boolean;
  isChatLoading: boolean;
}

export function useConversationLoop({
  onSend,
  isPlayingAudio,
  isChatLoading,
}: UseConversationLoopOptions) {
  const stateRef = useRef<ConversationState>("idle");
  const [displayState, setDisplayState] = useState<ConversationState>("idle");
  const [speechError, setSpeechError] = useState<string | null>(null);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const transcriptRef = useRef("");
  const onSendRef = useRef(onSend);
  onSendRef.current = onSend;

  // Track external state in refs for synchronous access inside dispatch
  const isPlayingRef = useRef(isPlayingAudio);
  isPlayingRef.current = isPlayingAudio;
  const isLoadingRef = useRef(isChatLoading);
  isLoadingRef.current = isChatLoading;

  // Track previous values to detect transitions
  const prevPlayingRef = useRef(isPlayingAudio);
  const prevLoadingRef = useRef(isChatLoading);

  // Ref for dispatch so speech recognition onend can call it without circular deps
  const dispatchRef = useRef<(event: string, payload?: string) => void>(
    () => {},
  );

  const isSupported =
    typeof window !== "undefined" &&
    ("webkitSpeechRecognition" in window || "SpeechRecognition" in window);

  // --- Speech recognition helpers ---

  const startRecognition = useCallback(() => {
    if (!isSupported) {
      setSpeechError("Speech recognition not supported.");
      return;
    }
    setSpeechError(null);
    transcriptRef.current = "";

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const Ctor = (window as any).webkitSpeechRecognition || (window as any).SpeechRecognition;
    const recognition = new Ctor();
    recognition.lang = "ja-JP";
    recognition.interimResults = false;
    recognition.continuous = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let full = "";
      for (let i = 0; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          full += event.results[i][0].transcript;
        }
      }
      transcriptRef.current = full;
    };

    recognition.onerror = (event: { error: string }) => {
      switch (event.error) {
        case "not-allowed":
          setSpeechError("Microphone access denied.");
          break;
        case "no-speech":
          setSpeechError("No speech detected. Try again.");
          break;
        default:
          setSpeechError("Speech recognition unavailable.");
      }
    };

    // onend fires AFTER stop() finishes and all final results are delivered
    recognition.onend = () => {
      const transcript = transcriptRef.current.trim();
      transcriptRef.current = "";
      dispatchRef.current("TRANSCRIPT_READY", transcript);
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [isSupported]);

  const stopRecognition = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
  }, []);

  // -------------------------------------------------------
  // FSM dispatch — the loop with a switch/case
  //
  // Called on every event. The while-loop lets state
  // transitions cascade (e.g. idle → processing → ready
  // if loading already finished by the time we enter
  // processing).
  // -------------------------------------------------------

  const dispatch = useCallback(
    (event: string, payload?: string) => {
      let didTransition = true;

      while (didTransition) {
        didTransition = false;

        switch (stateRef.current) {
          // ------ IDLE ------
          case "idle":
            if (event === "LOADING_STARTED") {
              stateRef.current = "processing";
              didTransition = true;
              event = "";
            }
            break;

          // ------ PLAYING BOT AUDIO ------
          case "playing_bot":
            if (!isPlayingRef.current || event === "AUDIO_ENDED") {
              stateRef.current = "ready";
              didTransition = true;
              event = "";
            }
            break;

          // ------ READY (waiting for Space) ------
          case "ready":
            if (event === "SPACE_DOWN") {
              startRecognition();
              stateRef.current = "recording";
              didTransition = true;
              event = "";
            }
            break;

          // ------ RECORDING (Space held) ------
          case "recording":
            if (event === "SPACE_UP") {
              stopRecognition();
              // Stay in recording — wait for TRANSCRIPT_READY from onend
              event = "";
            } else if (event === "TRANSCRIPT_READY") {
              event = "";
              if (payload) {
                onSendRef.current(payload);
                stateRef.current = "processing";
              } else {
                // Empty transcript (no speech detected) — back to ready
                stateRef.current = "ready";
              }
              didTransition = true;
            }
            break;

          // ------ PROCESSING (waiting for API + auto-play) ------
          case "processing":
            if (
              !isLoadingRef.current ||
              event === "LOADING_DONE_WITH_AUDIO" ||
              event === "LOADING_DONE"
            ) {
              event = "";
              if (isPlayingRef.current) {
                stateRef.current = "playing_bot";
              } else {
                stateRef.current = "ready";
              }
              didTransition = true;
            }
            break;
        }
      }

      setDisplayState(stateRef.current);
    },
    [startRecognition, stopRecognition],
  );

  // Keep ref in sync so onend callback always has latest dispatch
  dispatchRef.current = dispatch;

  // --- React to external state changes ---

  useEffect(() => {
    // Loading started (session start from idle)
    if (isChatLoading && !prevLoadingRef.current) {
      if (stateRef.current === "idle") {
        dispatch("LOADING_STARTED");
      }
    }

    // Loading finished
    if (!isChatLoading && prevLoadingRef.current) {
      if (isPlayingAudio) {
        dispatch("LOADING_DONE_WITH_AUDIO");
      } else {
        dispatch("LOADING_DONE");
      }
    }

    // Audio playback ended
    if (!isPlayingAudio && prevPlayingRef.current) {
      dispatch("AUDIO_ENDED");
    }

    prevPlayingRef.current = isPlayingAudio;
    prevLoadingRef.current = isChatLoading;
  }, [isPlayingAudio, isChatLoading, dispatch]);

  // --- Keyboard handlers ---

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (stateRef.current !== "ready") return;
      e.preventDefault();
      dispatch("SPACE_DOWN");
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      if (stateRef.current !== "recording") return;
      e.preventDefault();
      dispatch("SPACE_UP");
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [dispatch]);

  // --- Reset (called when session ends) ---

  const reset = useCallback(() => {
    stopRecognition();
    stateRef.current = "idle";
    setDisplayState("idle");
    setSpeechError(null);
  }, [stopRecognition]);

  return { state: displayState, speechError, isSupported, reset };
}
