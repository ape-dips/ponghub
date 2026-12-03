"use client";

import { cn } from "@/lib/utils";

export type RecordedPlayer = { id: number; name: string; rating: number; delta: number };
export type Recorded = { scores: [number, number]; players: [RecordedPlayer, RecordedPlayer] };

function Delta({ value }: { value: number }) {
  if (value === 0) return null;
  // A real minus sign (U+2212), so the number lines up with "+".
  const text = value > 0 ? `+${value}` : `−${Math.abs(value)}`;
  return <span className={cn("font-stats text-sm", value > 0 ? "text-win" : "text-loss")}>{text}</span>;
}

/**
 * The confirmation after a match is recorded: the result and what it did to
 * both ratings. The live region is always there so the update is announced.
 */
export default function RecordedMatch({ recorded }: { recorded: Recorded | null }) {
  return (
    // sr-only while empty, so the waiting live region takes no space in the form.
    <div role="status" aria-label="Match recorded" className={cn(!recorded && "sr-only")}>
      {recorded && (
        <div className="rounded-lg bg-muted/40 px-4 py-3">
          <p className="truncate text-sm font-semibold text-foreground">
            {recorded.players[0].name} {recorded.scores[0]}-{recorded.scores[1]} {recorded.players[1].name}
          </p>
          <ul className="mt-1 grid grid-cols-2 gap-3">
            {recorded.players.map((player, index) => (
              <li
                key={player.id}
                className={cn("flex min-w-0 items-baseline gap-1.5 text-sm", index === 1 && "justify-end")}
              >
                <span className="min-w-0 truncate text-muted-foreground" title={player.name}>{player.name}</span>
                <span className="font-stats text-foreground">{player.rating}</span>
                <Delta value={player.delta} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
