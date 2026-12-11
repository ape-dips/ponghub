import { Square } from "lucide-react";
import type { RecorderStatus } from "./useVoiceRecorder";

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

type ListeningScreenProps = { status: RecorderStatus; level: number; seconds: number; onStop: () => void };

/**
 * While the microphone is open the whole screen says so, so nobody talks to a
 * tablet that isn't listening. Starting (the microphone warming up) is grey and
 * says to wait; listening fills the screen with the brand colour, and a tap
 * anywhere stops it.
 */
export function ListeningScreen({ status, level, seconds, onStop }: ListeningScreenProps) {
  if (status === "starting") {
    return (
      <div
        role="status"
        className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 bg-muted px-6 text-center text-foreground"
        data-name="voice-starting"
      >
        <span
          className="size-20 animate-spin rounded-full border-8 border-border border-t-foreground motion-reduce:animate-none sm:size-28"
          aria-hidden="true"
        />
        <p className="font-display text-5xl uppercase tracking-wide sm:text-7xl">Starting</p>
        <p className="text-xl sm:text-2xl">Wait until it says Listening.</p>
      </div>
    );
  }
  if (status !== "listening") return null;
  return (
    <button
      type="button"
      onClick={onStop}
      // Focused so a keyboard or switch user stops it with Enter or Space. Its name is its text: "Listening Tap to stop".
      autoFocus
      className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 bg-primary px-6 text-center text-primary-foreground focus-visible:outline-none sm:gap-8"
      data-name="voice-listening"
    >
      <span className="relative flex size-36 items-center justify-center sm:size-52" aria-hidden="true">
        <span
          className="absolute inset-0 rounded-full bg-primary-foreground/25 transition-transform duration-100 ease-out"
          style={{ transform: `scale(${1 + level * 0.6})` }}
        />
        <span className="relative flex size-full items-center justify-center rounded-full bg-primary-foreground text-primary">
          <Square className="size-12 fill-current sm:size-16" />
        </span>
      </span>
      <span className="font-display text-6xl uppercase tracking-wide sm:text-8xl">Listening</span>
      <span className="font-stats text-3xl tabular-nums sm:text-4xl" aria-hidden="true">
        {clock(seconds)}
      </span>
      <span className="text-2xl sm:text-3xl">Tap to stop</span>
    </button>
  );
}
