import { createClient } from "redis";

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";
// PONGHUB_KEY_PREFIX is the per-worktree namespace (see worktree-env.mjs).
const KEY_PREFIX = process.env.PONGHUB_KEY_PREFIX ?? process.env.KEY_PREFIX ?? "";
// --if-empty: leave existing data alone (used by scripts/dev.mjs on startup).
const IF_EMPTY = process.argv.includes("--if-empty");

const cast = [
  "Michael",
  "Dwight",
  "Jim",
  "Pam",
  "Angela",
  "Oscar",
  "Kevin",
  "Stanley",
  "Phyllis",
  "Creed",
  "Kelly",
  "Ryan",
  "Toby",
  "Andy",
  "Meredith",
  "Darryl",
  "Erin",
];

const toIso = (date) => new Date(date).toISOString();

const buildPlayers = () =>
  cast.map((name, index) => ({
    id: index + 1,
    name,
    seasons: {},
    tournamentWinner: name === "Dwight",
  }));

const buildMatches = () => {
  const matches = [];
  const totalMatches = (cast.length * (cast.length - 1)) / 2;
  const startTime = Date.now() - totalMatches * 5 * 60 * 1000;
  let matchId = 1;
  let offset = 0;

  for (let i = 0; i < cast.length; i += 1) {
    for (let j = i + 1; j < cast.length; j += 1) {
      const playerOneId = i + 1;
      const playerTwoId = j + 1;
      const playerOneWins = Math.random() >= 0.5;
      const winnerId = playerOneWins ? playerOneId : playerTwoId;
      const loserScore = Math.floor(Math.random() * 10);
      const scores = playerOneWins ? [11, loserScore] : [loserScore, 11];

      matches.push({
        id: matchId,
        recorded_at: toIso(startTime + offset),
        players: [playerOneId, playerTwoId],
        winner: winnerId,
        scores,
      });

      matchId += 1;
      offset += 5 * 60 * 1000;
    }
  }

  const streakPlayers = cast
    .map((name, index) => ({ id: index + 1, name }))
    .sort(() => Math.random() - 0.5)
    .slice(0, 3);

  streakPlayers.forEach((player) => {
    const opponents = cast
      .map((name, index) => ({ id: index + 1, name }))
      .filter((opponent) => opponent.id !== player.id)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);

    opponents.forEach((opponent) => {
      matches.push({
        id: matchId,
        recorded_at: toIso(startTime + offset),
        players: [player.id, opponent.id],
        winner: player.id,
        scores: [11, Math.floor(Math.random() * 6)],
      });

      matchId += 1;
      offset += 5 * 60 * 1000;
    });
  });

  return matches;
};

const buildSeasons = () => {
  const now = Date.now();
  const seasonOneStart = now - 30 * 24 * 60 * 60 * 1000;
  const seasonOneEnd = now - 1 * 24 * 60 * 60 * 1000;
  const seasonTwoEnd = now + 21 * 24 * 60 * 60 * 1000;

  return [
    {
      id: 1,
      name: "Season 1",
      startDate: toIso(seasonOneStart),
      endDate: toIso(seasonOneEnd),
      isActive: false,
      seasonWinnerId: 3,
      mmr: {
        initialRating: 400,
        baseCoefficient: 32,
        minMargin: 2,
        maxMargin: 11,
      },
    },
    {
      id: 2,
      name: "Season 2",
      startDate: toIso(seasonOneEnd),
      endDate: toIso(seasonTwoEnd),
      isActive: true,
      mmr: {
        initialRating: 1000,
        baseCoefficient: 32,
        minMargin: 2,
        maxMargin: 11,
      },
    },
  ];
};

const seed = async () => {
  const client = createClient({ url: REDIS_URL });

  try {
    await client.connect();

    if (IF_EMPTY && (await client.exists(`${KEY_PREFIX}players`))) {
      return;
    }

    const players = buildPlayers();
    const matches = buildMatches();
    const seasons = buildSeasons();

    await client.set(`${KEY_PREFIX}players`, JSON.stringify(players));
    await client.set(`${KEY_PREFIX}matches`, JSON.stringify(matches));
    await client.set(`${KEY_PREFIX}seasons`, JSON.stringify(seasons));

    console.info(
      `Seeded ${players.length} players and ${matches.length} matches into ${REDIS_URL} (prefix: "${KEY_PREFIX}").`,
    );
  } finally {
    await client.disconnect();
  }
};

seed().catch((error) => {
  console.error("Failed to seed local Redis:", error);
  process.exitCode = 1;
});
