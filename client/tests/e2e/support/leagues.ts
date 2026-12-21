import { randomBytes, randomInt } from "node:crypto";
import { createClient, WatchError } from "redis";
import { currentWorktreeEnv } from "../../../scripts/worktree-env.mjs";

// Leagues for the toggle-on e2e (tests/e2e/accounts/). Only a site admin can
// create a league (POST /backend/leagues), and site admins come from the server's
// PONGHUB_SITE_ADMINS, which a test can't set for an account it signs up. So,
// like seasons.ts, this goes straight to Redis: it adds a league to the registry
// with its first season, makes an account that joined it (through the API)
// its admin or its creator, and makes an account a site admin (auth:site-admins, as the
// Site admins settings page would, #325). Storage still says group (the `groups` registry, `g:<id>:` keys,
// memberships' `groupId`). Everything else goes through the API. The only other e2e file that
// knows storage keys. finishLegacyMove() records a finished move of the legacy league (#414).

const redisUrl = () => process.env.REDIS_URL?.trim() || "redis://localhost:6379";
/** The accounts e2e server's namespace (scripts/e2e-server.mjs --accounts). */
const prefix = () => `${currentWorktreeEnv().keyPrefix}accounts:`;
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const DEFAULT_MMR = { initialRating: 400, baseCoefficient: 64, minMargin: 1, maxMargin: 11 };

export type TestLeague = { id: string; name: string; inviteCode: string };

const connect = async () => {
  const client = createClient({ url: redisUrl() });
  await client.connect();
  return client;
};

const setJson = async (key: string, value: unknown) => {
  const client = await connect();
  try {
    await client.set(key, JSON.stringify(value));
  } finally {
    await client.quit();
  }
};

/** Read-modify-write of one JSON key, retried if anything else (another worker, the app) writes it meanwhile. */
const updateJson = async <T>(key: string, change: (value: T | null) => T) => {
  for (let attempt = 0; attempt < 10; attempt++) {
    const client = await connect();
    try {
      await client.watch(key);
      const raw = await client.get(key);
      const next = change(raw === null ? null : (JSON.parse(raw) as T));
      const result = await client.multi().set(key, JSON.stringify(next)).exec();
      if (result !== null) return;
    } catch (error) {
      // WatchError keeps the name "Error", so check the class.
      if (!(error instanceof WatchError)) throw error;
    } finally {
      await client.quit();
    }
  }
  throw new Error(`Couldn't update ${key}: it kept changing`);
};

/** Adds a new league to the registry, with its own id and invite code. */
export async function registerLeague(label: string): Promise<TestLeague> {
  const suffix = randomBytes(5).toString("hex");
  const league: TestLeague = {
    id: `e2e${suffix}`,
    name: `E2E ${label} ${suffix}`,
    inviteCode: Array.from({ length: 10 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join(""),
  };
  const createdAt = new Date().toISOString();
  // What POST /backend/leagues writes: season 1 in the league's namespace, then the registry record.
  const season = { id: 1, name: null, startDate: createdAt, endDate: null, isActive: true, mmr: DEFAULT_MMR };
  await setJson(`${prefix()}g:${league.id}:seasons`, [season]);
  await updateJson<object[]>(`${prefix()}groups`, (groups) => [...(groups ?? []), { ...league, keyPrefix: `g:${league.id}:`, createdAt }]);
  return league;
}

type Membership = { groupId: string; role: string };

/** Makes `userId`, already a member of league `leagueId`, its admin. */
export async function makeLeagueAdmin(userId: string, leagueId: string): Promise<void> {
  await updateJson<{ memberships: Membership[] }>(`${prefix()}auth:user:${userId}`, (user) => {
    if (!user?.memberships.some((m) => m.groupId === leagueId)) throw new Error(`User ${userId} isn't in league ${leagueId}`);
    return { ...user, memberships: user.memberships.map((m) => (m.groupId === leagueId ? { ...m, role: "admin" } : m)) };
  });
}

/**
 * Makes `userId` the admin of league `leagueId` the way creating it does
 * (POST /backend/leagues): a membership with no player (#332), and a place in
 * the league's member index.
 */
export async function makeCreator(userId: string, leagueId: string): Promise<void> {
  await updateJson<{ memberships: Membership[] }>(`${prefix()}auth:user:${userId}`, (user) => {
    if (!user) throw new Error(`No user ${userId}`);
    return { ...user, memberships: [...user.memberships.filter((m) => m.groupId !== leagueId), { groupId: leagueId, role: "admin" }] };
  });
  await updateJson<string[]>(`${prefix()}auth:group-members:${leagueId}`, (ids) => [...(ids ?? []).filter((id) => id !== userId), userId]);
}

type StoredSiteAdmin = { userId: string; addedBy: string; addedAt: string };

/** Makes `userId` a site admin, as if another site admin had added them. */
export async function makeSiteAdmin(userId: string): Promise<void> {
  await updateJson<StoredSiteAdmin[]>(`${prefix()}auth:site-admins`, (admins) => [
    ...(admins ?? []).filter((admin) => admin.userId !== userId),
    { userId, addedBy: "e2e", addedAt: new Date().toISOString() },
  ]);
}

const LEGACY_MOVE = "groups:legacy-move";

/**
 * Records a finished move of the legacy league to `league` (#413's script,
 * docs/move-legacy-league.md), as the script leaves it: from now on every
 * legacy league URL leads to `league` (#414). Only in *.serial.spec.ts, and
 * undone with undoLegacyMove() afterwards.
 */
export async function finishLegacyMove(league: TestLeague): Promise<void> {
  const at = new Date().toISOString();
  await setJson(`${prefix()}${LEGACY_MOVE}`, { id: league.id, name: league.name, inviteCode: league.inviteCode, startedAt: at, finishedAt: at });
}

/** Forgets the move again: the legacy league is back where it was for the other specs. */
export async function undoLegacyMove(): Promise<void> {
  const client = await connect();
  try {
    await client.del(`${prefix()}${LEGACY_MOVE}`);
  } finally {
    await client.quit();
  }
}
