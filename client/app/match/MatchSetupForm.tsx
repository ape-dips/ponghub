"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { API_BASE_URL } from "@/lib/config";
import type { MatchPreview, Player } from "@/lib/types";

interface MatchSetupFormProps {
  players: Player[];
}

export default function MatchSetupForm({ players }: MatchSetupFormProps) {
  const [playerOneId, setPlayerOneId] = useState<number | "">("");
  const [playerTwoId, setPlayerTwoId] = useState<number | "">("");
  const [matchPreview, setMatchPreview] = useState<MatchPreview | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const router = useRouter();

  const hasEnoughPlayers = players.length >= 2;

  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(iso));

  const resetPreview = () => {
    requestIdRef.current += 1;
    setMatchPreview(null);
    setPreviewError(null);
    setIsPreviewLoading(false);
  };

  const loadPreview = (nextPlayerOne: number, nextPlayerTwo: number) => {
    const currentRequestId = requestIdRef.current + 1;
    requestIdRef.current = currentRequestId;

    setIsPreviewLoading(true);
    setPreviewError(null);

    fetch(
      `${API_BASE_URL}/matchup?player_one=${nextPlayerOne}&player_two=${nextPlayerTwo}`,
    )
      .then((response) => {
        if (!response.ok) {
          throw new Error("Failed to load matchup insights.");
        }
        return response.json();
      })
      .then((payload: MatchPreview) => {
        if (requestIdRef.current !== currentRequestId) {
          return;
        }
        setMatchPreview(payload);
      })
      .catch((error: Error) => {
        if (requestIdRef.current !== currentRequestId) {
          return;
        }
        setMatchPreview(null);
        setPreviewError(error.message);
      })
      .finally(() => {
        if (requestIdRef.current === currentRequestId) {
          setIsPreviewLoading(false);
        }
      });
  };

  const updatePreviewForSelection = (
    nextPlayerOne: number | "",
    nextPlayerTwo: number | "",
  ) => {
    if (
      !hasEnoughPlayers ||
      typeof nextPlayerOne !== "number" ||
      typeof nextPlayerTwo !== "number" ||
      nextPlayerOne === nextPlayerTwo
    ) {
      resetPreview();
      return;
    }

    loadPreview(nextPlayerOne, nextPlayerTwo);
  };

  const handlePlayerOneChange = (value: number | "") => {
    setPlayerOneId(value);
    updatePreviewForSelection(value, playerTwoId);
  };

  const handlePlayerTwoChange = (value: number | "") => {
    setPlayerTwoId(value);
    updatePreviewForSelection(playerOneId, value);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canStartMatch || typeof playerOneId !== "number" || typeof playerTwoId !== "number") {
      return;
    }

    const searchParams = new URLSearchParams({
      playerOne: String(playerOneId),
      playerTwo: String(playerTwoId),
    });

    router.push(`/match/report?${searchParams.toString()}`);
  };

  const canStartMatch =
    hasEnoughPlayers &&
    typeof playerOneId === "number" &&
    typeof playerTwoId === "number" &&
    playerOneId !== playerTwoId;

  return (
    <form
      className="w-full space-y-8 rounded-2xl border border-zinc-200 bg-white p-10 shadow-sm"
      onSubmit={handleSubmit}
    >
      <header className="space-y-2">
        <p className="text-sm font-medium uppercase text-zinc-500">New Match</p>
        <h1 className="text-3xl font-semibold text-zinc-900">
          Pick the contenders
        </h1>
        <p className="text-sm text-zinc-500">
          Choose two different players to kick off the next face-off.
        </p>
      </header>

      <section className="grid gap-6 md:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-zinc-700">Player One</span>
          <select
            className="h-12 rounded-lg border border-zinc-300 bg-white px-4 text-base text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
            value={playerOneId}
            disabled={!hasEnoughPlayers}
            onChange={(event) => {
              const value = event.target.value;
              handlePlayerOneChange(value === "" ? "" : Number(value));
            }}
          >
            <option value="">Select player</option>
            {players.map((player) => (
              <option key={player.id} value={player.id}>
                {player.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-zinc-700">Player Two</span>
          <select
            className="h-12 rounded-lg border border-zinc-300 bg-white px-4 text-base text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
            value={playerTwoId}
            disabled={!hasEnoughPlayers}
            onChange={(event) => {
              const value = event.target.value;
              handlePlayerTwoChange(value === "" ? "" : Number(value));
            }}
          >
            <option value="">Select player</option>
            {players.map((player) => (
              <option
                key={player.id}
                value={player.id}
                disabled={player.id === playerOneId}
              >
                {player.name}
              </option>
            ))}
          </select>
        </label>
      </section>

      {!hasEnoughPlayers && (
        <p className="text-sm text-amber-600">
          Add at least two players to the backend to spin up matches.
        </p>
      )}

      {hasEnoughPlayers && !canStartMatch && (
        <p className="text-sm text-amber-600">
          Pick two different players to unlock the start button.
        </p>
      )}

      <button
        type="submit"
        className="w-full rounded-full bg-zinc-900 py-3 text-base font-semibold text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
        disabled={!canStartMatch}
      >
        Start Match
      </button>

      <section className="space-y-3">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
          Match preview
        </p>
        <div className="space-y-5 rounded-2xl bg-zinc-900 px-6 py-6 text-white">
          {isPreviewLoading && (
            <p className="text-sm text-white/80">Loading matchup insights…</p>
          )}

          {!isPreviewLoading && previewError && (
            <div className="space-y-2">
              <p className="text-sm text-amber-300">{previewError}</p>
              <button
                type="button"
                className="rounded-full border border-white/30 px-4 py-2 text-sm font-semibold text-white transition hover:border-white hover:text-white"
                onClick={() => {
                  if (
                    typeof playerOneId === "number" &&
                    typeof playerTwoId === "number"
                  ) {
                    updatePreviewForSelection(playerOneId, playerTwoId);
                  }
                }}
              >
                Try again
              </button>
            </div>
          )}

          {!isPreviewLoading && !previewError && !matchPreview && (
            <p className="text-sm text-white/70">
              Select two players to see their recent form and head-to-head notes.
            </p>
          )}

          {!isPreviewLoading && matchPreview && (
            <div className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                {[matchPreview.playerOne, matchPreview.playerTwo].map(
                  (player, index) => {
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
                          <p className="text-xs uppercase text-white/40">
                            Last game
                          </p>
                          <p className="text-sm text-white/80">
                            {lastGame ? (
                              <>
                                {lastGame.didWin ? "Won" : "Lost"} {" "}
                                {lastGame.playerScore ?? "?"}-
                                {lastGame.opponentScore ?? "?"}
                                {lastGame.opponent
                                  ? ` vs ${lastGame.opponent.name}`
                                  : ""} on {formatDate(lastGame.playedAt)}
                              </>
                            ) : (
                              "No games logged yet."
                            )}
                          </p>
                        </div>
                      </div>
                    );
                  },
                )}
              </div>

              <div className="space-y-2 rounded-xl bg-white/10 p-4">
                <p className="text-xs uppercase text-white/50">Head to head</p>
                <p className="text-lg font-semibold">
                  {matchPreview.playerOne.name} {matchPreview.headToHead.playerOneWins}
                  -
                  {matchPreview.headToHead.playerTwoWins} {matchPreview.playerTwo.name}
                </p>
                <p className="text-sm text-white/80">
                  Matches logged: {matchPreview.headToHead.totalMatches}
                </p>
                {matchPreview.headToHead.totalMatches === 0 && (
                  <p className="text-sm text-white/70">
                    No previous meetings recorded between these players.
                  </p>
                )}
                {matchPreview.headToHead.totalMatches > 0 &&
                  matchPreview.headToHead.lastGame && (
                    <p className="text-sm text-white/80">
                      Last meeting: {matchPreview.headToHead.lastGame.winnerName} won
                      {" "}
                      {matchPreview.headToHead.lastGame.scores[0]}-
                      {matchPreview.headToHead.lastGame.scores[1]} on {" "}
                      {formatDate(matchPreview.headToHead.lastGame.playedAt)}.
                    </p>
                  )}
              </div>
            </div>
          )}
        </div>
      </section>
    </form>
  );
}
