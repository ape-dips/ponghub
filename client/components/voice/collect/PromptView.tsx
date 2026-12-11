import type { CollectPrompt } from "@/lib/voice/collectPrompts";

/** One result to read out, as a scoreboard: winner, score, loser. Several are numbered rows. */
export function PromptView({ prompt }: { prompt: CollectPrompt }) {
  const [only] = prompt.matches;
  if (prompt.matches.length === 1) {
    return (
      <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-4 rounded-2xl border border-border bg-card p-6 text-card-foreground sm:gap-8 sm:p-10">
        <span className="truncate py-1 text-right text-3xl leading-normal font-semibold sm:text-5xl">{only.winner}</span>
        <span className="font-stats text-5xl tabular-nums sm:text-7xl">
          {only.winnerScore}–{only.loserScore}
        </span>
        <span className="truncate py-1 text-3xl leading-normal font-semibold sm:text-5xl">{only.loser}</span>
      </div>
    );
  }
  return (
    <ol className="flex w-full flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground sm:p-6">
      {prompt.matches.map((match, index) => (
        <li key={index} className="grid grid-cols-[2rem_1fr_6ch_1fr] items-center gap-3 text-2xl sm:gap-6 sm:text-4xl">
          <span className="text-lg text-muted-foreground sm:text-2xl">{index + 1}</span>
          <span className="truncate text-right leading-normal font-semibold">{match.winner}</span>
          <span className="text-center font-stats tabular-nums">
            {match.winnerScore}–{match.loserScore}
          </span>
          <span className="truncate leading-normal font-semibold">{match.loser}</span>
        </li>
      ))}
    </ol>
  );
}
