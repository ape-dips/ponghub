import { describe, expect, it } from "vitest";
import { downsample, encodeWav, isMuted, rms } from "@/lib/voice/wav";

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.slice(start, start + length));

describe("encodeWav", () => {
  it("writes a 16 kHz 16-bit mono PCM header and the clipped samples", () => {
    const bytes = encodeWav(new Float32Array([0, 1, -1, 2, -0.5]));
    const view = new DataView(bytes.buffer);
    expect(bytes.length).toBe(44 + 10);
    expect(ascii(bytes, 0, 4)).toBe("RIFF");
    expect(view.getUint32(4, true)).toBe(36 + 10);
    expect(ascii(bytes, 8, 8)).toBe("WAVEfmt ");
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint32(28, true)).toBe(32_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(ascii(bytes, 36, 4)).toBe("data");
    expect(view.getUint32(40, true)).toBe(10);
    expect([0, 1, 2, 3, 4].map((i) => view.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 32767, -16384]);
  });
});

describe("downsample", () => {
  it("averages each block down to the target rate", () => {
    expect(Array.from(downsample(new Float32Array([1, 3, 5, 7, 5, 0]), 48_000, 16_000))).toEqual([3, 4]);
  });

  it("leaves audio at or below the target rate alone", () => {
    const samples = new Float32Array([0.1, 0.2]);
    expect(downsample(samples, 16_000)).toBe(samples);
  });

  it("handles a rate that isn't a whole multiple", () => {
    expect(downsample(new Float32Array(44_100), 44_100).length).toBe(16_000);
  });
});

describe("rms", () => {
  it("is the root mean square, 0 for silence", () => {
    expect(rms(new Float32Array([0.5, -0.5]))).toBe(0.5);
    expect(rms(new Float32Array([3, 4, 0, 0]))).toBe(2.5);
    expect(rms(new Float32Array())).toBe(0);
  });
});

describe("isMuted", () => {
  it("is true when every sample is next to 0, as a muted or blocked microphone sends", () => {
    expect(isMuted(new Float32Array(16_000))).toBe(true);
    expect(isMuted(new Float32Array())).toBe(true);
    // A quiet room still has a little noise in it.
    const room = new Float32Array(16_000);
    room[8_000] = 0.002;
    expect(isMuted(room)).toBe(false);
    // Some muted microphones send a faint hiss that rounds to silence in a 16-bit WAV.
    expect(isMuted(new Float32Array(16_000).fill(0.00001))).toBe(true);
  });
});
