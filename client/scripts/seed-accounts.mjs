// Accounts and leagues for the seed datasets (#327), so the account and settings
// pages have something to show with NEXT_PUBLIC_TOGGLE_ACCOUNTS=true. Pure
// builders, like seed-data.mjs: the same clock gives the same records, and they
// never touch Math.random, so the legacy league's data (which the visual suite
// freezes) stays exactly as it was. seed-auth-users.mjs writes the accounts with
// an email into Better Auth's Postgres, seed-writer.mjs their records in Redis.
//
// Every account with an email signs in with SEED_PASSWORD. It is public (README, docs/accounts.md):
// local data only (the preview seed writes no accounts, #398). Ids start with "seed-", which is how the writer
// finds and replaces the previous seed's accounts and leagues and leaves
// everything else alone.
//
//   office  the accounts in SEED_ACCOUNTS, the legacy league (Tromsø) and
//           Lunsjligaen with its own players and matches
//   stress  the same, plus 40 members with awkward names in Tromsø, and a
//           second league with a 59-character name
//   empty   one account (a site admin) in no league

import { DATASETS, MMR, STRESS_NAMES } from "./seed-data.mjs";

export const SEED_PASSWORD = "ponghub-seed";
export const SEED_ID_PREFIX = "seed-";
export const LEGACY_ID = "legacy";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const toIso = (date) => new Date(date).toISOString();

const LUNSJ = { id: "seed-lunsj", name: "Lunsjligaen", inviteCode: "smashserve" };
const LONG = {
  id: "seed-torsdag",
  name: "Torsdagsligaen for spesielt interesserte bordtennisspillere",
  inviteCode: "servexyz23",
};

/**
 * The accounts every dataset but `empty` has. `leagues` maps a league id to the
 * role; "lunsj" stands for the dataset's second league. Kristoffer has no email:
 * an account made with GitHub before Better Auth (#268), like production may
 * have. Better Auth's account table has no GitHub row for him (Better Auth
 * documents no way to write one outside the GitHub flow, #359), so he can't sign
 * in; he shows in member lists all the same.
 */
const SEED_ACCOUNTS = [
  { id: "seed-marius", name: "Marius", email: "siteadmin@example.com", siteAdmin: true, leagues: { legacy: "admin" } },
  { id: "seed-ida", name: "Ida", email: "admin@example.com", leagues: { legacy: "admin", lunsj: "member" } },
  { id: "seed-jorgen", name: "Jørgen", email: "lunsj-admin@example.com", leagues: { lunsj: "admin", legacy: "member" } },
  { id: "seed-siri", name: "Siri", email: "member@example.com", leagues: { legacy: "member", lunsj: "member" } },
  { id: "seed-aase", name: "Åse", email: "aase@example.com", leagues: { legacy: "member" } },
  { id: "seed-stian", name: "Stian", email: "stian@example.com", leagues: { lunsj: "member" } },
  { id: "seed-kaja", name: "Kaja", email: "noleague@example.com", leagues: {} },
  { id: "seed-kristoffer", name: "Kristoffer", leagues: { legacy: "member" } },
];

const LUNSJ_PLAYERS = ["Jørgen", "Siri", "Stian", "Ida", "Thea", "Sander"];

/** mulberry32: the second league's matches are the same on every seed. */
function prng(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A league's own data: players, a double round robin over the last two weeks, one active season. */
function leagueData(league, names, now) {
  const random = prng(0x1ea9);
  const players = names.map((name, index) => ({ id: index + 1, name, seasons: {}, tournamentWinner: false }));
  const pairs = [];
  for (let round = 0; round < 2; round += 1) {
    for (let a = 1; a <= players.length; a += 1) {
      for (let b = a + 1; b <= players.length; b += 1) pairs.push([a, b]);
    }
  }
  const start = now - 14 * DAY;
  const matches = pairs.map(([a, b], index) => {
    const aWins = random() < 0.5;
    const lost = Math.floor(random() * 10);
    return {
      id: index + 1,
      recorded_at: toIso(start + ((now - start - DAY) * (index + 0.5)) / pairs.length),
      players: [a, b],
      winner: aWins ? a : b,
      scores: aWins ? [11, lost] : [lost, 11],
    };
  });
  const seasons = [
    {
      id: 1,
      name: "Season 1",
      startDate: toIso(start - DAY),
      endDate: toIso(now + 30 * DAY),
      isActive: true,
      mmr: { initialRating: 1000, ...MMR },
    },
  ];
  return {
    record: { id: league.id, keyPrefix: `g:${league.id}:`, name: league.name, inviteCode: league.inviteCode, createdAt: toIso(start - DAY) },
    players,
    matches,
    seasons,
  };
}

/**
 * A user record as lib/server/accounts/storage.ts reads it. An account with an
 * email is a Better Auth user (betterAuth: true): the writer leaves the email out
 * of Redis, where findUser() adds Postgres'. In the second league an account is linked to the player with its name
 * (#332); in Tromsø nobody is linked yet, like production when accounts arrive.
 */
function userRecord(account, secondLeagueId, createdAt, secondNames = []) {
  const memberships = Object.entries(account.leagues).map(([league, role]) => {
    const playerId = league === "lunsj" ? secondNames.indexOf(account.name) + 1 : 0;
    return { groupId: league === "lunsj" ? secondLeagueId : league, role, ...(playerId > 0 ? { playerId } : {}) };
  });
  return {
    id: account.id,
    name: account.name,
    ...(account.email ? { email: account.email, betterAuth: true } : {}),
    createdAt: toIso(createdAt),
    memberships,
  };
}

const stressMembers = (now) =>
  STRESS_NAMES.map((name, index) => {
    const n = String(index + 1).padStart(2, "0");
    return { id: `seed-stress-${n}`, name, email: `stress-${n}@example.com`, leagues: { legacy: "member" }, joined: now - (index + 1) * MINUTE };
  });

/**
 * The dataset's accounts and leagues:
 * - users: records as findUser() answers them, oldest first: with the email, which only Better Auth stores
 * - leagues: the leagues besides the legacy one, each with its registry record and data
 * - siteAdmins: the stored site admins (auth:site-admins)
 */
export function buildAccounts(name, { now = Date.now() } = {}) {
  if (!DATASETS.includes(name)) throw new Error(`Unknown dataset "${name}". Use one of: ${DATASETS.join(", ")}`);
  if (name === "empty") {
    const [marius] = SEED_ACCOUNTS;
    return {
      users: [userRecord({ ...marius, leagues: {} }, null, now - 7 * DAY)],
      leagues: [],
      siteAdmins: [{ userId: marius.id, addedBy: marius.id, addedAt: toIso(now - 7 * DAY) }],
    };
  }
  const stress = name === "stress";
  const second = stress ? LONG : LUNSJ;
  const names = stress ? STRESS_NAMES.slice(0, 8) : LUNSJ_PLAYERS;
  const accounts = [...SEED_ACCOUNTS.map((a, i) => ({ ...a, joined: now - (30 - i) * DAY })), ...(stress ? stressMembers(now - DAY) : [])];
  const users = accounts.map((account) => userRecord(account, second.id, account.joined, names));
  const siteAdmins = accounts
    .filter((a) => a.siteAdmin)
    .map((a) => ({ userId: a.id, addedBy: a.id, addedAt: toIso(a.joined) }));
  return { users, leagues: [leagueData(second, names, now)], siteAdmins };
}
