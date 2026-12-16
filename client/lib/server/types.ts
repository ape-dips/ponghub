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
  /** The name it had before it was linked to an account (#343), given back when it is unlinked. Players linked before #343 have none. */
  nameBeforeLink?: string;
  stats?: unknown;
  season_1?: unknown;
  title?: unknown;
};
