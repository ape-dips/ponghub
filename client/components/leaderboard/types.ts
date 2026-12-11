/** One player's line on the Leaderboard, computed server-side in app/(leaderboard)/page.tsx. */
export type LeaderboardRowData = {
  id: number;
  name: string;
  played: number;
  wins: number;
  losses: number;
  rating: number;
  uniqueOpponents: number;
  winRate: number;
  currentWinStreak: number;
  lastPlayedAt: string | null;
  tournamentWinner: boolean;
  eloDelta7d: number;
  /** Last five results, oldest first. */
  recentForm: boolean[];
};
