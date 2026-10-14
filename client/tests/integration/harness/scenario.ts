// Readable building blocks for integration tests. All state goes through the
// public API, so these keep working when storage or services change shape.
import { anonymous, type authedClient } from "./api";
import type { Match, Player } from "@/lib/types";

type Client = ReturnType<typeof authedClient>;

export async function addPlayers(api: Client, ...names: string[]): Promise<Record<string, number>> {
  const ids: Record<string, number> = {};
  for (const name of names) {
    const res = await api.post<Player>("/backend/players", { name });
    if (res.status !== 201) throw new Error(`creating ${name}: ${res.status} ${JSON.stringify(res.body)}`);
    ids[name] = res.body.id;
  }
  return ids;
}

/** Records `winner` beating `loser`, winner's score first. */
export async function recordWin(
  api: Client,
  winner: number,
  loser: number,
  score: [number, number] = [11, 5],
  recordedAt?: string,
): Promise<Match> {
  const res = await api.post<Match>("/backend/matches", {
    playerOneId: winner,
    playerTwoId: loser,
    winnerId: winner,
    scores: score,
    ...(recordedAt ? { recordedAt } : {}),
  });
  if (res.status !== 201) throw new Error(`recording match: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

/** Player stats for a season, as the leaderboard reads them. */
export async function seasonStats(seasonId = 1) {
  const res = await anonymous.get<Player[]>("/backend/players");
  return new Map(res.body.map((p) => [p.id, p.seasons[String(seasonId)]]));
}

export async function ratings(seasonId = 1): Promise<Map<number, number | null | undefined>> {
  const stats = await seasonStats(seasonId);
  return new Map([...stats].map(([id, s]) => [id, s?.finalElo]));
}
