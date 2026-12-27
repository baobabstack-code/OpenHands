import { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import {
  GEMINI_VOICE_OPTIONS,
  type GeminiLiveStatus,
  type GeminiVoiceName,
  type LiveTranscriptItem,
} from "#/hooks/chat/use-gemini-live-voice";
import { cn } from "#/utils/utils";

export interface LiveVoiceModalProps {
  isOpen: boolean;
  status: GeminiLiveStatus;
  voiceName: GeminiVoiceName;
  isMicMuted: boolean;
  audioLevel: number;
  errorMessage: string | null;
  toolActivity: string | null;
  transcripts: LiveTranscriptItem[];
  onVoiceChange: (voice: GeminiVoiceName) => void;
  onToggleMicMute: () => void;
  onSendText: (text: string) => void;
  onRetry: () => void;
  onClose: () => void;
}

export function LiveVoiceModal({
  isOpen,
  status,
  voiceName,
  isMicMuted,
  audioLevel,
  errorMessage,
  toolActivity,
  transcripts,
  onVoiceChange,
  onToggleMicMute,
  onSendText,
  onRetry,
  onClose,
}: LiveVoiceModalProps) {
  const { t } = useTranslation("openhands");
  const [draft, setDraft] = useState("");
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcripts]);

  if (!isOpen) return null;

  const isLoud = audioLevel > 0.12;

  let statusLabel = t(I18nKey.LIVE_PAIR$ACTIVE_LABEL);
  if (status === "connecting") {
    statusLabel = t(I18nKey.LIVE_PAIR$THINKING);
  } else if (status === "listening") {
    statusLabel = isMicMuted
      ? t(I18nKey.LIVE_PAIR$MIC_OFF)
      : t(I18nKey.LIVE_PAIR$LISTENING);
  } else if (status === "speaking") {
    statusLabel = t(I18nKey.LIVE_PAIR$SPEAKING);
  } else if (status === "tool_busy") {
    statusLabel = toolActivity || t(I18nKey.LIVE_PAIR$THINKING);
  } else if (status === "error") {
    statusLabel = t(I18nKey.LIVE_PAIR$VOICE_ERROR);
  }

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendText(draft);
    setDraft("");
  };

  return (
    <div
      data-testid="live-voice-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
    >
      <div className="relative flex w-full max-w-lg flex-col items-center gap-6 rounded-2xl border border-border bg-background p-6 shadow-2xl">
        {/* Header */}
        <div className="flex w-full items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium text-contrast">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden />
            <span>{t(I18nKey.LIVE_PAIR$VOICE_TITLE)}</span>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-text-secondary">
              <Volume2 className="h-3.5 w-3.5" aria-hidden />
              <select
                data-testid="live-voice-select"
                value={voiceName}
                onChange={(e) =>
                  onVoiceChange(e.target.value as GeminiVoiceName)
                }
                className="rounded-md border border-border-input bg-base-secondary px-2 py-1 text-xs text-contrast focus:outline-none"
              >
                {GEMINI_VOICE_OPTIONS.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={onClose}
              aria-label={t(I18nKey.LIVE_PAIR$END_SESSION)}
              className="rounded-md p-1 text-text-secondary hover:bg-tertiary hover:text-contrast cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>

        {/* Glowing audio-reactive orb */}
        <div className="relative flex h-40 w-40 items-center justify-center">
          <div
            className={cn(
              "absolute inset-0 rounded-full blur-2xl transition-transform duration-150",
              isLoud ? "scale-125" : "scale-100",
              status === "speaking" || status === "tool_busy"
                ? "bg-primary/40"
                : status === "error"
                  ? "bg-danger/40"
                  : "bg-status-success/35",
            )}
          />
          <div
            className={cn(
              "relative flex h-28 w-28 items-center justify-center rounded-full border-2 transition-transform duration-150",
              isLoud ? "scale-110" : "scale-100",
              status === "speaking" || status === "tool_busy"
                ? "border-primary bg-primary/20"
                : status === "error"
                  ? "border-danger bg-danger/20"
                  : "border-status-success bg-status-success/15",
            )}
          >
            <Sparkles
              className={cn(
                "h-10 w-10 text-contrast",
                (status === "connecting" || status === "tool_busy") &&
                  "animate-spin",
              )}
              aria-hidden
            />
          </div>
        </div>

        {/* Status label */}
        <div className="text-center">
          <p className="text-sm font-medium text-contrast">{statusLabel}</p>
          {errorMessage && (
            <div className="mt-2 flex flex-col items-center gap-2">
              <p className="text-xs text-danger">{errorMessage}</p>
              <button
                type="button"
                onClick={onRetry}
                className="rounded-lg border border-border-input bg-base-secondary px-3 py-1 text-xs text-contrast hover:bg-tertiary cursor-pointer"
              >
                {t(I18nKey.LIVE_PAIR$RECONNECT)}
              </button>
            </div>
          )}
        </div>

        {/* Live captions */}
        {transcripts.length > 0 && (
          <div className="max-h-36 w-full overflow-y-auto rounded-xl border border-border bg-base-secondary/70 p-3 text-xs space-y-1.5">
            {transcripts.map((item) => (
              <div
                key={item.id}
                className={cn(
                  "leading-relaxed",
                  item.role === "user"
                    ? "text-text-secondary"
                    : item.role === "system"
                      ? "text-primary italic"
                      : "text-contrast",
                )}
              >
                <span className="font-semibold mr-1">
                  {item.role === "user"
                    ? t(I18nKey.LIVE_PAIR$SPEAKER_YOU)
                    : item.role === "system"
                      ? t(I18nKey.LIVE_PAIR$SPEAKER_AGENT)
                      : t(I18nKey.LIVE_PAIR$SPEAKER_GEMINI)}
                </span>
                {item.text}
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>
        )}

        {/* Quick text input during live call */}
        <form
          onSubmit={handleFormSubmit}
          className="flex w-full items-center gap-2"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t(I18nKey.LIVE_PAIR$TYPE_PLACEHOLDER)}
            disabled={status !== "listening" && status !== "speaking"}
            className="flex-1 rounded-lg border border-border-input bg-base-secondary px-3 py-2 text-xs text-contrast placeholder:text-muted focus:outline-none"
          />
          <button
            type="submit"
            disabled={
              !draft.trim() || (status !== "listening" && status !== "speaking")
            }
            aria-label={t(I18nKey.CHAT_INTERFACE$TOOLTIP_SEND_MESSAGE)}
            className="rounded-lg bg-primary p-2 text-background disabled:opacity-40 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" aria-hidden />
          </button>
        </form>

        {/* Call controls */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            data-testid="live-voice-mute-mic"
            onClick={onToggleMicMute}
            aria-label={t(
              isMicMuted ? I18nKey.LIVE_PAIR$MIC_OFF : I18nKey.LIVE_PAIR$MIC_ON,
            )}
            className={cn(
              "flex h-12 w-12 items-center justify-center rounded-full border transition-colors cursor-pointer",
              isMicMuted
                ? "border-border-input bg-base-secondary text-text-secondary"
                : "border-status-success bg-status-success/15 text-status-success",
            )}
          >
            {isMicMuted ? (
              <MicOff className="h-5 w-5" aria-hidden />
            ) : (
              <Mic className="h-5 w-5" aria-hidden />
            )}
          </button>

          <button
            type="button"
            data-testid="live-voice-end-call"
            onClick={onClose}
            aria-label={t(I18nKey.LIVE_PAIR$END_SESSION)}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-danger text-background hover:opacity-90 cursor-pointer"
          >
            <PhoneOff className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
