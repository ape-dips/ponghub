export type PlayerIdentity = {
  id: number;
  name: string;
};

type PlayerAggregateStats = {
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
  seasonWinnerId?: number | null;
};

export type Player = PlayerIdentity & {
  seasons: Record<string, PlayerAggregateStats>;
  /**
   * Its account left the league (#332): kept in history, matches, head-to-heads
   * and tournaments, so no rating changes, but off the Leaderboard, the player
   * lists and the pickers (lib/listedPlayers.ts). Missing for everyone else.
   */
  hidden?: true;
};

type PlayerLastGame = {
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

type HeadToHeadLastGame = {
  matchId: number;
  playedAt: string;
  winnerId: number;
  winnerName: string;
  scores: [number, number];
};

export type HeadToHeadStats = {
  totalMatches?: number;
  playerOneWins?: number;
  playerTwoWins?: number;
  playerOneWinRate: number;
  playerTwoWinRate: number;
  lastGame: HeadToHeadLastGame | null;
};

export type MatchPreview = {
  playerOne: Player & { currentSeason: PlayerMatchupStats; currentSeasonId: number | string };
  playerTwo: Player & { currentSeason: PlayerMatchupStats; currentSeasonId: number | string };
  headToHead: HeadToHeadStats;
  seasonId: number | string;
};

export type Match = {
  id: number;
  recordedAt: string;
  playerIds: [number, number];
  winnerId: number;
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

type TournamentStatus = "active" | "completed";

export type TournamentFormat = "bo1" | "bo3" | "bo5" | "bo7";

/** A tournament's series lengths per stage. `group` only for groups tournaments. */
export type TournamentFormats = { group?: TournamentFormat; knockout: TournamentFormat; final: TournamentFormat };

export type TournamentMatch = {
  id: string;
  round: number;
  position: number;
  playerOneId: number | null;
  playerTwoId: number | null;
  winnerId?: number;
  scores?: [number, number][];
  format?: TournamentFormat;
  isBye: boolean;
  matchRecordIds?: number[];
  /** Missing means "knockout" (tournaments from before the group stage). */
  stage?: TournamentStage;
  /** Set on group-stage matches: the TournamentGroup id. */
  groupId?: string;
  /** The semifinal losers play for third. Sits in the final's round, position 1, outside the bracket's tree. */
  thirdPlace?: true;
};

export type Tournament = {
  id: string;
  name: string;
  createdAt: string;
  /** "completed" once the final and the third-place match (if any) are both decided. */
  status: TournamentStatus;
  participantIds: number[];
  matches: TournamentMatch[];
  /** The champion: set as soon as the final is decided. */
  winnerId?: number;
  /** Missing means "knockout". */
  kind?: TournamentKind;
  groups?: TournamentGroup[];
  advancePerGroup?: 1 | 2;
  /** Groups tournaments: group matches are played whenever the players can, so there is no Up next queue in the group stage. Missing means in rounds. */
  anyOrder?: true;
  /** "group" until every group match is decided, then "knockout". Missing means "knockout". */
  stage?: TournamentStage;
  /** Every match must be recorded at its stage's length. Missing means any length, picked per match. */
  formats?: TournamentFormats;
};

export type CreateTournamentRequest = {
  name: string;
  participantIds: number[];
  kind?: TournamentKind;
  /** Groups tournaments only. Default ceil(participants / 4). */
  groupCount?: number;
  /** Groups tournaments only. Default 2. */
  advancePerGroup?: 1 | 2;
  /** Groups tournaments only: play group matches in any order. Default false. */
  anyOrder?: boolean;
  /** Series lengths per stage. Default: none, picked per match. */
  formats?: TournamentFormats;
};

export type UpdateTournamentRequest = {
  /** null goes back to picking the length per match. */
  formats: TournamentFormats | null;
};

export type TournamentKind = "knockout" | "groups";
export type TournamentStage = "group" | "knockout";

/** id "A", name "Group A"; playerIds in seed order. */
export type TournamentGroup = { id: string; name: string; playerIds: number[] };

/** One row of a group table, from groupStandings() in lib/tournamentGroups.ts. */
export type GroupStanding = {
  playerId: number;
  rank: number;
  played: number;
  won: number;
  lost: number;
  gamesWon: number;
  gamesLost: number;
  pointsWon: number;
  pointsLost: number;
};

export type RecordTournamentMatchRequest = {
  winnerId: number;
  scores: [number, number][];
  format: TournamentFormat;
};
