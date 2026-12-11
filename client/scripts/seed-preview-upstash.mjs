/**
 * Seeds preview: keys in Upstash using the REST API.
 * Requires KV_REST_API_URL and KV_REST_API_TOKEN env vars.
 *
 * Usage (pull production creds first):
 *   vercel env pull --environment production --yes .env.production.local
 *   pnpm redis:seed:preview
 *
 * Clean up with:
 *   vercel env pull --environment production --yes .env.production.local
 *   pnpm redis:unseed:preview
 */

const KV_URL = process.env.KV_REST_API_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN;
const KEY_PREFIX = "preview:";

if (!KV_URL || !KV_TOKEN) {
  console.error("Missing KV_REST_API_URL or KV_REST_API_TOKEN. Run: vercel env pull --environment production --yes .env.production.local");
  process.exitCode = 1;
  process.exit();
}

async function kvSet(key, value) {
  const res = await fetch(`${KV_URL}/set/${key}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${KV_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(value),
  });
  const data = await res.json();
  if (data.result !== "OK") throw new Error(`SET ${key} failed: ${JSON.stringify(data)}`);
}

// Norwegian names, since the office records matches by Norwegian voice.
const names = [
  "Marius", "Jørgen", "Aksel", "Ida", "Åse", "Øystein",
  "Kristoffer", "Stian", "Siri", "Bjørn", "Kaja", "Christian",
  "Tobias", "Morten M", "Mette", "Morten K", "Ingrid",
];

const toIso = (date) => new Date(date).toISOString();

const buildPlayers = () =>
  names.map((name, index) => ({
    id: index + 1,
    name,
    seasons: {},
    tournamentWinner: name === "Jørgen",
  }));

const buildMatches = () => {
  const matches = [];
  const totalMatches = (names.length * (names.length - 1)) / 2;
  const startTime = Date.now() - totalMatches * 5 * 60 * 1000;
  let matchId = 1;
  let offset = 0;

  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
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
      matchId++;
      offset += 5 * 60 * 1000;
    }
  }

  const streakPlayers = names
    .map((name, index) => ({ id: index + 1, name }))
    .sort(() => Math.random() - 0.5)
    .slice(0, 3);

  streakPlayers.forEach((player) => {
    const opponents = names
      .map((name, index) => ({ id: index + 1, name }))
      .filter((o) => o.id !== player.id)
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
      matchId++;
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
      mmr: { initialRating: 400, baseCoefficient: 32, minMargin: 2, maxMargin: 11 },
    },
    {
      id: 2,
      name: "Season 2",
      startDate: toIso(seasonOneEnd),
      endDate: toIso(seasonTwoEnd),
      isActive: true,
      mmr: { initialRating: 1000, baseCoefficient: 32, minMargin: 2, maxMargin: 11 },
    },
  ];
};

const seed = async () => {
  const players = buildPlayers();
  const matches = buildMatches();
  const seasons = buildSeasons();

  await kvSet(`${KEY_PREFIX}players`, players);
  await kvSet(`${KEY_PREFIX}matches`, matches);
  await kvSet(`${KEY_PREFIX}seasons`, seasons);

  console.info(
    `Seeded ${players.length} players, ${matches.length} matches, ${seasons.length} seasons into ${KV_URL} (prefix: "${KEY_PREFIX}").`,
  );
};

seed().catch((error) => {
  console.error("Failed to seed preview Upstash:", error);
  process.exitCode = 1;
});
