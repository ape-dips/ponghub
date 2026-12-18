import { describe, expect, it } from "vitest";
import { buildAccounts } from "../../scripts/seed-accounts.mjs";
import { buildDataset } from "../../scripts/seed-data.mjs";
import { seedPreview, writeAccounts } from "../../scripts/seed-writer.mjs";

// The preview seed (#398): the sample league's data and no accounts. Previews
// are public, so a seeded account with the README's password would let anyone
// with a preview URL sign in, as a site admin even. It also takes away the
// accounts an earlier preview seed wrote, and leaves the ones people made.

const PREFIX = "preview:";
const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);

/** The seed's kv over a Map, storing JSON like Redis does. */
function memoryKv(entries: Record<string, unknown> = {}) {
  const store = new Map(Object.entries(entries).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    keys: () => [...store.keys()].sort(),
    read: (key: string) => (store.has(key) ? JSON.parse(store.get(key)!) : null),
    get: async (key: string) => (store.has(key) ? JSON.parse(store.get(key)!) : null),
    set: async (key: string, value: unknown) => void store.set(key, JSON.stringify(value)),
    del: async (key: string) => void store.delete(key),
  };
}

describe("preview seed", () => {
  it("writes the sample league's players, matches and seasons and no account keys", async () => {
    const kv = memoryKv();

    await seedPreview(kv, PREFIX);

    const { players, matches, seasons } = buildDataset("office");
    expect(kv.keys()).toEqual(["preview:matches", "preview:players", "preview:seasons"]);
    expect(kv.read("preview:players")).toHaveLength(players.length);
    expect(kv.read("preview:matches")).toHaveLength(matches.length);
    expect(kv.read("preview:seasons").map((s: { name: string }) => s.name)).toEqual(seasons.map((s: { name: string }) => s.name));
  });

  it("takes away an earlier seed's accounts, site admins and second league, and keeps the accounts people made", async () => {
    const ola = { id: "u-ola", name: "Ola", createdAt: "2026-01-02T00:00:00.000Z", memberships: [{ groupId: "legacy", role: "member" }] };
    const olaAdmin = { userId: "u-ola", addedBy: "u-ola", addedAt: "2026-01-02T00:00:00.000Z" };
    const kv = memoryKv({
      [`${PREFIX}auth:user:u-ola`]: ola,
      [`${PREFIX}auth:users`]: ["u-ola"],
      [`${PREFIX}auth:site-admins`]: [olaAdmin],
      [`${PREFIX}auth:group-members:legacy`]: ["u-ola"],
    });
    await writeAccounts(kv, PREFIX, buildAccounts("office", { now: NOW }));
    expect(kv.read(`${PREFIX}auth:site-admins`)).toContainEqual(expect.objectContaining({ userId: "seed-marius" }));

    await seedPreview(kv, PREFIX);

    expect(kv.keys().filter((key) => key.includes("seed-"))).toEqual([]);
    expect(kv.read(`${PREFIX}auth:users`)).toEqual(["u-ola"]);
    expect(kv.read(`${PREFIX}auth:user:u-ola`)).toEqual(ola);
    expect(kv.read(`${PREFIX}auth:site-admins`)).toEqual([olaAdmin]);
    expect(kv.read(`${PREFIX}auth:group-members:legacy`)).toEqual(["u-ola"]);
    expect(kv.read(`${PREFIX}groups`)).toEqual([]);
  });
});
