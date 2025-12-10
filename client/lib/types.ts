export type PlayerIdentity = {
  id: number;
  name: string;
};

export type PlayerTitle = {
  id: string;
  name: string;
  owner?: number;
  description?: string;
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
};

export type Player = PlayerIdentity & {
  stats: PlayerAggregateStats;
  achievement_unlocked: string[];
  achievements: PlayerAchievementDefinition[];
  title: PlayerTitle | null;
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
  playerOne: Omit<Player, "stats"> & { stats: PlayerMatchupStats };
  playerTwo: Omit<Player, "stats"> & { stats: PlayerMatchupStats };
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
