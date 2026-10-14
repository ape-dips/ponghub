// Rating oracle: replays real, concluded seasons from data_archive/ and checks
// the result against the stats production stored at the time (finalElo, wins,
// losses). Those numbers were computed by the code that actually ran, so this
// pins rating behaviour to reality rather than to a value a test author chose.
//
// Only concluded seasons are used. The daily backup job rewrites the active
// season's folder, but never touches finished ones.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { calculateEloRatings } from "@/lib/elo";
import type { Match, MmrConfig, Player } from "@/lib/types";

type ArchivedMatch = {
  id: number;
  recordedAt?: string;
  played_at?: string;
  playerIds?: [number, number];
  players?: [number, number];
  winnerId?: number;
  winner?: number;
  scores: [number, number];
};

type ArchivedPlayer = {
  id: number;
  name: string;
  seasons?: Record<string, { matchesPlayed: number; wins: number; losses: number; finalElo?: number | null }>;
};

function loadSeason(seasonId: number) {
  const dir = path.resolve(__dirname, "../../../data_archive", `season_${seasonId}`);
  const read = <T>(file: string): T => JSON.parse(readFileSync(path.join(dir, file), "utf8")) as T;

  const matches: Match[] = read<ArchivedMatch[]>("matches.json").map((m) => ({
    id: m.id,
    recordedAt: (m.recordedAt ?? m.played_at)!,
    playerIds: (m.playerIds ?? m.players)!,
    winnerId: (m.winnerId ?? m.winner)!,
    scores: m.scores,
  }));
  const archivedPlayers = read<ArchivedPlayer[]>("players.json");
  const players: Player[] = archivedPlayers.map((p) => ({ id: p.id, name: p.name, seasons: {} }));
  const mmr = read<{ id: number; mmr: MmrConfig }[]>("seasons.json").find((s) => s.id === seasonId)!.mmr;
  const stored = new Map(
    archivedPlayers.flatMap((p) => {
      const stats = p.seasons?.[String(seasonId)];
      return stats ? [[p.id, stats] as const] : [];
    }),
  );
  return { matches, players, mmr, stored };
}

describe.each([2, 3])("season %i replay matches what production stored", (seasonId) => {
  const { matches, players, mmr, stored } = loadSeason(seasonId);
  const ratings = calculateEloRatings(players, matches, mmr);

  it("has data to compare against", () => {
    expect(matches.length).toBeGreaterThan(100);
    expect([...stored.values()].filter((s) => typeof s.finalElo === "number").length).toBeGreaterThan(5);
  });

  it("reproduces every stored finalElo", () => {
    const mismatches = [...stored.entries()]
      .filter(([, s]) => typeof s.finalElo === "number")
      .map(([id, s]) => ({ id, stored: s.finalElo!, replayed: ratings.get(id) }))
      .filter((r) => r.replayed === undefined || Math.abs(r.replayed - r.stored) > 1e-6);
    expect(mismatches).toEqual([]);
  });

  it("reproduces every stored win/loss record", () => {
    const records = new Map<number, { wins: number; losses: number }>();
    for (const m of matches) {
      for (const id of m.playerIds) {
        const r = records.get(id) ?? { wins: 0, losses: 0 };
        if (m.winnerId === id) r.wins += 1;
        else r.losses += 1;
        records.set(id, r);
      }
    }
    const mismatches = [...stored.entries()]
      .filter(([, s]) => s.matchesPlayed > 0)
      .map(([id, s]) => ({ id, stored: { wins: s.wins, losses: s.losses }, replayed: records.get(id) }))
      .filter((r) => r.replayed?.wins !== r.stored.wins || r.replayed?.losses !== r.stored.losses);
    expect(mismatches).toEqual([]);
  });
});
