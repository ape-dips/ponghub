// Tournament building blocks for integration tests, through the public API only.
import type { authedClient } from "./api";
import type { CreateTournamentRequest, Tournament, TournamentMatch } from "@/lib/types";

type Client = ReturnType<typeof authedClient>;

export async function createTournament(api: Client, body: Partial<CreateTournamentRequest>): Promise<Tournament> {
  const res = await api.post<Tournament>("/backend/tournaments", { name: "Office Cup", ...body });
  if (res.status !== 201) throw new Error(`create: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

/** Records `winnerId` winning every game of `match` 11-5: 1-0 in a best of one, 2-0 in a best of three, and so on. */
export function playMatch(api: Client, t: Tournament, match: TournamentMatch, winnerId: number, format = "bo1") {
  const won: [number, number] = winnerId === match.playerOneId ? [11, 5] : [5, 11];
  const scores = Array.from({ length: Math.ceil(Number(format.slice(2)) / 2) }, () => won);
  return api.put<Tournament>(`/backend/tournaments/${t.id}/matches/${match.id}`, { winnerId, scores, format });
}

export const groupMatches = (t: Tournament, groupId?: string) =>
  t.matches.filter((m) => m.stage === "group" && (groupId === undefined || m.groupId === groupId));

/** One round of the bracket, in bracket order. The third-place match is left out (see `thirdPlace`). */
export const knockoutRound = (t: Tournament, round: number) =>
  t.matches
    .filter((m) => m.stage !== "group" && !m.thirdPlace && m.round === round)
    .sort((a, b) => a.position - b.position);

/** The match between the semifinal losers, if the tournament has one. */
export const thirdPlace = (t: Tournament) => t.matches.find((m) => m.thirdPlace);

/**
 * Plays every undecided group match, the winner picked by `pick` (default:
 * the better seed, player one). Returns the tournament after the last one.
 */
export async function playGroupStage(
  api: Client,
  t: Tournament,
  pick: (m: TournamentMatch) => number = (m) => m.playerOneId!,
): Promise<Tournament> {
  for (const m of groupMatches(t).filter((x) => x.winnerId === undefined)) {
    const res = await playMatch(api, t, m, pick(m));
    if (res.status !== 200) throw new Error(`play ${m.id}: ${res.status} ${JSON.stringify(res.body)}`);
    t = res.body;
  }
  return t;
}

/** The players of each round-1 knockout match. */
export const pairings = (t: Tournament) => knockoutRound(t, 0).map((m) => [m.playerOneId, m.playerTwoId]);
