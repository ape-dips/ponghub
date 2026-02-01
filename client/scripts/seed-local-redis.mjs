import { createClient } from "redis";

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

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
    achievement_unlocked: [],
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
        played_at: toIso(startTime + offset),
        players: [playerOneId, playerTwoId],
        winner: winnerId,
        scores,
      });

      matchId += 1;
      offset += 5 * 60 * 1000;
    }
  }

  return matches;
};

const buildSeasons = () => [
  {
    id: 1,
    name: "Season 1",
    startDate: toIso(Date.now()),
    endDate: null,
    isActive: true,
    mmr: {
      initialRating: 400,
      baseCoefficient: 32,
      minMargin: 2,
      maxMargin: 11,
    },
  },
];

const seed = async () => {
  const client = createClient({ url: REDIS_URL });

  try {
    await client.connect();

    const players = buildPlayers();
    const matches = buildMatches();
    const seasons = buildSeasons();

    await client.set("players", JSON.stringify(players));
    await client.set("matches", JSON.stringify(matches));
    await client.set("achievements", JSON.stringify([]));
    await client.set("seasons", JSON.stringify(seasons));

    console.info(
      `Seeded ${players.length} players and ${matches.length} matches into ${REDIS_URL}.`,
    );
  } finally {
    await client.disconnect();
  }
};

seed().catch((error) => {
  console.error("Failed to seed local Redis:", error);
  process.exitCode = 1;
});
