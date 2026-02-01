"use client";

import type { Player } from "@/lib/types";

type WinnerSelectionProps = {
  playerIndex: Map<number, Player>;
  playerOneId: number | "";
  playerTwoId: number | "";
  winnerId: number | "";
  ratingChanges: Record<number, number>;
  onSelectWinner: (playerId: number) => void;
};

export default function WinnerSelection({
  playerIndex,
  playerOneId,
  playerTwoId,
  winnerId,
  ratingChanges,
  onSelectWinner,
}: WinnerSelectionProps) {
  return (
    <div className="space-y-3" data-name="winner-section">
      <span className="text-sm font-semibold text-zinc-700">Winner</span>
      <div className="grid gap-3 md:grid-cols-2">
        {[playerOneId, playerTwoId].map((playerId, index) => {
          if (typeof playerId !== "number") {
            return null;
          }
          const player = playerIndex.get(playerId);
          if (!player) {
            return null;
          }
          const label = index === 0 ? "Player One" : "Player Two";
          const ratingChange = ratingChanges[playerId];
          return (
            <button
              key={`${player.id}-${label}`}
              type="button"
              className={`rounded-xl border px-4 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 ${
                winnerId === player.id
                  ? "border-zinc-900 bg-zinc-900 text-white"
                  : "border-zinc-300 bg-white text-zinc-900 hover:border-zinc-900"
              }`}
              onClick={() => onSelectWinner(player.id)}
            >
              <p className="text-xs uppercase text-zinc-500">{label}</p>
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-lg font-semibold">{player.name}</p>
                {typeof ratingChange === "number" && ratingChange !== 0 && (
                  <span
                    className={`text-sm font-semibold ${
                      ratingChange > 0 ? "text-emerald-500" : "text-rose-500"
                    }`}
                    aria-live="polite"
                  >
                    {ratingChange > 0 ? `+${ratingChange}` : String(ratingChange)}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
