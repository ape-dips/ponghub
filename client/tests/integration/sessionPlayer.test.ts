import { describe, expect, it } from "vitest";
import { createLeague, join, members, memberships, siteAdmin, unlinkPlayer, userId } from "./harness/leagues";
import { browser } from "./harness/accounts";

// The session tells the browser which league player each membership plays as
// (#312), so the Leaderboard can show the account's own row.

const signedIn = async (ip = "203.0.113.20") => {
  const who = browser({ ip });
  const res = await who.signUp();
  if (res.status !== 200 || !res.body.user) throw new Error(`sign-up: ${res.status} ${JSON.stringify(res.body)}`);
  return who;
};

describe("GET /backend/auth/session, playerId", () => {
  it("names the league player the account plays as", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedIn();
    await join(nora, harstad.inviteCode);
    const player = (await members(lars, harstad.id)).body.members!.find((m) => m.name === "Nora")!.player!;

    expect(await memberships(nora)).toEqual([{ leagueId: harstad.id, name: "Harstad", role: "member", playerId: player.id }]);
  });

  it("leaves it out for a member with no player, such as a league's creator", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);

    expect(await memberships(lars)).toEqual([{ leagueId: harstad.id, name: "Harstad", role: "admin" }]);
  });

  it("leaves it out after the player is unlinked", async () => {
    const lars = await siteAdmin();
    const harstad = await createLeague(lars);
    const nora = await signedIn();
    await join(nora, harstad.inviteCode);

    expect((await unlinkPlayer(lars, harstad.id, await userId(nora))).status).toBe(200);

    expect(await memberships(nora)).toEqual([{ leagueId: harstad.id, name: "Harstad", role: "member" }]);
  });
});
