"use client";

import Link from "next/link";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { Match } from "@/lib/types";
import { useState } from "react";

type ActivityFeedProps = {
  matches: Match[];
  playerNames: Record<number, string>;
};

export function formatRelativeTime(iso: string): string {
  const now = Date.now();
  const then = new Date(iso).getTime();
  const diffMs = now - then;
  const diffSeconds = Math.floor(diffMs / 1000);
  const diffMinutes = Math.floor(diffSeconds / 60);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMinutes < 1) return "just now";
  if (diffMinutes < 60) return `${diffMinutes} minute${diffMinutes === 1 ? "" : "s"} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours === 1 ? "" : "s"} ago`;
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 14) return "1 week ago";
  return `${Math.floor(diffDays / 7)} weeks ago`;
}

export default function ActivityFeed({ matches, playerNames }: ActivityFeedProps) {
  const [isOpen, setIsOpen] = useState(false);

  if (matches.length === 0) return null;

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <div className="rounded-2xl border border-border bg-card px-4 py-3">
        <CollapsibleTrigger asChild>
          <button
            className="flex w-full items-center justify-between text-sm font-semibold text-foreground hover:text-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Toggle recent activity feed"
          >
            <span>Recent activity</span>
            <span
              className="text-muted-foreground transition-transform duration-200"
              style={{ display: "inline-block", transform: isOpen ? "rotate(180deg)" : "rotate(0deg)" }}
              aria-hidden="true"
            >
              ▼
            </span>
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="mt-3 divide-y divide-border text-sm">
            {matches.map((match) => {
              const [p1id, p2id] = match.playerIds;
              const winnerId = match.winnerId;
              const loserId = p1id === winnerId ? p2id : p1id;
              const winnerName = playerNames[winnerId] ?? `Player ${winnerId}`;
              const loserName = playerNames[loserId] ?? `Player ${loserId}`;
              const winnerIndex = match.playerIds.indexOf(winnerId);
              const loserIndex = match.playerIds.indexOf(loserId);
              const winScore = match.scores[winnerIndex] ?? 0;
              const loseScore = match.scores[loserIndex] ?? 0;

              return (
                <li key={match.id} className="flex items-center justify-between gap-4 py-2">
                  <span className="text-foreground">
                    <span className="font-semibold">{winnerName}</span>
                    <span className="text-muted-foreground"> beat </span>
                    <span className="font-semibold">{loserName}</span>
                    <span className="ml-2 font-stats text-muted-foreground">
                      {winScore}–{loseScore}
                    </span>
                  </span>
                  <span className="shrink-0 font-stats text-xs text-muted-foreground">
                    {formatRelativeTime(match.recordedAt)}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 border-t border-border pt-3">
            <Link
              href="/history"
              className="text-xs font-semibold text-highlight underline-offset-4 hover:underline"
            >
              View all in History →
            </Link>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
