import {
  AudioLines,
  Mic,
  MicOff,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import type { LivePairPhase } from "#/hooks/chat/use-live-pair-session";
import { cn } from "#/utils/utils";

export interface LivePairToggleButtonProps {
  isActive: boolean;
  onToggle: () => void;
  disabled?: boolean;
}

export function LivePairToggleButton({
  isActive,
  onToggle,
  disabled = false,
}: LivePairToggleButtonProps) {
  const { t } = useTranslation("openhands");

  return (
    <button
      type="button"
      data-testid="live-pair-toggle-button"
      aria-pressed={isActive}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        "group flex flex-row items-center gap-1.5 px-2.5 py-1 rounded-pill shrink-0 text-sm leading-5 transition-colors",
        "border",
        isActive
          ? "border-primary bg-primary/15 text-contrast"
          : "border-border-input bg-transparent text-contrast dark:border-git-control",
        disabled
          ? "cursor-not-allowed opacity-50"
          : "cursor-pointer hover:border-muted dark:hover:border-border-subtle",
      )}
    >
      <AudioLines
        className={cn("w-3.5 h-3.5 shrink-0", isActive && "animate-pulse")}
        aria-hidden
      />
      <span className="font-normal whitespace-nowrap">
        {t(I18nKey.LIVE_PAIR$TOGGLE)}
      </span>
      {isActive && (
        <span
          className="w-1.5 h-1.5 rounded-full bg-status-success animate-pulse"
          aria-hidden
        />
      )}
    </button>
  );
}

export interface LivePairStatusBarProps {
  phase: LivePairPhase;
  isMicActive: boolean;
  isMuted: boolean;
  isSpeaking: boolean;
  interimTranscript: string;
  lastSpokenPreview: string;
  supportsSpeechRecognition: boolean;
  supportsSpeechSynthesis: boolean;
  onToggleMic: () => void;
  onToggleMute: () => void;
  onStopSpeaking: () => void;
  onEndSession: () => void;
}

export function LivePairStatusBar({
  phase,
  isMicActive,
  isMuted,
  isSpeaking,
  interimTranscript,
  lastSpokenPreview,
  supportsSpeechRecognition,
  supportsSpeechSynthesis,
  onToggleMic,
  onToggleMute,
  onStopSpeaking,
  onEndSession,
}: LivePairStatusBarProps) {
  const { t } = useTranslation("openhands");

  let phaseLabel = t(I18nKey.LIVE_PAIR$ACTIVE_LABEL);
  let dotClass = "bg-status-success";
  if (phase === "listening") {
    phaseLabel = t(I18nKey.LIVE_PAIR$LISTENING);
    dotClass = "bg-status-success animate-pulse";
  } else if (phase === "thinking") {
    phaseLabel = t(I18nKey.LIVE_PAIR$THINKING);
    dotClass = "bg-status-warning animate-pulse";
  } else if (phase === "speaking") {
    phaseLabel = t(I18nKey.LIVE_PAIR$SPEAKING);
    dotClass = "bg-primary animate-pulse";
  }

  const subtitle = interimTranscript || (isSpeaking ? lastSpokenPreview : "");

  return (
    <div
      data-testid="live-pair-status-bar"
      className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-primary/40 bg-base-secondary/80 px-3 py-2 text-xs text-contrast"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className={cn("h-2 w-2 shrink-0 rounded-full", dotClass)} />
        <div className="min-w-0 flex-1">
          <div className="font-medium leading-4 truncate">{phaseLabel}</div>
          {subtitle ? (
            <div
              data-testid="live-pair-subtitle"
              className="mt-0.5 truncate text-text-secondary"
            >
              {subtitle}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {isSpeaking && (
          <button
            type="button"
            data-testid="live-pair-stop-speaking"
            onClick={onStopSpeaking}
            aria-label={t(I18nKey.LIVE_PAIR$STOP_SPEAKING)}
            title={t(I18nKey.LIVE_PAIR$STOP_SPEAKING)}
            className="rounded-md p-1.5 text-contrast hover:bg-tertiary cursor-pointer"
          >
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
          </button>
        )}

        {supportsSpeechRecognition && (
          <button
            type="button"
            data-testid="live-pair-mic-button"
            onClick={onToggleMic}
            aria-label={t(
              isMicActive
                ? I18nKey.LIVE_PAIR$MIC_ON
                : I18nKey.LIVE_PAIR$MIC_OFF,
            )}
            title={t(
              isMicActive
                ? I18nKey.LIVE_PAIR$MIC_ON
                : I18nKey.LIVE_PAIR$MIC_OFF,
            )}
            className={cn(
              "rounded-md p-1.5 hover:bg-tertiary cursor-pointer",
              isMicActive ? "text-status-success" : "text-text-secondary",
            )}
          >
            {isMicActive ? (
              <Mic className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <MicOff className="h-3.5 w-3.5" aria-hidden />
            )}
          </button>
        )}

        {supportsSpeechSynthesis && (
          <button
            type="button"
            data-testid="live-pair-mute-button"
            onClick={onToggleMute}
            aria-label={t(
              isMuted
                ? I18nKey.LIVE_PAIR$AUDIO_OFF
                : I18nKey.LIVE_PAIR$AUDIO_ON,
            )}
            title={t(
              isMuted
                ? I18nKey.LIVE_PAIR$AUDIO_OFF
                : I18nKey.LIVE_PAIR$AUDIO_ON,
            )}
            className={cn(
              "rounded-md p-1.5 hover:bg-tertiary cursor-pointer",
              isMuted ? "text-text-secondary" : "text-contrast",
            )}
          >
            {isMuted ? (
              <VolumeX className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden />
            )}
          </button>
        )}

        <button
          type="button"
          data-testid="live-pair-end-button"
          onClick={onEndSession}
          aria-label={t(I18nKey.LIVE_PAIR$END_SESSION)}
          title={t(I18nKey.LIVE_PAIR$END_SESSION)}
          className="rounded-md p-1.5 text-text-secondary hover:bg-tertiary hover:text-contrast cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
