// The third-place match: the two semifinal losers play for third. The
// tournament is finished once both it and the final are played.
import { beforeEach, describe, expect, it } from "vitest";
import { anonymous, login } from "./harness/api";
import { addPlayers } from "./harness/scenario";
import { seedSeasons, seedTournaments } from "./harness/seed";
import { createTournament, knockoutRound, playGroupStage, playMatch, thirdPlace } from "./harness/tournament";
import type { Match, Tournament } from "@/lib/types";

let api: Awaited<ReturnType<typeof login>>;
let players: number[];

beforeEach(async () => {
  seedSeasons([{ id: 1, isActive: true, mmr: { initialRating: 1000, baseCoefficient: 32 } }]);
  api = await login();
  players = Object.values(await addPlayers(api, "Michael", "Dwight", "Jim", "Pam", "Andy", "Kevin", "Oscar", "Angela"));
});

const knockout = (count: number) => createTournament(api, { participantIds: players.slice(0, count) });
const listMatches = async () => (await anonymous.get<Match[]>("/backend/matches")).body;
const loser = (m: { playerOneId: number | null; playerTwoId: number | null; winnerId?: number }) =>
  m.winnerId === m.playerOneId ? m.playerTwoId : m.playerOneId;

async function playSemis(t: Tournament, pick: "one" | "two" = "one") {
  for (const semi of knockoutRound(t, 0)) {
    t = (await playMatch(api, t, semi, (pick === "one" ? semi.playerOneId : semi.playerTwoId)!)).body;
  }
  return t;
}

describe("creating a tournament", () => {
  it("adds a third-place match, with nobody in it yet, when there are two semifinals", async () => {
    const t = await knockout(4);
    expect(thirdPlace(t)).toMatchObject({ thirdPlace: true, stage: "knockout", playerOneId: null, playerTwoId: null, isBye: false });
    expect(t.matches.filter((m) => m.thirdPlace)).toHaveLength(1);
  });

  it("adds one to a bigger bracket and to a groups tournament's knockout", async () => {
    expect(thirdPlace(await knockout(8))).toBeDefined();
    const groups = await createTournament(api, { participantIds: players.slice(0, 6), kind: "groups", groupCount: 2, advancePerGroup: 2 });
    expect(thirdPlace(groups)).toMatchObject({ playerOneId: null, playerTwoId: null });
  });

  it.each([2, 3])("has none with %i players: there aren't two semifinal losers", async (count) => {
    expect(thirdPlace(await knockout(count))).toBeUndefined();
  });
});

describe("playing the third-place match", () => {
  it("takes each semifinal's loser", async () => {
    let t = await knockout(4);
    const [semiA, semiB] = knockoutRound(t, 0);
    t = (await playMatch(api, t, semiA, semiA.playerOneId!)).body;
    expect(thirdPlace(t)).toMatchObject({ playerOneId: semiA.playerTwoId, playerTwoId: null });
    t = (await playMatch(api, t, semiB, semiB.playerTwoId!)).body;
    expect(thirdPlace(t)).toMatchObject({ playerOneId: semiA.playerTwoId, playerTwoId: semiB.playerOneId });
  });

  it("names the champion after the final, and finishes once third place is played too", async () => {
    let t = await playSemis(await knockout(4));
    const final = knockoutRound(t, 1)[0];
    t = (await playMatch(api, t, final, final.playerOneId!)).body;
    expect(t).toMatchObject({ status: "active", winnerId: final.playerOneId });

    const third = thirdPlace(t)!;
    const res = await playMatch(api, t, third, third.playerTwoId!);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "completed", winnerId: final.playerOneId });
    expect(thirdPlace(res.body)).toMatchObject({ winnerId: third.playerTwoId, scores: [[5, 11]] });
    expect(await listMatches()).toHaveLength(4);
  });

  it("finishes on the final when third place was played first", async () => {
    let t = await playSemis(await knockout(4));
    const third = thirdPlace(t)!;
    t = (await playMatch(api, t, third, third.playerOneId!)).body;
    expect(t.status).toBe("active");
    expect(t).not.toHaveProperty("winnerId");
    const final = knockoutRound(t, 1)[0];
    t = (await playMatch(api, t, final, final.playerTwoId!)).body;
    expect(t).toMatchObject({ status: "completed", winnerId: final.playerTwoId });
  });

  it("is played at the knockout's series length, not the final's", async () => {
    let t = await createTournament(api, { participantIds: players.slice(0, 4), formats: { knockout: "bo3", final: "bo5" } });
    for (const semi of knockoutRound(t, 0)) t = (await playMatch(api, t, semi, semi.playerOneId!, "bo3")).body;
    const third = thirdPlace(t)!;
    expect(await playMatch(api, t, third, third.playerOneId!, "bo5")).toMatchObject({
      status: 400,
      body: { error: "This tournament plays knockout matches as best of 3" },
    });
    expect((await playMatch(api, t, third, third.playerOneId!, "bo3")).status).toBe(200);
  });
});

describe("correcting a semifinal", () => {
  it("swaps the loser into third place and clears its result when the winner changes", async () => {
    let t = await playSemis(await knockout(4));
    const third = thirdPlace(t)!;
    t = (await playMatch(api, t, third, third.playerOneId!)).body;
    const final = knockoutRound(t, 1)[0];
    t = (await playMatch(api, t, final, final.playerOneId!)).body;
    expect(t.status).toBe("completed");
    expect(await listMatches()).toHaveLength(4);

    const semiA = knockoutRound(t, 0)[0];
    t = (await playMatch(api, t, semiA, semiA.playerTwoId!)).body;
    expect(t.status).toBe("active");
    expect(t).not.toHaveProperty("winnerId");
    expect(thirdPlace(t)).toMatchObject({ playerOneId: semiA.playerOneId, playerTwoId: third.playerTwoId });
    expect(thirdPlace(t)).not.toHaveProperty("winnerId");
    expect(thirdPlace(t)).not.toHaveProperty("scores");
    // The old semi game, the third-place game and the final's game are gone; the new semi game is in.
    expect(await listMatches()).toHaveLength(2);
  });

  it("keeps third place when only the score changes", async () => {
    let t = await playSemis(await knockout(4));
    const third = thirdPlace(t)!;
    t = (await playMatch(api, t, third, third.playerOneId!)).body;
    const semiA = knockoutRound(t, 0)[0];
    const res = await api.put<Tournament>(`/backend/tournaments/${t.id}/matches/${semiA.id}`, {
      winnerId: semiA.playerOneId,
      scores: [[13, 11]],
      format: "bo1",
    });
    expect(thirdPlace(res.body)).toMatchObject({ playerOneId: loser(semiA), winnerId: third.playerOneId });
  });

  it("fills third place from a groups tournament's knockout", async () => {
    let t = await createTournament(api, { participantIds: players.slice(0, 6), kind: "groups", groupCount: 2, advancePerGroup: 2 });
    t = await playGroupStage(api, t);
    t = await playSemis(t, "two");
    const [semiA, semiB] = knockoutRound(t, 0);
    expect(thirdPlace(t)).toMatchObject({ playerOneId: semiA.playerOneId, playerTwoId: semiB.playerOneId });
  });
});

describe("tournaments that started before third-place matches", () => {
  /** A four-player knockout as stored before third-place matches existed. */
  const stored = (status: "active" | "completed", semis: [number?, number?], finalWinner?: number) => {
    const [p1, p2, p3, p4] = players;
    return {
      id: "old-cup",
      name: "Old Cup",
      createdAt: "2026-11-01T10:00:00.000Z",
      status,
      ...(finalWinner ? { winnerId: finalWinner } : {}),
      participantIds: [p1, p2, p3, p4],
      kind: "knockout",
      matches: [
        { id: "r0m0", round: 0, position: 0, playerOneId: p1, playerTwoId: p4, isBye: false, stage: "knockout", winnerId: semis[0], ...(semis[0] ? { scores: [[11, 5]], matchRecordIds: [1] } : {}) },
        { id: "r0m1", round: 0, position: 1, playerOneId: p2, playerTwoId: p3, isBye: false, stage: "knockout", winnerId: semis[1], ...(semis[1] ? { scores: [[11, 5]], matchRecordIds: [2] } : {}) },
        { id: "r1m0", round: 1, position: 0, playerOneId: semis[0] ?? null, playerTwoId: semis[1] ?? null, isBye: false, stage: "knockout", winnerId: finalWinner },
      ],
    };
  };

  it("get one when they're still being played, with the losers of semifinals already decided", async () => {
    const [p1, , p3] = players;
    seedTournaments([stored("active", [p1, p3])]);
    const t = (await anonymous.get<Tournament>("/backend/tournaments/old-cup")).body;
    expect(thirdPlace(t)).toMatchObject({ playerOneId: players[3], playerTwoId: players[1] });
    expect(thirdPlace(t)).not.toHaveProperty("winnerId");

    const final = knockoutRound(t, 1)[0];
    let after = (await playMatch(api, t, final, p1)).body;
    expect(after).toMatchObject({ status: "active", winnerId: p1 });
    after = (await playMatch(api, after, thirdPlace(after)!, players[1])).body;
    expect(after).toMatchObject({ status: "completed", winnerId: p1 });
    expect(thirdPlace((await anonymous.get<Tournament>("/backend/tournaments/old-cup")).body)?.winnerId).toBe(players[1]);
  });

  it("get one with nobody in it when no semifinal is decided", async () => {
    seedTournaments([stored("active", [])]);
    const t = (await anonymous.get<Tournament>("/backend/tournaments/old-cup")).body;
    expect(thirdPlace(t)).toMatchObject({ playerOneId: null, playerTwoId: null });
  });

  it("stay as they were once finished", async () => {
    const [p1, , p3] = players;
    seedTournaments([stored("completed", [p1, p3], p1)]);
    const t = (await anonymous.get<Tournament>("/backend/tournaments/old-cup")).body;
    expect(t).toMatchObject({ status: "completed", winnerId: p1 });
    expect(thirdPlace(t)).toBeUndefined();
  });
});
