"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import CollapsiblePanel from "@/components/CollapsiblePanel";
import type { Match } from "@/lib/types";
import { useLeagueHref } from "@/components/league/useLeague";

type ActivityFeedProps = {
  matches: Match[];
  playerNames: Record<number, string>;
};

/** Matches a phone shows; wider screens show all of them. */
const PHONE_RECENT = 5;

function formatRelativeTime(iso: string): string {
  const now = Date.now();
  const then = new Date(iso).getTime();
  const diffMs = now - then;
  const diffSeconds = Math.floor(diffMs / 1000);
  const diffMinutes = Math.floor(diffSeconds / 60);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMinutes < 1) return "just now";
  if (diffMinutes < 60) return `${diffMinutes} min ago`;
  if (diffHours < 24) return `${diffHours} h ago`;
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 14) return "1 week ago";
  return `${Math.floor(diffDays / 7)} weeks ago`;
}

export default function ActivityFeed({ matches, playerNames }: ActivityFeedProps) {
  const toHref = useLeagueHref();
  if (matches.length === 0) return null;

  return (
    <CollapsiblePanel title="Recent activity" defaultOpen>
      <ul className="divide-y divide-border border-t border-border">
        {matches.map((match, index) => {
          const [p1id, p2id] = match.playerIds;
          const winnerId = match.winnerId;
          const loserId = p1id === winnerId ? p2id : p1id;
          const winnerName = playerNames[winnerId] ?? `Player ${winnerId}`;
          const loserName = playerNames[loserId] ?? `Player ${loserId}`;
          const winScore = match.scores[match.playerIds.indexOf(winnerId)] ?? 0;
          const loseScore = match.scores[match.playerIds.indexOf(loserId)] ?? 0;

          return (
            // Phones show five, so the page below the table stays short; History has the rest.
            <li
              key={match.id}
              className={cn("flex min-h-14 items-center justify-between gap-3 py-2", index >= PHONE_RECENT && "max-sm:hidden")}
            >
              <div className="min-w-0">
                <p className="break-words text-base text-foreground">
                  <span className="font-semibold">{winnerName}</span>
                  <span className="text-muted-foreground"> beat </span>
                  <span className="font-semibold">{loserName}</span>
                </p>
                <p className="text-sm text-muted-foreground">{formatRelativeTime(match.recordedAt)}</p>
              </div>
              <span className="shrink-0 font-stats text-base text-foreground">
                {winScore}–{loseScore}
              </span>
            </li>
          );
        })}
      </ul>
      <Link
        href={toHref("/history")}
        className="mt-1 flex min-h-11 items-center rounded-sm border-t border-border text-sm font-semibold text-highlight underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        All matches in History
      </Link>
    </CollapsiblePanel>
  );
}
