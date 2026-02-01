"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { API_BASE_URL } from "@/lib/config";
import type { MatchPreview, Player } from "@/lib/types";
import MatchPreviewPanel from "@/app/match/components/MatchPreviewPanel";
import MatchSetupSelectors from "@/app/match/components/MatchSetupSelectors";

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

      <MatchSetupSelectors
        players={players}
        playerOneId={playerOneId}
        playerTwoId={playerTwoId}
        hasEnoughPlayers={hasEnoughPlayers}
        canStartMatch={canStartMatch}
        onPlayerOneChange={handlePlayerOneChange}
        onPlayerTwoChange={handlePlayerTwoChange}
      />
      <MatchPreviewPanel
        matchPreview={matchPreview}
        isLoading={isPreviewLoading}
        error={previewError}
        canRetry={typeof playerOneId === "number" && typeof playerTwoId === "number"}
        onRetry={() => {
          if (typeof playerOneId === "number" && typeof playerTwoId === "number") {
            updatePreviewForSelection(playerOneId, playerTwoId);
          }
        }}
      />

      <div className="mt-6 flex justify-end">
        <button
          type="submit"
          className="inline-flex items-center rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-300"
          disabled={!hasEnoughPlayers || !canStartMatch}
        >
          Start Match
        </button>
      </div>
    </form>
  );
}
