import { useCallback, useEffect, useRef, useState } from "react";
import { AgentState } from "#/types/agent-state";
import { useEventStore, type OHEvent } from "#/stores/use-event-store";
import { useBtwStore } from "#/stores/btw-store";
import { askAgent } from "#/hooks/mutation/conversation-mutation-utils";
import {
  isActionEvent,
  isMessageEvent,
} from "#/types/agent-server/type-guards";

export type LivePairPhase = "idle" | "listening" | "thinking" | "speaking";

// Minimal subset of the browser Web Speech Recognition API (not in lib.dom).
interface LiveSpeechRecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface LiveSpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<LiveSpeechRecognitionResult>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type LiveSpeechRecognitionConstructor = new () => LiveSpeechRecognitionLike;

function getLiveSpeechRecognition():
  LiveSpeechRecognitionConstructor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as Window & {
    SpeechRecognition?: LiveSpeechRecognitionConstructor;
    webkitSpeechRecognition?: LiveSpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

function hasSpeechSynthesis(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.speechSynthesis !== "undefined" &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

const LIVE_PAIR_PROMPT_PREFIX =
  "[Live Pair Mode: Explain your reasoning, plan, and changes clearly and concisely in plain spoken language as you work, and check in with the developer before major decisions.]\n\n";

const MAX_SPOKEN_CHARS = 700;

/**
 * Cleans markdown and code blocks so spoken TTS narration sounds natural.
 */
export function formatForSpeech(raw: string): string {
  const cleaned = raw
    .replace(/```[\s\S]*?```/g, " I updated the code in the chat. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/[*_~>]+/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= MAX_SPOKEN_CHARS) return cleaned;
  const truncated = cleaned.slice(0, MAX_SPOKEN_CHARS);
  const lastSentenceEnd = Math.max(
    truncated.lastIndexOf(". "),
    truncated.lastIndexOf("! "),
    truncated.lastIndexOf("? "),
  );
  return lastSentenceEnd > 120
    ? truncated.slice(0, lastSentenceEnd + 1)
    : `${truncated.trim()}…`;
}

/**
 * Extracts speakable explanation text from an agent MessageEvent or ActionEvent thought.
 */
export function extractSpeakableEventText(event: OHEvent): string | null {
  if (!event || typeof event !== "object" || !("source" in event)) return null;

  if (isMessageEvent(event) && event.llm_message.role === "assistant") {
    const text = event.llm_message.content
      .filter(
        (item): item is { type: "text"; text: string } =>
          item.type === "text" && typeof item.text === "string",
      )
      .map((item) => item.text)
      .join(" ")
      .trim();
    return text || null;
  }

  if (isActionEvent(event) && Array.isArray(event.thought)) {
    const thought = event.thought
      .filter(
        (item): item is { type: "text"; text: string } =>
          item.type === "text" && typeof item.text === "string",
      )
      .map((item) => item.text)
      .join(" ")
      .trim();
    return thought || null;
  }

  return null;
}

/**
 * Wraps a developer message with pair-programming narration instructions
 * unless it is a slash command.
 */
export function wrapLivePairPrompt(message: string): string {
  const trimmed = message.trim();
  if (!trimmed || trimmed.startsWith("/")) return message;
  return `${LIVE_PAIR_PROMPT_PREFIX}${trimmed}`;
}

export interface UseLivePairSessionOptions {
  conversationId: string | null | undefined;
  curAgentState: AgentState;
  onSendMessage: (message: string) => void;
  onError?: (error: Error) => void;
}

export function useLivePairSession({
  conversationId,
  curAgentState,
  onSendMessage,
  onError,
}: UseLivePairSessionOptions) {
  const [isActive, setIsActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isMicActive, setIsMicActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [lastSpokenPreview, setLastSpokenPreview] = useState("");

  const events = useEventStore((s) => s.events);
  const btwEntries = useBtwStore((s) =>
    conversationId ? s.entriesByConversation[conversationId] : undefined,
  );
  const addBtwPending = useBtwStore((s) => s.addPending);
  const resolveBtw = useBtwStore((s) => s.resolve);
  const failBtw = useBtwStore((s) => s.fail);

  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const seenBtwIdsRef = useRef<Set<string>>(new Set());
  const recognitionRef = useRef<LiveSpeechRecognitionLike | null>(null);
  const isActiveRef = useRef(false);
  const isMicActiveRef = useRef(false);
  const isMutedRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const curAgentStateRef = useRef(curAgentState);
  const onSendMessageRef = useRef(onSendMessage);
  const onErrorRef = useRef(onError);

  isActiveRef.current = isActive;
  isMicActiveRef.current = isMicActive;
  isMutedRef.current = isMuted;
  isSpeakingRef.current = isSpeaking;
  curAgentStateRef.current = curAgentState;
  onSendMessageRef.current = onSendMessage;
  onErrorRef.current = onError;

  const supportsSpeechRecognition = !!getLiveSpeechRecognition();
  const supportsSpeechSynthesis = hasSpeechSynthesis();

  const stopRecognition = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // Ignore already-stopped recognition instances.
      }
    }
    setInterimTranscript("");
  }, []);

  const stopSpeaking = useCallback(() => {
    if (hasSpeechSynthesis()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore synthesis cancel errors.
      }
    }
    isSpeakingRef.current = false;
    setIsSpeaking(false);
  }, []);

  const handleSpokenUtterance = useCallback(
    (transcript: string) => {
      const trimmed = transcript.trim();
      if (!trimmed) return;

      // Barge-in: immediately stop agent speech when developer speaks.
      stopSpeaking();

      // If agent is actively running, route as a live non-blocking side-channel
      // question via ask_agent so the developer gets an immediate explanation
      // without interrupting the agent's coding work.
      if (conversationId && curAgentStateRef.current === AgentState.RUNNING) {
        const entryId = addBtwPending(conversationId, trimmed);
        askAgent(conversationId, trimmed)
          .then(({ response }) => resolveBtw(conversationId, entryId, response))
          .catch((err) =>
            failBtw(
              conversationId,
              entryId,
              err?.message ?? "Failed to ask agent",
            ),
          );
        return;
      }

      onSendMessageRef.current(wrapLivePairPrompt(trimmed));
    },
    [conversationId, stopSpeaking, addBtwPending, resolveBtw, failBtw],
  );

  const startRecognition = useCallback(() => {
    const Recognition = getLiveSpeechRecognition();
    if (!Recognition || recognitionRef.current) return;

    const rec = new Recognition();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang =
      typeof navigator !== "undefined" && navigator.language
        ? navigator.language
        : "en-US";

    rec.onresult = (event) => {
      let interim = "";
      let finalChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const piece = result[0]?.transcript ?? "";
        if (result.isFinal) {
          finalChunk += `${piece} `;
        } else {
          interim += piece;
        }
      }
      setInterimTranscript(interim.trim());
      if (finalChunk.trim()) {
        setInterimTranscript("");
        handleSpokenUtterance(finalChunk.trim());
      }
    };

    rec.onerror = (event) => {
      if (event.error === "aborted" || event.error === "no-speech") return;
      onErrorRef.current?.(new Error(event.error));
      if (
        event.error === "not-allowed" ||
        event.error === "service-not-allowed"
      ) {
        isMicActiveRef.current = false;
        setIsMicActive(false);
        stopRecognition();
      }
    };

    rec.onend = () => {
      recognitionRef.current = null;
      // Auto-restart while Live Pair + mic remain active and agent isn't speaking.
      if (
        isActiveRef.current &&
        isMicActiveRef.current &&
        !isSpeakingRef.current
      ) {
        setTimeout(() => {
          if (
            isActiveRef.current &&
            isMicActiveRef.current &&
            !isSpeakingRef.current
          ) {
            startRecognition();
          }
        }, 250);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch (err) {
      recognitionRef.current = null;
      onErrorRef.current?.(
        err instanceof Error ? err : new Error("Failed to start microphone"),
      );
    }
  }, [handleSpokenUtterance, stopRecognition]);

  const speak = useCallback(
    (rawText: string) => {
      const spoken = formatForSpeech(rawText);
      if (!spoken) return;

      setLastSpokenPreview(spoken);
      if (isMutedRef.current || !hasSpeechSynthesis()) return;

      // Pause mic while speaking to prevent echo feedback loops.
      if (recognitionRef.current) {
        stopRecognition();
      }

      const utterance = new SpeechSynthesisUtterance(spoken);
      utterance.rate = 1.04;
      utterance.onstart = () => {
        isSpeakingRef.current = true;
        setIsSpeaking(true);
      };
      utterance.onend = () => {
        if (!window.speechSynthesis.speaking) {
          isSpeakingRef.current = false;
          setIsSpeaking(false);
          if (isActiveRef.current && isMicActiveRef.current) {
            startRecognition();
          }
        }
      };
      utterance.onerror = () => {
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        if (isActiveRef.current && isMicActiveRef.current) {
          startRecognition();
        }
      };

      window.speechSynthesis.speak(utterance);
    },
    [startRecognition, stopRecognition],
  );

  // Snapshot existing events & btw entries when toggling Live Pair ON,
  // and clean up everything when turning OFF or switching conversations.
  const stopSession = useCallback(() => {
    isActiveRef.current = false;
    isMicActiveRef.current = false;
    setIsActive(false);
    setIsMicActive(false);
    setLastSpokenPreview("");
    stopRecognition();
    stopSpeaking();
  }, [stopRecognition, stopSpeaking]);

  const startSession = useCallback(() => {
    // Snapshot current history so we only narrate NEW explanations.
    const currentEvents = useEventStore.getState().events;
    seenEventIdsRef.current = new Set(
      currentEvents
        .filter((e): e is OHEvent & { id: string } => "id" in e)
        .map((e) => String(e.id)),
    );
    const currentBtw = conversationId
      ? (useBtwStore.getState().entriesByConversation[conversationId] ?? [])
      : [];
    seenBtwIdsRef.current = new Set(
      currentBtw.filter((b) => b.status === "done").map((b) => b.id),
    );

    isActiveRef.current = true;
    setIsActive(true);

    if (supportsSpeechRecognition) {
      isMicActiveRef.current = true;
      setIsMicActive(true);
      startRecognition();
    }
  }, [conversationId, supportsSpeechRecognition, startRecognition]);

  const toggleActive = useCallback(() => {
    if (isActiveRef.current) {
      stopSession();
    } else {
      startSession();
    }
  }, [startSession, stopSession]);

  const toggleMic = useCallback(() => {
    if (!isActiveRef.current || !supportsSpeechRecognition) return;
    if (isMicActiveRef.current) {
      isMicActiveRef.current = false;
      setIsMicActive(false);
      stopRecognition();
    } else {
      // Clicking mic while agent speaks triggers immediate barge-in.
      stopSpeaking();
      isMicActiveRef.current = true;
      setIsMicActive(true);
      startRecognition();
    }
  }, [
    supportsSpeechRecognition,
    stopRecognition,
    stopSpeaking,
    startRecognition,
  ]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      if (next) {
        stopSpeaking();
        if (isActiveRef.current && isMicActiveRef.current) {
          startRecognition();
        }
      }
      return next;
    });
  }, [stopSpeaking, startRecognition]);

  // Speak new assistant messages and action thoughts in real time.
  useEffect(() => {
    if (!isActive) return;

    for (const event of events) {
      if (!("id" in event)) continue;
      const eventId = String(event.id);
      if (seenEventIdsRef.current.has(eventId)) continue;
      seenEventIdsRef.current.add(eventId);

      const text = extractSpeakableEventText(event);
      if (text) {
        speak(text);
      }
    }
  }, [isActive, events, speak]);

  // Speak resolved side-channel (/btw / ask_agent) explanations in real time.
  useEffect(() => {
    if (!isActive || !btwEntries) return;

    for (const entry of btwEntries) {
      if (entry.status !== "done" || !entry.response) continue;
      if (seenBtwIdsRef.current.has(entry.id)) continue;
      seenBtwIdsRef.current.add(entry.id);
      speak(entry.response);
    }
  }, [isActive, btwEntries, speak]);

  // Clean up on unmount or conversation change.
  useEffect(() => () => stopSession(), [conversationId, stopSession]);

  let phase: LivePairPhase = "idle";
  if (isActive) {
    if (isSpeaking) phase = "speaking";
    else if (curAgentState === AgentState.RUNNING) phase = "thinking";
    else if (isMicActive) phase = "listening";
  }

  return {
    isActive,
    phase,
    isMuted,
    isMicActive,
    isSpeaking,
    interimTranscript,
    lastSpokenPreview,
    supportsSpeechRecognition,
    supportsSpeechSynthesis,
    toggleActive,
    toggleMic,
    toggleMute,
    stopSpeaking,
    stopSession,
  };
}
