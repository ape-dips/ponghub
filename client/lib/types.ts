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

export type Player = PlayerIdentity & {
  season_1: PlayerAggregateStats;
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
  playerOne: Omit<Player, "season_1"> & { season_1: PlayerMatchupStats };
  playerTwo: Omit<Player, "season_1"> & { season_1: PlayerMatchupStats };
  headToHead: HeadToHeadStats;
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
