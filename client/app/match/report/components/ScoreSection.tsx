"use client";

type ScoreSectionProps = {
  winnerScore: number;
  loserScore: number;
  onWinnerScoreChange: (value: number) => void;
  onLoserScoreChange: (value: number) => void;
};

export default function ScoreSection({
  winnerScore,
  loserScore,
  onWinnerScoreChange,
  onLoserScoreChange,
}: ScoreSectionProps) {
  return (
    <div className="space-y-3" data-name="score-section">
      <span className="text-sm font-semibold text-zinc-700">Score</span>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase text-zinc-500">
            Winner points
          </span>
          <input
            type="number"
            min={0}
            className="h-12 rounded-lg border border-zinc-300 px-4 text-base text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
            value={winnerScore}
            onChange={(event) => {
              const next = Number.parseInt(event.target.value, 10);
              onWinnerScoreChange(Number.isNaN(next) ? 0 : next);
            }}
          />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase text-zinc-500">
            Loser points
          </span>
          <input
            type="number"
            min={0}
            className="h-12 rounded-lg border border-zinc-300 px-4 text-base text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
            value={loserScore}
            onChange={(event) => {
              const next = Number.parseInt(event.target.value, 10);
              onLoserScoreChange(Number.isNaN(next) ? 0 : next);
            }}
          />
        </label>
      </div>
      <p className="text-xs text-zinc-500">
        Reminder: first to 11 and win by two. Adjust the points if the rally went long.
      </p>
    </div>
  );
}
