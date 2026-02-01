"use client";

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
        <p className="text-[11px] font-semibold uppercase tracking-[0.35em] text-zinc-500">
          Previous matchups
        </p>
        {matchups.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Play a few games to unlock quick match shortcuts.
          </p>
        ) : (
          <div className="space-y-2" data-name="match-quick-select-list">
            {matchups.map((matchup) => (
              <button
                key={matchup.key}
                type="button"
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-left text-sm font-medium text-zinc-800 transition hover:border-zinc-900 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900"
                onClick={() => onSelect(matchup.key)}
              >
                <span className="block text-xs font-semibold uppercase tracking-[0.25em] text-zinc-500">
                  Quick select
                </span>
                <span className="mt-1 block">
                  {renderButtonLabel
                    ? renderButtonLabel(matchup)
                    : `${matchup.playerOneName} vs ${matchup.playerTwoName}`}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
