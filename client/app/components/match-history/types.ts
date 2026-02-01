export type DayFilterValue = "all" | "today" | "yesterday" | "last7" | "last30";

export type DayFilterRange = {
  start?: Date;
  end?: Date;
};

export type MatchDraft = {
  playerOneId: number | "";
  playerTwoId: number | "";
  playerOneScore: string;
  playerTwoScore: string;
  winnerId: number | "";
};
