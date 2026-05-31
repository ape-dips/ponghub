"use client";

import { Button } from "@/components/ui/button";
import type { ReactNode } from "react";

type QuickMatchup = {
  key: string;
  playerOneName: string;
  playerTwoName: string;
};

type QuickMatchupsPanelProps = {
  matchups: QuickMatchup[];
  onSelect: (matchupKey: string) => void;
  renderButtonLabel?: (matchup: QuickMatchup) => ReactNode;
};

export default function QuickMatchupsPanel({
  matchups,
  onSelect,
  renderButtonLabel,
}: QuickMatchupsPanelProps) {
  return (
    <aside
      className="lg:absolute lg:right-full lg:top-0 lg:mr-6 lg:w-60 lg:flex-none"
      data-name="match-quick-select-panel"
    >
      <div className="space-y-2" data-name="match-quick-select-content">
        <p className="text-[11px] font-semibold uppercase tracking-[0.35em] text-muted-foreground">
          Previous matchups
        </p>
        {matchups.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Play a few games to unlock quick match shortcuts.
          </p>
        ) : (
          <div className="space-y-2" data-name="match-quick-select-list">
            {matchups.map((matchup) => (
              <Button
                key={matchup.key}
                type="button"
                variant="outline"
                className="h-auto w-full justify-start px-3 py-2 text-left font-medium"
                onClick={() => onSelect(matchup.key)}
              >
                <div className="w-full">
                  <span className="block text-xs font-semibold uppercase tracking-[0.25em] text-muted-foreground">
                    Quick select
                  </span>
                  <span className="mt-1 block">
                    {renderButtonLabel
                      ? renderButtonLabel(matchup)
                      : `${matchup.playerOneName} vs ${matchup.playerTwoName}`}
                  </span>
                </div>
              </Button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
