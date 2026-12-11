import { Mic, Square } from "lucide-react";
import type { RecorderStatus } from "../useVoiceRecorder";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

type RecordControlProps = {
  status: RecorderStatus;
  level: number;
  seconds: number;
  onStart: () => void;
  onStop: () => void;
};

/**
 * The record button, and the listening state in its place. Unlike the tablet,
 * nothing covers the screen: the reader needs the result in front of them while
 * they say it. A red frame round the screen says it is listening.
 */
export function RecordControl({ status, level, seconds, onStart, onStop }: RecordControlProps) {
  if (status === "starting") {
    return (
      <p role="status" className="flex items-center gap-4 rounded-full bg-muted px-10 py-6 text-2xl font-semibold text-foreground">
        <span
          className="size-8 animate-spin rounded-full border-4 border-border border-t-foreground motion-reduce:animate-none"
          aria-hidden="true"
        />
        Starting, wait
      </p>
    );
  }
  if (status === "listening") {
    return (
      <>
        <div
          className="pointer-events-none fixed inset-0 z-40 border-[12px] border-destructive animate-pulse motion-reduce:animate-none"
          aria-hidden="true"
        />
        <button
          type="button"
          onClick={onStop}
          className="flex items-center gap-4 rounded-full bg-destructive px-10 py-6 text-2xl font-semibold text-destructive-foreground shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring"
        >
          <span className="relative flex size-10 items-center justify-center" aria-hidden="true">
            <span
              className="absolute inset-0 rounded-full bg-destructive-foreground/30 transition-transform duration-100 ease-out"
              style={{ transform: `scale(${1 + level * 0.8})` }}
            />
            <Square className="relative size-6 fill-current" />
          </span>
          <span>Listening</span>
          <span className="font-stats tabular-nums" aria-hidden="true">
            {clock(seconds)}
          </span>
          <span className="text-lg font-normal">Space to stop</span>
        </button>
      </>
    );
  }
  return (
    <button
      type="button"
      onClick={onStart}
      className="flex items-center gap-4 rounded-full bg-primary px-10 py-6 text-2xl font-semibold text-primary-foreground shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring"
    >
      <Mic className="size-10" aria-hidden="true" />
      <span>Press Space to record</span>
    </button>
  );
}
