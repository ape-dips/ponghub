"use client";

import { Button } from "@/components/ui/button";
import type { Player } from "@/lib/types";

type WinnerSelectionProps = {
  playerIndex: Map<number, Player>;
  playerOneId: number | "";
  playerTwoId: number | "";
  winnerId: number | "";
  ratingChanges: Record<number, number>;
  onSelectWinner: (playerId: number) => void;
  isAutoCalculated?: boolean;
};

export default function WinnerSelection({
  playerIndex,
  playerOneId,
  playerTwoId,
  winnerId,
  ratingChanges,
  onSelectWinner,
  isAutoCalculated = false,
}: WinnerSelectionProps) {
  return (
    <div className="space-y-3" data-name="winner-section">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-muted-foreground">Winner</span>
        {isAutoCalculated && (
          <span className="text-xs font-medium text-emerald-600 bg-emerald-50 px-2 py-1 rounded">
            Auto-calculated
          </span>
        )}
      </div>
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
          const isSelected = winnerId === player.id;
          return (
            <Button
              key={`${player.id}-${label}`}
              type="button"
              variant={isSelected ? "default" : "outline"}
              className="h-auto justify-start rounded-xl px-4 py-3 text-left transition-all"
              onClick={() => onSelectWinner(player.id)}
            >
              <div className="w-full">
                <p className="text-xs uppercase text-muted-foreground">{label}</p>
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
              </div>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
