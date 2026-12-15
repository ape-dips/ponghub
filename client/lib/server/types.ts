type RawMatchupRecord = {
  wins: number;
  losses: number;
  lastPlayedAt?: string | null;
  lastMatchId?: number | null;
};

export type RawSeasonStats = {
  matchesPlayed: number;
  wins: number;
  losses: number;
  finalElo?: number | null;
  bestElo?: number | null;
  worstElo?: number | null;
  matchups?: Record<string, RawMatchupRecord>;
  winRate?: number;
};

export type PlayerRecord = {
  id: number;
  name: string;
  seasons: Record<string, RawSeasonStats>;
  tournamentWinner?: boolean;
  /** Off the Leaderboard, player lists and pickers, but kept in history (#332): set when its account leaves the league. Only ever true. */
  hidden?: true;
  stats?: unknown;
  season_1?: unknown;
  title?: unknown;
};
