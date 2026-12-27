import { useCallback, useRef, useState } from "react";
import { CustomChatInput } from "./custom-chat-input";
import { useBtwInterceptor } from "#/hooks/chat/use-btw-interceptor";
import { useGoalInterceptor } from "#/hooks/chat/use-goal-interceptor";
import { useModelInterceptor } from "#/hooks/chat/use-model-interceptor";
import { usePlanModeInterceptor } from "#/hooks/chat/use-plan-mode-interceptor";
import { useChatAttachmentUpload } from "#/hooks/chat/use-chat-attachment-upload";
import {
  useGeminiLiveVoice,
  type GeminiVoiceName,
} from "#/hooks/chat/use-gemini-live-voice";
import { AgentState } from "#/types/agent-state";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useOptionalConversationId } from "#/hooks/use-conversation-id";
import { GitControlBar } from "./git-control-bar";
import { LivePairToggleButton } from "./live-pair-bar";
import { LiveVoiceModal } from "./live-voice-modal";
import { useConversationStore } from "#/stores/conversation-store";
import { useAgentState } from "#/hooks/use-agent-state";
import { useSubConversationTaskPolling } from "#/hooks/query/use-sub-conversation-task-polling";
import { partitionImagesForUpload } from "#/components/features/chat/utils/chat-input.utils";
import { isTaskPolling } from "#/utils/utils";
import { setConversationState } from "#/utils/conversation-local-storage";

interface InteractiveChatBoxProps {
  onSubmit: (message: string, images: File[], files: File[]) => void;
  disabled?: boolean;
  hasStartedConversation?: boolean;
  showGitControlBar?: boolean;
  placeholder?: string;
  /** Whether the composer saves and restores a draft; see CustomChatInput. */
  persistDraft?: boolean;
}

export function InteractiveChatBox({
  onSubmit,
  disabled = false,
  hasStartedConversation,
  showGitControlBar = true,
  placeholder,
  persistDraft = true,
}: InteractiveChatBoxProps) {
  const {
    images,
    files,
    imagesMarkedUploadAsFile,
    clearAllFiles,
    subConversationTaskId,
  } = useConversationStore();
  const { curAgentState } = useAgentState();
  const { data: conversation } = useActiveConversation();
  const { conversationId: routeConversationId } = useOptionalConversationId();
  const conversationId = routeConversationId ?? conversation?.id ?? null;

  const { taskStatus: subConversationTaskStatus } =
    useSubConversationTaskPolling(
      subConversationTaskId,
      conversation?.id || null,
    );

  const { handleUpload } = useChatAttachmentUpload();

  // Set when a submission reaches the agent rather than a slash-command handler.
  const sentToAgentRef = useRef(false);
  const handleAfterGoal = useBtwInterceptor(conversationId, (message) => {
    sentToAgentRef.current = true;
    const { imagesToEmbed, imagesAsFiles } = partitionImagesForUpload(
      images,
      imagesMarkedUploadAsFile,
    );
    onSubmit(message, imagesToEmbed, [...files, ...imagesAsFiles]);
    clearAllFiles();
  });
  const handleAfterPlanMode = usePlanModeInterceptor(
    conversationId,
    curAgentState,
    handleAfterGoal,
  );
  const handleAfterModel = useGoalInterceptor(
    conversationId,
    handleAfterPlanMode,
  );
  const handleInterceptedSubmit = useModelInterceptor(
    conversationId,
    handleAfterModel,
  );
  const handleSubmit = useCallback(
    (message: string) => {
      sentToAgentRef.current = false;
      handleInterceptedSubmit(message);
      // A sent message's saved draft is cleared when the agent echoes it back.
      // A command handled here (such as /model) is never echoed, so clear its
      // draft now, or the cleared composer would restore it on return.
      if (!sentToAgentRef.current && persistDraft && routeConversationId) {
        setConversationState(routeConversationId, { draftMessage: null });
      }
    },
    [handleInterceptedSubmit, persistDraft, routeConversationId],
  );

  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const liveVoice = useGeminiLiveVoice({
    conversationId,
    onSendMessage: handleSubmit,
  });

  const handleOpenLiveVoice = useCallback(() => {
    setIsVoiceModalOpen(true);
    void liveVoice.connect();
  }, [liveVoice]);

  const handleCloseLiveVoice = useCallback(() => {
    liveVoice.disconnect();
    setIsVoiceModalOpen(false);
  }, [liveVoice]);

  const handleVoiceChange = useCallback(
    (nextVoice: GeminiVoiceName) => {
      liveVoice.setVoiceName(nextVoice);
      if (isVoiceModalOpen) {
        void liveVoice.connect(nextVoice);
      }
    },
    [liveVoice, isVoiceModalOpen],
  );

  const handleSuggestionsClick = (suggestion: string) => {
    handleSubmit(suggestion);
  };

  const isDisabled =
    disabled ||
    curAgentState === AgentState.AWAITING_USER_CONFIRMATION ||
    isTaskPolling(subConversationTaskStatus);

  return (
    <div data-testid="interactive-chat-box">
      <CustomChatInput
        disabled={isDisabled}
        isNewConversationPending={disabled}
        hasStartedConversation={hasStartedConversation}
        placeholder={placeholder}
        persistDraft={persistDraft}
        onSubmit={handleSubmit}
        onFilesPaste={handleUpload}
      />
      {showGitControlBar ? (
        <div
          className="mt-3 pb-3 flex items-center justify-between gap-2"
          data-testid="chat-git-control-bar"
        >
          <div className="min-w-0 flex-1">
            <GitControlBar onSuggestionsClick={handleSuggestionsClick} />
          </div>
          {conversationId ? (
            <LivePairToggleButton
              isActive={isVoiceModalOpen}
              onToggle={
                isVoiceModalOpen ? handleCloseLiveVoice : handleOpenLiveVoice
              }
              disabled={isDisabled}
            />
          ) : null}
        </div>
      ) : null}

      <LiveVoiceModal
        isOpen={isVoiceModalOpen}
        status={liveVoice.status}
        voiceName={liveVoice.voiceName}
        isMicMuted={liveVoice.isMicMuted}
        audioLevel={liveVoice.audioLevel}
        errorMessage={liveVoice.errorMessage}
        toolActivity={liveVoice.toolActivity}
        transcripts={liveVoice.transcripts}
        onVoiceChange={handleVoiceChange}
        onToggleMicMute={liveVoice.toggleMicMute}
        onSendText={liveVoice.sendTextTurn}
        onRetry={() => void liveVoice.connect()}
        onClose={handleCloseLiveVoice}
      />
    </div>
  );
}
