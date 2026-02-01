"use client";

import type { MatchPreview } from "@/lib/types";

type MatchPreviewPanelProps = {
  matchPreview: MatchPreview | null;
  isLoading: boolean;
  error: string | null;
  canRetry: boolean;
  onRetry: () => void;
};

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));

export default function MatchPreviewPanel({
  matchPreview,
  isLoading,
  error,
  canRetry,
  onRetry,
}: MatchPreviewPanelProps) {
  return (
    <section className="space-y-3">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
        Match preview
      </p>
      <div className="space-y-5 rounded-2xl bg-zinc-900 px-6 py-6 text-white">
        {isLoading && <p className="text-sm text-white/80">Loading matchup insights…</p>}

        {!isLoading && error && (
          <div className="space-y-2">
            <p className="text-sm text-amber-300">{error}</p>
            <button
              type="button"
              className="rounded-full border border-white/30 px-4 py-2 text-sm font-semibold text-white transition hover:border-white hover:text-white"
              onClick={onRetry}
              disabled={!canRetry}
            >
              Try again
            </button>
          </div>
        )}

        {!isLoading && !error && !matchPreview && (
          <p className="text-sm text-white/70">
            Select two players to see their recent form and head-to-head notes.
          </p>
        )}

        {!isLoading && matchPreview && (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              {[matchPreview.playerOne, matchPreview.playerTwo].map((player, index) => {
                const lastGame = player.currentSeason.lastGame;
                return (
                  <div
                    key={player.id}
                    className="space-y-3 rounded-xl bg-white/10 p-4"
                  >
                    <p className="text-xs uppercase text-white/50">
                      {index === 0 ? "Player One" : "Player Two"}
                    </p>
                    <p className="text-xl font-semibold">{player.name}</p>
                    <p className="text-sm text-white/80">
                      Record: {player.currentSeason.wins}-{player.currentSeason.losses}
                    </p>
                    <div className="space-y-1">
                      <p className="text-xs uppercase text-white/40">Last game</p>
                      <p className="text-sm text-white/80">
                        {lastGame?.playedAt
                          ? `${lastGame.didWin ? "Win" : "Loss"} • ${formatDate(lastGame.playedAt)}`
                          : "No games yet"}
                      </p>
                      {lastGame?.opponent?.name ? (
                        <p className="text-xs text-white/60">vs {lastGame.opponent.name}</p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-white/15 bg-white/5 p-4">
              <p className="text-xs uppercase tracking-[0.3em] text-white/50">Head-to-head</p>
              <p className="mt-2 text-sm text-white/80">
                {matchPreview.headToHead.totalMatches === 0
                  ? "No head-to-head matches yet."
                  : `${matchPreview.playerOne.name} ${matchPreview.headToHead.playerOneWins}–${matchPreview.headToHead.playerTwoWins} ${matchPreview.playerTwo.name}`}
              </p>
              {matchPreview.headToHead.lastGame && (
                <p className="mt-2 text-xs text-white/60">
                  Last game: {formatDate(matchPreview.headToHead.lastGame.playedAt)}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
