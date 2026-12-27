import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  formatForSpeech,
  wrapLivePairPrompt,
  useLivePairSession,
} from "#/hooks/chat/use-live-pair-session";
import { AgentState } from "#/types/agent-state";
import { useEventStore } from "#/stores/use-event-store";
import { useBtwStore } from "#/stores/btw-store";
import { askAgent } from "#/hooks/mutation/conversation-mutation-utils";

vi.mock("#/hooks/mutation/conversation-mutation-utils", () => ({
  askAgent: vi.fn(),
}));

class FakeSpeechSynthesisUtterance {
  text: string;
  rate = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

class FakeSpeechRecognition {
  static lastInstance: FakeSpeechRecognition | null = null;
  continuous = false;
  interimResults = false;
  lang = "en-US";
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    FakeSpeechRecognition.lastInstance = this;
  }
}

describe("Live Pair helpers", () => {
  it("cleans markdown and code blocks for natural TTS narration", () => {
    const raw =
      "## Plan\n- Update `auth.ts`\n```ts\nconst x = 1;\n```\nSee [docs](https://example.com).";
    expect(formatForSpeech(raw)).toBe(
      "Plan Update auth.ts I updated the code in the chat. See docs.",
    );
  });

  it("wraps normal messages with live pair guidance but leaves slash commands untouched", () => {
    expect(wrapLivePairPrompt("Explain this module")).toContain(
      "[Live Pair Mode:",
    );
    expect(wrapLivePairPrompt("/btw what is running?")).toBe(
      "/btw what is running?",
    );
  });
});

describe("useLivePairSession", () => {
  const speakMock = vi.fn();
  const cancelMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    FakeSpeechRecognition.lastInstance = null;
    useEventStore.setState({ events: [] });
    useBtwStore.setState({ entriesByConversation: {} });

    vi.stubGlobal("SpeechSynthesisUtterance", FakeSpeechSynthesisUtterance);
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak: speakMock,
        cancel: cancelMock,
        speaking: false,
      },
    });
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: FakeSpeechRecognition,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("speaks new assistant messages while active without re-reading prior history", () => {
    // Arrange: seed a historical event before toggling Live Pair ON.
    useEventStore.setState({
      events: [
        {
          id: "old-1",
          timestamp: "2026-12-27T00:00:00Z",
          source: "agent",
          llm_message: {
            role: "assistant",
            content: [{ type: "text", text: "Old message" }],
          },
          activated_skills: [],
          extended_content: [],
        } as never,
      ],
    });

    const onSendMessage = vi.fn();
    const { result } = renderHook(() =>
      useLivePairSession({
        conversationId: "conv-1",
        curAgentState: AgentState.AWAITING_USER_INPUT,
        onSendMessage,
      }),
    );

    // Act: activate Live Pair.
    act(() => {
      result.current.toggleActive();
    });
    expect(result.current.isActive).toBe(true);
    expect(speakMock).not.toHaveBeenCalled();

    // Act: push a new assistant message event.
    act(() => {
      useEventStore.setState((s) => ({
        events: [
          ...s.events,
          {
            id: "new-2",
            timestamp: "2026-12-27T00:00:05Z",
            source: "agent",
            llm_message: {
              role: "assistant",
              content: [{ type: "text", text: "I updated the login handler." }],
            },
            activated_skills: [],
            extended_content: [],
          } as never,
        ],
      }));
    });

    // Assert: only the new message is spoken.
    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(speakMock.mock.calls[0][0].text).toBe(
      "I updated the login handler.",
    );
  });

  it("routes spoken questions via ask_agent side-channel when agent is RUNNING", async () => {
    vi.mocked(askAgent).mockResolvedValue({
      response: "Currently running unit tests.",
    });
    const onSendMessage = vi.fn();

    const { result } = renderHook(() =>
      useLivePairSession({
        conversationId: "conv-1",
        curAgentState: AgentState.RUNNING,
        onSendMessage,
      }),
    );

    act(() => {
      result.current.toggleActive();
    });

    const rec = FakeSpeechRecognition.lastInstance;
    expect(rec).not.toBeNull();

    // Act: simulate developer asking a question while the agent is busy.
    await act(async () => {
      rec?.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: true, 0: { transcript: "What are you doing?" } }],
      });
    });

    // Assert: routed to askAgent instead of blocking main conversation.
    expect(askAgent).toHaveBeenCalledWith("conv-1", "What are you doing?");
    expect(onSendMessage).not.toHaveBeenCalled();
  });
});
