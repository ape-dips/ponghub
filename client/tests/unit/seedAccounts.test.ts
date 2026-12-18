import { afterEach, describe, expect, it, vi } from "vitest";
import { DATASETS } from "../../scripts/seed-data.mjs";
import { buildAccounts } from "../../scripts/seed-accounts.mjs";
import { authUsersOf } from "../../scripts/seed-auth-users.mjs";

// The seed's accounts (#327). What the app reads back from them is covered over
// HTTP in tests/integration/seedData.test.ts, signing in through Better Auth;
// this covers which accounts go to Better Auth, and that the builders leave
// Math.random alone.

const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);

afterEach(() => vi.restoreAllMocks());

describe("seed accounts", () => {
  it("makes every account with an email a Better Auth user, and the GitHub account a plain record", () => {
    const { users } = buildAccounts("office", { now: NOW });

    expect(users.filter((u) => u.betterAuth).map((u) => u.email)).toEqual(users.filter((u) => u.email).map((u) => u.email));
    expect(users.find((u) => u.id === "seed-kristoffer")).not.toHaveProperty("betterAuth");
    expect(authUsersOf({ users })).toContainEqual({ id: "seed-ida", name: "Ida", email: "admin@example.com" });
    for (const user of users) expect(Object.keys(user)).not.toEqual(expect.arrayContaining(["passwordHash"]));
  });

  it("never calls Math.random, so the visual suite's seeded legacy data stays the same", () => {
    const random = vi.spyOn(Math, "random");

    for (const name of DATASETS) buildAccounts(name, { now: NOW });

    expect(random).not.toHaveBeenCalled();
  });

  it("is the same for the same clock", () => {
    for (const name of DATASETS) expect(buildAccounts(name, { now: NOW })).toEqual(buildAccounts(name, { now: NOW }));
  });

  it("uses only example.com addresses and seed- ids", () => {
    for (const name of DATASETS) {
      const { users, leagues } = buildAccounts(name, { now: NOW });
      for (const user of users) {
        expect(user.id).toMatch(/^seed-[a-z0-9-]+$/);
        if (user.email) expect(user.email).toMatch(/^[a-z0-9.-]+@example\.com$/);
      }
      for (const { record } of leagues) expect(record).toMatchObject({ id: expect.stringMatching(/^seed-/), keyPrefix: `g:${record.id}:` });
    }
  });

  it("rejects an unknown dataset", () => {
    expect(() => buildAccounts("nope")).toThrow('Unknown dataset "nope". Use one of: office, stress, empty');
  });
});
