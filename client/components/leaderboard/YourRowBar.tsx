"use client";

import { useEffect } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import type { LeaderboardRowData } from "@/lib/leaderboardRows";
import { cn } from "@/lib/utils";
import { BAR_ID, YOUR_ROW_ID, usePinnedBar } from "./useYouInView";

/**
 * Your row pinned as a small bar while it's off-screen (#410): "You #23 1017",
 * just above the phone tab bar (at the bottom from `lg`), linking to the row.
 * As wide as what it says, so it covers as little of the table as it can.
 * It's always laid out, hidden until needed, so the hook can measure its line;
 * hidden, it's out of the tab order and the accessibility tree. While it shows,
 * toasts and focus scrolling keep clear of it (`data-pinned-bar`, globals.css).
 * On the combined Leaderboard it names the league of that row.
 */
export default function YourRowBar({ row }: { row: LeaderboardRowData }) {
  const direction = usePinnedBar();
  const shown = direction !== null;

  useEffect(() => {
    if (!shown) return;
    document.documentElement.setAttribute("data-pinned-bar", "");
    return () => document.documentElement.removeAttribute("data-pinned-bar");
  }, [shown]);

  const Arrow = direction === "up" ? ArrowUp : ArrowDown;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-(--pinned-bar-bottom) z-30 px-4">
      <a
        id={BAR_ID}
        href={`#${YOUR_ROW_ID}`}
        data-shown={shown}
        className={cn(
          "pointer-events-auto mx-auto flex h-(--pinned-bar-height) w-fit max-w-full items-center gap-3 rounded-full border border-border bg-popover px-4 text-popover-foreground shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-ring",
          "invisible opacity-0 transition-[opacity,visibility] duration-150 motion-reduce:transition-none data-[shown=true]:visible data-[shown=true]:opacity-100",
        )}
      >
        <span className="shrink-0 rounded-sm border border-primary px-1.5 font-stats text-xs font-semibold uppercase tracking-widest text-highlight">
          You
        </span>{" "}
        <span className="shrink-0 font-stats text-base">#{row.rank}</span>{" "}
        {row.league ? (
          <>
            <span title={row.league.name} className="min-w-0 truncate text-sm text-muted-foreground">
              {row.league.name}
            </span>{" "}
          </>
        ) : null}
        <span className="shrink-0 font-stats text-base">
          {Math.round(row.rating)}
          <span className="sr-only"> ELO</span>
        </span>
        <Arrow className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </a>
    </div>
  );
}
