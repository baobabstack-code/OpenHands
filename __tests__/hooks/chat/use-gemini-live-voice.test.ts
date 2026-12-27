import { describe, it, expect } from "vitest";
import {
  downsampleToPcm16Base64,
  decodePcm16Base64,
} from "#/hooks/chat/use-gemini-live-voice";

describe("Gemini Live PCM16 audio helpers", () => {
  it("downsamples 48kHz float audio to 16kHz PCM16 base64 and round-trips", () => {
    // 480 samples at 48kHz -> 160 samples at 16kHz
    const input = new Float32Array(480);
    for (let i = 0; i < input.length; i += 1) {
      input[i] = 0.5;
    }

    const base64 = downsampleToPcm16Base64(input, 48000);
    const decoded = decodePcm16Base64(base64);

    expect(decoded.length).toBe(160);
    expect(decoded[0]).toBeCloseTo(0.5, 2);
    expect(decoded[decoded.length - 1]).toBeCloseTo(0.5, 2);
  });

  it("clamps out-of-range float samples safely to PCM16 bounds", () => {
    const input = new Float32Array([2.5, -2.5]);
    const base64 = downsampleToPcm16Base64(input, 16000);
    const decoded = decodePcm16Base64(base64);

    expect(decoded.length).toBe(2);
    expect(decoded[0]).toBeCloseTo(1, 2);
    expect(decoded[1]).toBeCloseTo(-1, 2);
  });
});
