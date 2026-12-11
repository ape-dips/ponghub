"use client";

import { useEffect, useRef, useState } from "react";
import { downsample, encodeWav, isMuted, rms, SPEECH_SAMPLE_RATE } from "@/lib/voice/wav";

export type RecorderStatus = "idle" | "starting" | "listening" | "denied" | "unsupported";

export type Recording = {
  /** 16 kHz mono WAV. */
  wav: Blob;
  /** False when nothing louder than the room was heard: no point sending it. */
  heardSpeech: boolean;
  /** The microphone sent nothing at all (muted, or blocked in the system settings). Never counts as speech. */
  muted: boolean;
};

/** Stop this long after the last word: long enough to think of the next score. */
const SILENCE_MS = 2_000;
/** Give up when no one has said anything after this long. */
const NO_SPEECH_MS = 8_000;
/** Room for a batch of matches; 45 s of 16 kHz WAV is about 1.4 MB, under the backend's 2 MB cap. */
const MAX_MS = 45_000;
/** Speech is at least this loud, and clearly louder than the room. */
const MIN_SPEECH_LEVEL = 0.02;
const ROOM_FACTOR = 4;
/** Silence this long says the microphone is muted; a shorter recording may just have caught a pause. */
const MUTED_AFTER_MS = 1_000;
/** Voice for this long counts as speech; a ball's click doesn't. */
const MIN_VOICED_MS = 200;

// Copies each block of microphone samples to the page. Inline, so no separate file has to be served.
const TAP_WORKLET = `class Tap extends AudioWorkletProcessor {
  process(inputs) { const channel = inputs[0] && inputs[0][0]; if (channel) this.port.postMessage(channel.slice(0)); return true; }
}
registerProcessor("ponghub-tap", Tap);`;

type Session = {
  context: AudioContext;
  stream: MediaStream;
  node: AudioWorkletNode;
  chunks: Float32Array[];
  elapsedMs: number;
  voicedMs: number;
  lastVoiceMs: number;
  room: number;
  shownLevelAt: number;
};

function release(session: Session) {
  session.node.port.onmessage = null;
  session.node.disconnect();
  session.stream.getTracks().forEach((track) => track.stop());
  void session.context.close();
}

function merge(chunks: Float32Array[]): Float32Array {
  const out = new Float32Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Push-to-talk recording: start() opens the microphone, and the recording
 * ends by itself after a pause (or on stop()). The microphone is closed
 * between recordings. `level` (0..1) is for showing that it hears you.
 */
export function useVoiceRecorder(onFinish: (recording: Recording) => void) {
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const session = useRef<Session | null>(null);
  const latestOnFinish = useRef(onFinish);
  useEffect(() => {
    latestOnFinish.current = onFinish;
  });
  useEffect(() => () => {
    if (session.current) release(session.current);
    session.current = null;
  }, []);

  /** stopped: the user ended it, so send it even if the level detection heard no speech. */
  const finish = (stopped = false) => {
    const current = session.current;
    if (!current) return;
    session.current = null;
    release(current);
    setStatus("idle");
    setLevel(0);
    const samples = downsample(merge(current.chunks), current.context.sampleRate);
    const muted = samples.length >= (SPEECH_SAMPLE_RATE * MUTED_AFTER_MS) / 1000 && isMuted(samples);
    latestOnFinish.current({
      wav: new Blob([encodeWav(samples)], { type: "audio/wav" }),
      heardSpeech: !muted && (stopped || current.voicedMs >= MIN_VOICED_MS),
      muted,
    });
  };

  const onChunk = (current: Session, chunk: Float32Array) => {
    if (session.current !== current) return;
    const chunkMs = (chunk.length / current.context.sampleRate) * 1000;
    const loudness = rms(chunk);
    current.chunks.push(chunk);
    current.elapsedMs += chunkMs;
    if (loudness > Math.max(MIN_SPEECH_LEVEL, current.room * ROOM_FACTOR)) {
      current.voicedMs += chunkMs;
      current.lastVoiceMs = current.elapsedMs;
    } else {
      current.room = current.room * 0.95 + loudness * 0.05;
    }
    if (current.elapsedMs - current.shownLevelAt > 100) {
      current.shownLevelAt = current.elapsedMs;
      setLevel(Math.min(1, loudness * 8));
      setSeconds(Math.floor(current.elapsedMs / 1000));
    }
    const heard = current.voicedMs >= MIN_VOICED_MS;
    if (
      current.elapsedMs >= MAX_MS ||
      (heard && current.elapsedMs - current.lastVoiceMs >= SILENCE_MS) ||
      (!heard && current.elapsedMs >= NO_SPEECH_MS)
    ) {
      finish();
    }
  };

  const start = async () => {
    if (session.current || status === "starting") return;
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") {
      setStatus("unsupported");
      return;
    }
    setStatus("starting");
    setSeconds(0);
    // Created before the first await, while the tap still counts as a user gesture (Safari).
    const context = new AudioContext();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (error) {
      void context.close();
      setStatus(error instanceof DOMException && error.name === "NotAllowedError" ? "denied" : "unsupported");
      return;
    }
    const url = URL.createObjectURL(new Blob([TAP_WORKLET], { type: "application/javascript" }));
    await context.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const node = new AudioWorkletNode(context, "ponghub-tap");
    context.createMediaStreamSource(stream).connect(node);
    // The tap writes no output; connecting it keeps the graph pulling samples through it.
    node.connect(context.destination);
    const current: Session = {
      context, stream, node, chunks: [], elapsedMs: 0, voicedMs: 0, lastVoiceMs: 0, room: 0.005, shownLevelAt: 0,
    };
    session.current = current;
    node.port.onmessage = (event: MessageEvent<Float32Array>) => onChunk(current, event.data);
    if (context.state === "suspended") await context.resume();
    setStatus("listening");
  };

  /** seconds: how long it has been listening, for the readout. */
  return { status, level, seconds, start, stop: () => finish(true) };
}
