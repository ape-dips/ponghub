import { afterEach, describe, expect, it, vi } from "vitest";
import { DATASETS } from "../../scripts/seed-data.mjs";
import { SEED_PASSWORD, buildAccounts } from "../../scripts/seed-accounts.mjs";
import { hashSeedPassword } from "../../scripts/seed-writer.mjs";
import { verifyPassword } from "@/lib/server/accounts/passwords";

// The seed's accounts (#327). What the app reads back from them is covered over
// HTTP in tests/integration/seedData.test.ts; this covers what that test can't:
// the real hash cost, and that the builders leave Math.random alone.

const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);

afterEach(() => vi.restoreAllMocks());

describe("seed accounts", () => {
  it("hashes the seed password at the production cost, so signing in never rehashes it", async () => {
    const hash = await hashSeedPassword(SEED_PASSWORD);

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await verifyPassword(SEED_PASSWORD, hash)).toEqual({ ok: true, needsRehash: false });
    expect(await verifyPassword("wrong password", hash)).toEqual({ ok: false, needsRehash: false });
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
