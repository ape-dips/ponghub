export type PlayerIdentity = {
  id: number;
  name: string;
};

export type PlayerAchievementDefinition = {
  id: string;
  name: string;
  description: string;
  target?: number;
};

export type PlayerAggregateStats = {
  matchesPlayed: number;
  wins: number;
  losses: number;
  winRate: number;
  matchups?: PlayerMatchup[];
  finalElo?: number | null;
  bestElo?: number | null;
  worstElo?: number | null;
};

export type PlayerMatchup = {
  opponentId: number;
  opponentName: string;
  wins: number;
  losses: number;
  total: number;
  winRate: number;
  lastPlayedAt: string | null;
  lastMatchId: number | null;
};

export type MmrConfig = {
  initialRating: number;
  baseCoefficient: number;
  minMargin: number;
  maxMargin: number;
};

export type Season = {
  id: number;
  name: string | null;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
  mmr: MmrConfig;
};

export type Player = PlayerIdentity & {
  seasons: Record<string, PlayerAggregateStats>;
  achievement_unlocked: string[];
  achievements: PlayerAchievementDefinition[];
};

export type PlayerLastGame = {
  matchId: number;
  playedAt: string;
  opponent: Player | null;
  didWin: boolean;
  playerScore: number | null;
  opponentScore: number | null;
};

export type PlayerMatchupStats = {
  wins: number;
  losses: number;
  lastGame: PlayerLastGame | null;
};

export type HeadToHeadLastGame = {
  matchId: number;
  playedAt: string;
  winnerId: number;
  winnerName: string;
  scores: [number, number];
};

export type HeadToHeadStats = {
  totalMatches: number;
  playerOneWins: number;
  playerTwoWins: number;
  lastGame: HeadToHeadLastGame | null;
};

export type MatchPreview = {
  playerOne: Player & { currentSeason: PlayerMatchupStats; currentSeasonId: number | string };
  playerTwo: Player & { currentSeason: PlayerMatchupStats; currentSeasonId: number | string };
  headToHead: HeadToHeadStats;
  seasonId: number | string;
};

export type MatchRecord = {
  id: number;
  played_at: string;
  players: [number, number];
  winner: number;
  scores: [number, number];
};

export type CreateMatchRequest = {
  playerOneId: number;
  playerTwoId: number;
  winnerId: number;
  scores: [number, number];
};

export type UpdateMatchRequest = CreateMatchRequest & {
  playedAt?: string;
};
