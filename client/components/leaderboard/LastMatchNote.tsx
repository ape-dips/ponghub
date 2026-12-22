"use client";

import type { LastMatch } from "@/lib/leaderboardYou";
import { cn } from "@/lib/utils";
import { useNotePhase } from "./useYouInView";

/** "+14" or "−8": a real minus sign (U+2212), as on the Record Match page. */
const signed = (delta: number) => (delta > 0 ? `+${delta}` : delta < 0 ? `−${Math.abs(delta)}` : "0");

/**
 * What your last match did (#410): "Last match +14, now #6", in the line above
 * the table, for 10 minutes after the match, in your row's tint so it reads apart
 * from the season line and as yours. It fades out over its last second,
 * without the fade under reduced motion. Signed out it never renders.
 */
export default function LastMatchNote({ match }: { match: LastMatch | null }) {
  const phase = useNotePhase(match?.at ?? null);
  if (!match || phase === "gone") return null;
  const deltaClass = match.delta > 0 ? "text-win" : match.delta < 0 ? "text-loss" : "text-foreground";
  return (
    <p
      role="status"
      className={cn(
        "shrink-0 rounded-md bg-primary/10 px-2 py-1 text-sm text-muted-foreground transition-opacity duration-1000 motion-reduce:transition-none",
        phase === "fading" && "opacity-0",
      )}
    >
      Last match <span className={cn("font-stats", deltaClass)}>{signed(match.delta)}</span>, now{" "}
      <span className="font-stats text-foreground">#{match.rank}</span>
    </p>
  );
}
