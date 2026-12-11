import { randomBytes, randomInt } from "node:crypto";
import { createClient } from "redis";
import { currentWorktreeEnv } from "../../../scripts/worktree-env.mjs";

// Groups for the toggle-on e2e (tests/e2e/accounts/). Only a site admin can
// create a group (POST /backend/groups), and site admins come from the server's
// PONGHUB_SITE_ADMINS, which a test can't set for an account it signs up. So,
// like seasons.ts, this goes straight to Redis: it adds a group to the registry
// with its first season, and makes an account that joined it (through the API)
// its admin. Everything else goes through the API. The only other e2e file that
// knows storage keys.

const redisUrl = () => process.env.REDIS_URL?.trim() || "redis://localhost:6379";
/** The accounts e2e server's namespace (scripts/e2e-server.mjs --accounts). */
const prefix = () => `${currentWorktreeEnv().keyPrefix}accounts:`;
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const DEFAULT_MMR = { initialRating: 400, baseCoefficient: 64, minMargin: 1, maxMargin: 11 };

export type TestGroup = { id: string; slug: string; name: string; inviteCode: string };

type Client = ReturnType<typeof createClient>;

const withRedis = async <T>(run: (client: Client) => Promise<T>): Promise<T> => {
  const client = createClient({ url: redisUrl() });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.quit();
  }
};

/** Read-modify-write of one JSON key, retried if anything else (another worker, the app) writes it meanwhile. */
const updateJson = <T>(key: string, change: (value: T | null) => T) =>
  withRedis(async (client) => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const isolated = client.duplicate();
      await isolated.connect();
      try {
        await isolated.watch(key);
        const raw = await isolated.get(key);
        const next = change(raw === null ? null : (JSON.parse(raw) as T));
        const result = await isolated.multi().set(key, JSON.stringify(next)).exec();
        if (result !== null) return;
      } catch (error) {
        if (!(error instanceof Error && error.name === "WatchError")) throw error;
      } finally {
        await isolated.quit();
      }
    }
    throw new Error(`Couldn't update ${key}: it kept changing`);
  });

/** Adds a new group to the registry, with its own id, slug and invite code. */
export async function registerGroup(label: string): Promise<TestGroup> {
  const suffix = randomBytes(5).toString("hex");
  const group: TestGroup = {
    id: `e2e${suffix}`,
    slug: `e2e-${label}-${suffix}`,
    name: `E2E ${label} ${suffix}`,
    inviteCode: Array.from({ length: 10 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join(""),
  };
  const createdAt = new Date().toISOString();
  // What POST /backend/groups writes: season 1 in the group's namespace, then the registry record.
  const season = { id: 1, name: null, startDate: createdAt, endDate: null, isActive: true, mmr: DEFAULT_MMR };
  await withRedis((client) => client.set(`${prefix()}g:${group.id}:seasons`, JSON.stringify([season])));
  await updateJson<object[]>(`${prefix()}groups`, (groups) => [...(groups ?? []), { ...group, keyPrefix: `g:${group.id}:`, createdAt }]);
  return group;
}

type Membership = { groupId: string; role: string };

/** Makes `userId`, already a member of `groupId`, its admin. */
export async function makeGroupAdmin(userId: string, groupId: string): Promise<void> {
  await updateJson<{ memberships: Membership[] }>(`${prefix()}auth:user:${userId}`, (user) => {
    if (!user?.memberships.some((m) => m.groupId === groupId)) throw new Error(`User ${userId} isn't in group ${groupId}`);
    return { ...user, memberships: user.memberships.map((m) => (m.groupId === groupId ? { ...m, role: "admin" } : m)) };
  });
}
