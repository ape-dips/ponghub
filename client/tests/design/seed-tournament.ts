// Adds a tournament through the API (so the stored shape stays the app's own)
// and decides the first few round-one matches (group matches, with
// groupCount), so the page shows decided and open matches. Used by the visual
// suite and the design apps. The server clock is frozen in both, so createdAt
// and every derived match repeat run to run.
import { request } from "@playwright/test";

type Created = {
  id: string;
  matches: { id: string; round: number; stage?: string; playerOneId: number | null; playerTwoId: number | null }[];
};

export async function seedTournament(
  baseURL: string,
  secret: string | undefined,
  { name, participantIds, decided, groupCount }: { name: string; participantIds: number[]; decided: number; groupCount?: number },
) {
  const api = await request.newContext({ baseURL });
  try {
    const login = await api.post("/backend/auth/login", { data: { code: secret } });
    if (!login.ok()) throw new Error(`seed tournament: login failed (${login.status()})`);
    const headers = { "X-Ponghub-Token": (await login.json()).token as string };

    const created = await api.post("/backend/tournaments", {
      headers,
      data: groupCount ? { name, participantIds, kind: "groups", groupCount } : { name, participantIds },
    });
    if (!created.ok()) throw new Error(`seed tournament: create failed (${created.status()})`);
    const tournament = (await created.json()) as Created;

    const first = groupCount ? (m: Created["matches"][number]) => m.stage === "group" : (m: Created["matches"][number]) => m.round === 0;
    const roundOne = tournament.matches.filter((m) => first(m) && m.playerOneId && m.playerTwoId);
    if (roundOne.length < decided) throw new Error(`seed tournament: expected ${decided} playable first-round matches`);
    for (const match of roundOne.slice(0, decided)) {
      const recorded = await api.put(`/backend/tournaments/${tournament.id}/matches/${match.id}`, {
        headers,
        data: { winnerId: match.playerOneId, scores: [[11, 7]], format: "bo1" },
      });
      if (!recorded.ok()) throw new Error(`seed tournament: record match failed (${recorded.status()})`);
    }
  } finally {
    await api.dispose();
  }
}
