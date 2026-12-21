import { describe, expect, it } from "vitest";
import { anonymous, login } from "./harness/api";
import { browser, type AccountBody } from "./harness/accounts";
import { fakeRedisCommands } from "./harness/fakeRedis";
import { invite, join, members, renameLeague, rotateInvite, signedUp, type Browser } from "./harness/leagues";
import { inLeague } from "./harness/leagueRoutes";
import { recordWin } from "./harness/scenario";
import { createTournament } from "./harness/tournament";
import {
  holdWriteLock,
  leagueKeyTexts,
  memberIndex,
  seedSampleData,
  storeSnapshot,
  storedGroups,
  storedMemberships,
  storedMoveMarker,
} from "./harness/seed";
import { moveLegacyLeague } from "../../scripts/move-legacy-league-steps.mjs";
import type { Player } from "@/lib/types";

// Moving the legacy league to a normal league (#413, part of #334): the
// script's steps over the fake Redis, checked through the app's own routes.
// The owner runs it once at rollout (docs/move-legacy-league.md).

const PASSWORD = "ponghub-seed";
const NOW = "2026-12-21T12:00:00.000Z";
const READS = ["/backend/players", "/backend/matches", "/backend/seasons", "/backend/tournaments"];

type Store = typeof fakeRedisCommands;

/** Runs the script's steps quietly, answering what they printed with the result. */
async function move(options: { apply?: boolean; store?: Store; newId?: string } = {}) {
  const lines: string[] = [];
  const result = await moveLegacyLeague(options.store ?? fakeRedisCommands, {
    prefix: "",
    apply: options.apply ?? true,
    log: (line: string) => lines.push(line),
    newId: () => options.newId ?? "tromso1234ab",
    newInviteCode: () => "fresh23code",
    now: () => NOW,
    lockWaitMs: 50,
  });
  return { ...result, output: lines.join("\n") };
}

async function signedIn(email: string): Promise<Browser> {
  const who = browser({ ip: "203.0.113.71" });
  const res = await who.signIn(email, PASSWORD);
  if (res.status !== 200) throw new Error(`sign-in ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return who;
}

/** The sample league with every kind of key a league owns: its last match id and a tournament too. */
async function sampleLeague() {
  await seedSampleData("office", Date.parse(NOW));
  const api = await login();
  const players = (await anonymous.get<Player[]>("/backend/players")).body;
  await recordWin(api, players[0].id, players[1].id);
  await createTournament(api, { participantIds: players.slice(0, 4).map((p) => p.id) });
}

const readAll = (client: { get: (path: string) => Promise<{ body: unknown }> }) =>
  Promise.all(READS.map(async (path) => (await client.get(path)).body));

const leaguesOf = async (who: Browser) =>
  ((await who.session()).body as AccountBody).user!.memberships.map(({ leagueId, name, role }) => `${leagueId} ${name}: ${role}`);

describe("moving the legacy league", () => {
  it("copies every key it owns byte for byte under the new id, then deletes the old keys", async () => {
    await sampleLeague();
    const before = await leagueKeyTexts();
    expect(Object.keys(before).sort()).toEqual(["matches", "matches:lastId", "players", "seasons", "tournaments"]);

    const result = await move();

    expect(result.status).toBe("moved");
    expect(result.id).toBe("tromso1234ab");
    expect(await leagueKeyTexts("tromso1234ab")).toEqual(before);
    expect(await leagueKeyTexts()).toEqual({});
  });

  it("shows the same players, matches, seasons and tournaments in the new league", async () => {
    await sampleLeague();
    const before = await readAll(anonymous);

    await move();

    expect(await readAll(inLeague("tromso1234ab"))).toEqual(before);
  });

  it("registers the league with the legacy league's name and its own invite code", async () => {
    await sampleLeague();

    await move();

    const groups = storedGroups() as { id: string }[];
    expect(groups.find((g) => g.id === "tromso1234ab")).toEqual({
      id: "tromso1234ab",
      keyPrefix: "g:tromso1234ab:",
      name: "Tromsø",
      inviteCode: "fresh23code",
      createdAt: NOW,
    });
    expect(groups.some((g) => g.id === "legacy")).toBe(false);
    const nora = await signedUp({ email: "nora@nordlys.test", name: "Nora" });
    expect((await join(nora, "fresh23code")).body).toMatchObject({ league: { leagueId: "tromso1234ab", name: "Tromsø" } });
  });

  it("keeps a renamed legacy league's name and the invite code it already had", async () => {
    await sampleLeague();
    const marius = await signedIn("siteadmin@example.com");
    await renameLeague(marius, "legacy", "Kontoret");
    const code = (await rotateInvite(marius, "legacy")).body.inviteCode;

    await move();

    expect((storedGroups() as { id: string }[]).filter((g) => g.id !== "seed-lunsj")).toEqual([
      { id: "tromso1234ab", keyPrefix: "g:tromso1234ab:", name: "Kontoret", inviteCode: code, createdAt: NOW },
    ]);
    expect((await invite(marius, "tromso1234ab")).body).toEqual({ inviteCode: code, sharedCode: false });
  });

  it("moves every membership in the legacy league to the new one, with its role and player", async () => {
    await sampleLeague();
    const ida = await signedIn("admin@example.com");
    const marius = await signedIn("siteadmin@example.com");
    const membersBefore = (await members(marius, "legacy")).body.members!;
    const idaBefore = storedMemberships("seed-ida") as { groupId: string }[];

    await move();

    expect(await leaguesOf(ida)).toEqual(["tromso1234ab Tromsø: admin", "seed-lunsj Lunsjligaen: member"]);
    expect(storedMemberships("seed-ida")).toEqual(
      idaBefore.map((m) => (m.groupId === "legacy" ? { ...m, groupId: "tromso1234ab" } : m)),
    );
    expect((await members(marius, "tromso1234ab")).body.members).toEqual(membersBefore);
    expect(memberIndex("legacy")).toBeUndefined();
  });

  it("changes nothing when it runs again", async () => {
    await sampleLeague();
    await move();
    const after = await storeSnapshot();

    const again = await move({ newId: "another12345" });

    expect(again.status).toBe("done");
    expect(again.id).toBe("tromso1234ab");
    expect(again.output).toContain("already moved to tromso1234ab");
    expect(await storeSnapshot()).toEqual(after);
  });

  it("only prints what it would do without --apply", async () => {
    await sampleLeague();
    const before = await storeSnapshot();

    const result = await move({ apply: false });

    expect(result.status).toBe("planned");
    expect(result.output).toContain("Dry run");
    expect(result.output).toContain("players");
    expect(result.output).toContain("g:tromso1234ab:players");
    expect(await storeSnapshot()).toEqual(before);
  });

  it("deletes nothing and moves nobody when a copy doesn't match", async () => {
    await sampleLeague();
    const before = await leagueKeyTexts();
    const groupsBefore = storedGroups();
    const idaBefore = storedMemberships("seed-ida");
    const corrupting: Store = {
      ...fakeRedisCommands,
      copy: async (from, to) => {
        const copied = await fakeRedisCommands.copy(from, to);
        if (from === "matches") await fakeRedisCommands.set(to, "[]");
        return copied;
      },
    };

    await expect(move({ store: corrupting })).rejects.toThrow(/matches.*doesn't match/);

    expect(await leagueKeyTexts()).toEqual(before);
    expect(storedGroups()).toEqual(groupsBefore);
    expect(storedMemberships("seed-ida")).toEqual(idaBefore);
  });

  it("finishes the same move when it runs again after stopping half way", async () => {
    await sampleLeague();
    const before = await leagueKeyTexts();
    let deletes = 0;
    const stopping: Store = {
      ...fakeRedisCommands,
      del: async (key) => {
        if (key === "seasons" && deletes++ === 0) throw new Error("connection lost");
        return fakeRedisCommands.del(key);
      },
    };
    await expect(move({ store: stopping })).rejects.toThrow("connection lost");

    const resumed = await move({ newId: "another12345" });

    expect(resumed.status).toBe("moved");
    expect(resumed.id).toBe("tromso1234ab");
    expect(await leagueKeyTexts("tromso1234ab")).toEqual(before);
    expect(await leagueKeyTexts()).toEqual({});
    expect((storedGroups() as { id: string }[]).filter((g) => g.id === "tromso1234ab")).toHaveLength(1);
    expect(await leaguesOf(await signedIn("admin@example.com"))).toContain("tromso1234ab Tromsø: admin");
  });

  it("waits for the legacy league's write lock and changes nothing while another write holds it", async () => {
    await sampleLeague();
    const release = await holdWriteLock();
    const before = await storeSnapshot();

    await expect(move()).rejects.toThrow(/lock:writes/);

    expect(await storeSnapshot()).toEqual(before);
    await release();
    expect((await move()).status).toBe("moved");
  });

  it("has nothing to move without legacy data, members or a stored record", async () => {
    const result = await move();

    expect(result.status).toBe("nothing");
    expect(await storeSnapshot()).toEqual([]);
    expect(storedMoveMarker()).toBeUndefined();
  });
});
