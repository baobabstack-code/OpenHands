import { useCallback, useEffect, useRef, useState } from "react";
import { getAgentServerClientOptions } from "#/api/agent-server-client-options";
import { askAgent } from "#/hooks/mutation/conversation-mutation-utils";

export type GeminiVoiceName = "Aoede" | "Puck" | "Kore" | "Charon" | "Fenrir";

export const GEMINI_VOICE_OPTIONS: GeminiVoiceName[] = [
  "Aoede",
  "Puck",
  "Kore",
  "Charon",
  "Fenrir",
];

export type GeminiLiveStatus =
  "idle" | "connecting" | "listening" | "speaking" | "tool_busy" | "error";

export interface LiveTranscriptItem {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
}

const TARGET_INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const DEFAULT_LIVE_MODEL = "gemini-live-1";

const CONVERSATIONAL_SYSTEM_INSTRUCTION = `You are a friendly, sharp senior software engineer having a real-time spoken voice conversation with a developer in OpenHands.
Talk like a real human collaborator — warm, natural, concise (1 to 3 short sentences per turn unless they ask for a deeper walkthrough).
Never read raw code syntax, markdown formatting, or bullet lists out loud.
If the developer asks about their repository, files, errors, or what the coding agent is doing, call ask_coding_agent to check and then explain it conversationally.
If the developer asks you to build, edit, fix, or run something in the codebase, call instruct_coding_agent with a clear task and confirm verbally.`;

/**
 * Downsamples Float32 PCM audio to 16 kHz Int16 PCM and returns base64.
 */
export function downsampleToPcm16Base64(
  input: Float32Array,
  inputSampleRate: number,
): string {
  const ratio = inputSampleRate / TARGET_INPUT_SAMPLE_RATE;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const pcm16 = new Int16Array(outputLength);

  for (let i = 0; i < outputLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += input[j];
      count += 1;
    }
    const sample = count > 0 ? sum / count : (input[start] ?? 0);
    const clamped = Math.max(-1, Math.min(1, sample));
    pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }

  const bytes = new Uint8Array(pcm16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Decodes base64 16-bit little-endian PCM into Float32 samples for Web Audio playback.
 */
export function decodePcm16Base64(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(byteLength / 2);
  const floats = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    floats[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return floats;
}

function buildLiveVoiceWsUrl(): string {
  let apiKey: string | undefined;
  try {
    const opts = getAgentServerClientOptions();
    apiKey = opts.apiKey;
  } catch {
    // Fallback to window origin without explicit backend options.
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const url = new URL(`${protocol}//${window.location.host}/api/live-voice`);
  if (apiKey) {
    url.searchParams.set("session_api_key", apiKey);
  }
  return url.toString();
}

export interface UseGeminiLiveVoiceOptions {
  conversationId: string | null | undefined;
  onSendMessage: (message: string) => void;
}

export function useGeminiLiveVoice({
  conversationId,
  onSendMessage,
}: UseGeminiLiveVoiceOptions) {
  const [status, setStatus] = useState<GeminiLiveStatus>("idle");
  const [voiceName, setVoiceName] = useState<GeminiVoiceName>("Aoede");
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toolActivity, setToolActivity] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<LiveTranscriptItem[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextPlayTimeRef = useRef(0);
  const isMicMutedRef = useRef(false);
  const conversationIdRef = useRef(conversationId);
  const onSendMessageRef = useRef(onSendMessage);

  isMicMutedRef.current = isMicMuted;
  conversationIdRef.current = conversationId;
  onSendMessageRef.current = onSendMessage;

  const stopPlayback = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // Ignore already-stopped source.
      }
    }
    activeSourcesRef.current.clear();
    if (playbackCtxRef.current) {
      nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
    }
  }, []);

  const appendTranscript = useCallback(
    (role: LiveTranscriptItem["role"], chunk: string) => {
      const cleaned = chunk.trim();
      if (!cleaned) return;
      setTranscripts((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === role) {
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...last,
            text: `${last.text} ${cleaned}`.trim(),
          };
          return updated.slice(-12);
        }
        return [
          ...prev.slice(-11),
          { id: `${Date.now()}-${Math.random()}`, role, text: cleaned },
        ];
      });
    },
    [],
  );

  const playPcmChunk = useCallback((base64Pcm: string) => {
    const ctx = playbackCtxRef.current;
    if (!ctx) return;

    const samples = decodePcm16Base64(base64Pcm);
    if (samples.length === 0) return;

    // Compute rough RMS for orb animation while Gemini is speaking.
    let sumSq = 0;
    for (let i = 0; i < samples.length; i += 8) {
      sumSq += samples[i] * samples[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, samples.length / 8));
    setAudioLevel(Math.min(1, rms * 4));

    const buffer = ctx.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(new Float32Array(samples), 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, nextPlayTimeRef.current);
    nextPlayTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    setStatus("speaking");

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setAudioLevel(0);
        setStatus((curr) => (curr === "speaking" ? "listening" : curr));
      }
    };

    source.start(startAt);
  }, []);

  const disconnect = useCallback(() => {
    stopPlayback();

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }

    if (captureCtxRef.current) {
      void captureCtxRef.current.close().catch(() => {});
      captureCtxRef.current = null;
    }

    if (playbackCtxRef.current) {
      void playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close(1000);
      } catch {
        // Ignore
      }
    }

    setAudioLevel(0);
    setToolActivity(null);
    setStatus("idle");
  }, [stopPlayback]);

  const handleToolCalls = useCallback(
    async (
      ws: WebSocket,
      calls: Array<{
        id: string;
        name: string;
        args?: Record<string, unknown>;
      }>,
    ) => {
      setStatus("tool_busy");
      const responses: Array<{
        id: string;
        name: string;
        response: Record<string, unknown>;
      }> = [];

      for (const call of calls) {
        if (call.name === "ask_coding_agent") {
          const question = String(call.args?.question ?? "").trim();
          setToolActivity("Checking with coding agent…");
          const convId = conversationIdRef.current;
          if (!convId || !question) {
            responses.push({
              id: call.id,
              name: call.name,
              response: {
                result: "No active coding conversation is open right now.",
              },
            });
          } else {
            try {
              const { response } = await askAgent(convId, question);
              responses.push({
                id: call.id,
                name: call.name,
                response: { result: response },
              });
            } catch (err) {
              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  error:
                    err instanceof Error
                      ? err.message
                      : "Failed to query coding agent",
                },
              });
            }
          }
        } else if (call.name === "instruct_coding_agent") {
          const task = String(call.args?.task ?? "").trim();
          setToolActivity("Sending task to coding agent…");
          if (task) {
            onSendMessageRef.current(task);
            appendTranscript("system", `Sent to coding agent: ${task}`);
            responses.push({
              id: call.id,
              name: call.name,
              response: {
                result:
                  "Task has been sent to the OpenHands coding agent and is now running.",
              },
            });
          } else {
            responses.push({
              id: call.id,
              name: call.name,
              response: { error: "Empty task" },
            });
          }
        }
      }

      setToolActivity(null);
      setStatus("listening");
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({ toolResponse: { functionResponses: responses } }),
        );
      }
    },
    [appendTranscript],
  );

  const startMicCapture = useCallback(async (ws: WebSocket) => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    streamRef.current = stream;

    const captureCtx = new AudioContext();
    captureCtxRef.current = captureCtx;

    const source = captureCtx.createMediaStreamSource(stream);
    const processor = captureCtx.createScriptProcessor(4096, 1, 1);
    processorRef.current = processor;

    processor.onaudioprocess = (event) => {
      if (isMicMutedRef.current || ws.readyState !== WebSocket.OPEN) return;
      const input = event.inputBuffer.getChannelData(0);

      // Update live orb level from mic when agent isn't speaking.
      if (activeSourcesRef.current.size === 0) {
        let sumSq = 0;
        for (let i = 0; i < input.length; i += 8) {
          sumSq += input[i] * input[i];
        }
        const rms = Math.sqrt(sumSq / Math.max(1, input.length / 8));
        setAudioLevel(Math.min(1, rms * 5));
      }

      const base64 = downsampleToPcm16Base64(input, captureCtx.sampleRate);
      ws.send(
        JSON.stringify({
          realtimeInput: {
            audio: {
              mimeType: `audio/pcm;rate=${TARGET_INPUT_SAMPLE_RATE}`,
              data: base64,
            },
          },
        }),
      );
    };

    source.connect(processor);
    processor.connect(captureCtx.destination);
  }, []);

  const connect = useCallback(
    async (selectedVoice?: GeminiVoiceName) => {
      disconnect();
      setErrorMessage(null);
      setTranscripts([]);
      setStatus("connecting");

      const activeVoice = selectedVoice ?? voiceName;

      try {
        // Create playback context inside the user gesture for autoplay unlock.
        const playbackCtx = new AudioContext({
          sampleRate: OUTPUT_SAMPLE_RATE,
        });
        playbackCtxRef.current = playbackCtx;
        nextPlayTimeRef.current = playbackCtx.currentTime;

        const ws = new WebSocket(buildLiveVoiceWsUrl());
        wsRef.current = ws;

        ws.onopen = () => {
          const setupPayload = {
            setup: {
              model: `models/${DEFAULT_LIVE_MODEL}`,
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: {
                      voiceName: activeVoice,
                    },
                  },
                },
              },
              systemInstruction: {
                parts: [{ text: CONVERSATIONAL_SYSTEM_INSTRUCTION }],
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              tools: [
                {
                  functionDeclarations: [
                    {
                      name: "ask_coding_agent",
                      description:
                        "Ask the OpenHands coding agent about the current repository, code, errors, or ongoing work so you can explain it conversationally.",
                      parameters: {
                        type: "OBJECT",
                        properties: {
                          question: {
                            type: "STRING",
                            description: "The question to ask the coding agent",
                          },
                        },
                        required: ["question"],
                      },
                    },
                    {
                      name: "instruct_coding_agent",
                      description:
                        "Send a coding task to the OpenHands coding agent when the developer asks to build, edit, fix, or run something.",
                      parameters: {
                        type: "OBJECT",
                        properties: {
                          task: {
                            type: "STRING",
                            description:
                              "Clear coding instruction for the OpenHands agent",
                          },
                        },
                        required: ["task"],
                      },
                    },
                  ],
                },
              ],
            },
          };
          ws.send(JSON.stringify(setupPayload));
        };

        ws.onmessage = async (event) => {
          let payload: Record<string, unknown>;
          try {
            const raw =
              typeof event.data === "string"
                ? event.data
                : await (event.data as Blob).text();
            payload = JSON.parse(raw) as Record<string, unknown>;
          } catch {
            return;
          }

          if ("setupComplete" in payload) {
            setStatus("listening");
            try {
              await startMicCapture(ws);
              // Kick off a natural opening greeting right away.
              ws.send(
                JSON.stringify({
                  clientContent: {
                    turns: [
                      {
                        role: "user",
                        parts: [
                          {
                            text: "Say a short, warm one-sentence hello and ask what we're working on today.",
                          },
                        ],
                      },
                    ],
                    turnComplete: true,
                  },
                }),
              );
            } catch (micErr) {
              setErrorMessage(
                micErr instanceof Error
                  ? micErr.message
                  : "Microphone access was denied.",
              );
              setStatus("error");
            }
            return;
          }

          const toolCall = payload.toolCall as
            | {
                functionCalls?: Array<{
                  id: string;
                  name: string;
                  args?: Record<string, unknown>;
                }>;
              }
            | undefined;
          if (toolCall?.functionCalls?.length) {
            void handleToolCalls(ws, toolCall.functionCalls);
          }

          const serverContent = payload.serverContent as
            | {
                interrupted?: boolean;
                inputTranscription?: { text?: string };
                outputTranscription?: { text?: string };
                modelTurn?: {
                  parts?: Array<{
                    inlineData?: { mimeType?: string; data?: string };
                  }>;
                };
              }
            | undefined;

          if (serverContent?.interrupted) {
            stopPlayback();
            setStatus("listening");
          }

          if (serverContent?.inputTranscription?.text) {
            appendTranscript("user", serverContent.inputTranscription.text);
          }

          if (serverContent?.outputTranscription?.text) {
            appendTranscript(
              "assistant",
              serverContent.outputTranscription.text,
            );
          }

          const parts = serverContent?.modelTurn?.parts;
          if (Array.isArray(parts)) {
            for (const part of parts) {
              if (
                part.inlineData?.data &&
                part.inlineData.mimeType?.startsWith("audio/pcm")
              ) {
                playPcmChunk(part.inlineData.data);
              }
            }
          }
        };

        ws.onerror = () => {
          setErrorMessage("Could not connect to Gemini Live voice service.");
          setStatus("error");
        };

        ws.onclose = (ev) => {
          if (wsRef.current === ws) {
            if (ev.code !== 1000 && ev.reason) {
              setErrorMessage(ev.reason);
              setStatus("error");
            } else {
              disconnect();
            }
          }
        };
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Failed to start Gemini Live voice session.",
        );
        setStatus("error");
      }
    },
    [
      voiceName,
      disconnect,
      startMicCapture,
      handleToolCalls,
      stopPlayback,
      appendTranscript,
      playPcmChunk,
    ],
  );

  const sendTextTurn = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      const ws = wsRef.current;
      if (!trimmed || ws?.readyState !== WebSocket.OPEN) return;
      stopPlayback();
      appendTranscript("user", trimmed);
      ws.send(
        JSON.stringify({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: trimmed }] }],
            turnComplete: true,
          },
        }),
      );
    },
    [stopPlayback, appendTranscript],
  );

  const toggleMicMute = useCallback(() => {
    setIsMicMuted((prev) => {
      const next = !prev;
      isMicMutedRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => () => disconnect(), [disconnect]);

  return {
    status,
    voiceName,
    setVoiceName,
    isMicMuted,
    audioLevel,
    errorMessage,
    toolActivity,
    transcripts,
    connect,
    disconnect,
    toggleMicMute,
    sendTextTurn,
    stopPlayback,
  };
}
