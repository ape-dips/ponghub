import type { Player } from "@/lib/types";

/** A side's picker value: the player's id, or "" when nobody (known) is picked. */
type Picked = number | "";

type Picks = { pickedA: Picked; pickedB: Picked };

export type MatchupSelection =
  | ({ status: "ready"; playerA: Player; playerB: Player } & Picks)
  | ({ status: "incomplete" | "same" | "unknown"; message: string } & Picks);

/**
 * What the Head-to-Head page shows for the ids in its URL: the pair, or why there isn't one.
 * An id with no player is named, so a stale link says what went wrong.
 */
export function matchupSelection(idA: number | null, idB: number | null, players: Player[]): MatchupSelection {
  const find = (id: number | null) => (id === null ? undefined : players.find((player) => player.id === id));
  const playerA = find(idA);
  const playerB = find(idB);
  const picks: Picks = { pickedA: playerA?.id ?? "", pickedB: playerB?.id ?? "" };

  const unknown = [...new Set([idA, idB].filter((id, index): id is number => id !== null && !(index === 0 ? playerA : playerB)))];
  const bothSidesEmpty = !playerA && !playerB;
  if (unknown.length > 0) {
    const ids = unknown.length === 1 ? `No player with id ${unknown[0]}.` : `No players with ids ${unknown[0]} and ${unknown[1]}.`;
    return { status: "unknown", message: `${ids} ${bothSidesEmpty ? "Pick two players." : "Pick another player."}`, ...picks };
  }

  if (!playerA || !playerB) {
    return { status: "incomplete", message: "Pick two players to see their head-to-head.", ...picks };
  }
  if (playerA.id === playerB.id) return { status: "same", message: "Pick two different players.", ...picks };
  return { status: "ready", playerA, playerB, ...picks };
}
