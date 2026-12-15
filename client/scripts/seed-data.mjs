// Datasets for seed-local-redis.mjs. Pure builders: give them a clock and a
// random source and they return the same players, matches and seasons every
// time (the visual and design suites preload a frozen clock and seeded random).
//
//   office  the sample league, tidy sample data (default; visual baselines use it)
//   stress  awkward data that provokes layout bugs: long, one-word and non-ASCII
//           names, a player with no matches, deuce scores, a long history
//   empty   an active season with no players or matches

export const DATASETS = ["office", "stress", "empty"];

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const toIso = (date) => new Date(date).toISOString();
export const MMR = { baseCoefficient: 32, minMargin: 2, maxMargin: 11 };

// Norwegian names, since the office records matches by Norwegian voice.
const OFFICE_PLAYERS = [
  "Marius",
  "Jørgen",
  "Aksel",
  "Ida",
  "Åse",
  "Øystein",
  "Kristoffer",
  "Stian",
  "Siri",
  "Bjørn",
  "Kaja",
  "Christian",
  "Tobias",
  "Morten M",
  "Mette",
  "Morten K",
  "Ingrid",
];

// Order matters for nothing but the ids. Index 0 never plays, index 1 plays once.
export const STRESS_NAMES = [
  "Nils Ingen Kamper",
  "Una Enkeltkamp",
  "Maximilian Alexander von Habsburg-Kristoffersen",
  "Wolfeschlegelsteinhausenbergerdorff",
  "Bo",
  "Li",
  "Bjørn Ærøe Åsheim",
  "Åse Kjærstad-Løvøy",
  "Ørjan",
  "Siobhán Ní Bhriain",
  "José María García-Fernández",
  "Nguyễn Văn An",
  "Anne-Marthe Gundersen Thorkildsen",
  "Zoë",
  "François",
  "Kari Nordmann",
  "Ola Nordmann",
  "Ingrid Haugen",
  "Lars Johansen",
  "Sofie Berg",
  "Magnus Olsen",
  "Emma Larsen",
  "Jonas Andersen",
  "Nora Pedersen",
  "Henrik Nilsen",
  "Ida Kristiansen",
  "Sander Jensen",
  "Thea Karlsen",
  "Mathias Hansen",
  "Maja Eriksen",
  "Elias Bakken",
  "Sara Solberg",
  "Oliver Moen",
  "Julie Strand",
  "Filip Lund",
  "Hedda Dahl",
  "Aksel Lie",
  "Vilde Holm",
  "Tobias Rød",
  "Live Sæther",
];

function office({ now, random }) {
  const players = OFFICE_PLAYERS.map((name, index) => ({
    id: index + 1,
    name,
    seasons: {},
    tournamentWinner: name === "Jørgen",
  }));

  const matches = [];
  const totalMatches = (OFFICE_PLAYERS.length * (OFFICE_PLAYERS.length - 1)) / 2;
  const startTime = now - totalMatches * 5 * MINUTE;
  let matchId = 1;
  let offset = 0;

  for (let i = 0; i < OFFICE_PLAYERS.length; i += 1) {
    for (let j = i + 1; j < OFFICE_PLAYERS.length; j += 1) {
      const playerOneId = i + 1;
      const playerTwoId = j + 1;
      const playerOneWins = random() >= 0.5;
      const loserScore = Math.floor(random() * 10);
      matches.push({
        id: matchId,
        recorded_at: toIso(startTime + offset),
        players: [playerOneId, playerTwoId],
        winner: playerOneWins ? playerOneId : playerTwoId,
        scores: playerOneWins ? [11, loserScore] : [loserScore, 11],
      });
      matchId += 1;
      offset += 5 * MINUTE;
    }
  }

  const everyone = () => OFFICE_PLAYERS.map((name, index) => ({ id: index + 1, name }));
  const streakPlayers = everyone()
    .sort(() => random() - 0.5)
    .slice(0, 3);
  for (const player of streakPlayers) {
    const opponents = everyone()
      .filter((opponent) => opponent.id !== player.id)
      .sort(() => random() - 0.5)
      .slice(0, 3);
    for (const opponent of opponents) {
      matches.push({
        id: matchId,
        recorded_at: toIso(startTime + offset),
        players: [player.id, opponent.id],
        winner: player.id,
        scores: [11, Math.floor(random() * 6)],
      });
      matchId += 1;
      offset += 5 * MINUTE;
    }
  }

  const seasonOneEnd = now - DAY;
  const seasons = [
    {
      id: 1,
      name: "Season 1",
      startDate: toIso(now - 30 * DAY),
      endDate: toIso(seasonOneEnd),
      isActive: false,
      seasonWinnerId: 3,
      mmr: { initialRating: 400, ...MMR },
    },
    {
      id: 2,
      name: "Season 2",
      startDate: toIso(seasonOneEnd),
      endDate: toIso(now + 21 * DAY),
      isActive: true,
      mmr: { initialRating: 1000, ...MMR },
    },
  ];
  return { players, matches, seasons };
}

/** Winner's and loser's points: mostly 11–x, about one in six a deuce game. */
function score(random) {
  if (random() < 0.17) {
    const loser = 10 + Math.floor(random() * 10);
    return [loser + 2, loser];
  }
  return [11, Math.floor(random() * 10)];
}

function stress({ now, random }) {
  const players = STRESS_NAMES.map((name, index) => ({
    id: index + 1,
    name,
    seasons: {},
    tournamentWinner: index === 2 || index === 3,
  }));

  const seasonOneStart = now - 60 * DAY;
  const seasonTwoStart = now - 28 * DAY;
  // Everyone but the first two plays; the second plays exactly once.
  const regulars = players.slice(2).map((p) => p.id);
  const pick = () => regulars[Math.floor(random() * regulars.length)];

  const matches = [];
  const record = (at, a, b) => {
    const aWins = random() < 0.5;
    const [won, lost] = score(random);
    matches.push({
      id: matches.length + 1,
      recorded_at: toIso(at),
      players: [a, b],
      winner: aWins ? a : b,
      scores: aWins ? [won, lost] : [lost, won],
    });
  };
  const series = (start, end, count) => {
    for (let i = 0; i < count; i += 1) {
      const a = pick();
      let b = pick();
      while (b === a) b = pick();
      record(start + ((end - start) * (i + 0.5)) / count, a, b);
    }
  };

  series(seasonOneStart, seasonTwoStart, 60);
  series(seasonTwoStart, now - DAY, 300);
  record(now - 2 * 60 * MINUTE, players[1].id, regulars[0]);

  const seasons = [
    {
      id: 1,
      name: "Season 1",
      startDate: toIso(seasonOneStart),
      endDate: toIso(seasonTwoStart),
      isActive: false,
      seasonWinnerId: 3,
      mmr: { initialRating: 1000, ...MMR },
    },
    {
      id: 2,
      name: "Season 2: Winter Championship Qualifiers",
      startDate: toIso(seasonTwoStart),
      endDate: toIso(now + 21 * DAY),
      isActive: true,
      mmr: { initialRating: 1000, ...MMR },
    },
  ];
  return { players, matches, seasons };
}

function empty({ now }) {
  const seasons = [
    {
      id: 1,
      name: "Season 1",
      startDate: toIso(now - 7 * DAY),
      endDate: toIso(now + 21 * DAY),
      isActive: true,
      mmr: { initialRating: 1000, ...MMR },
    },
  ];
  return { players: [], matches: [], seasons };
}

const builders = { office, stress, empty };

/** Players, matches and seasons for `name`, in the stored format. */
export function buildDataset(name, { now = Date.now(), random = Math.random } = {}) {
  const builder = Object.hasOwn(builders, name) ? builders[name] : undefined;
  if (!builder) throw new Error(`Unknown dataset "${name}". Use one of: ${DATASETS.join(", ")}`);
  return builder({ now, random });
}
