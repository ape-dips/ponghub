"use client";

import type { ReactNode } from "react";
import type { MmrConfig } from "@/lib/types";
import LeaderboardSettings from "../LeaderboardSettings";
import PageWrapper from "../PageWrapper";
import LeaderboardTable from "./LeaderboardTable";
import type { LeaderboardRowData } from "./types";

type LeaderboardClientProps = {
  tableRows: LeaderboardRowData[];
  seasonCountdown: string | null;
  leaderboardTotalsVisible: boolean;
  placementRulesActive: boolean;
  streakThreshold: number;
  mmrConfig?: MmrConfig;
  lastPlayedCutoff: number;
  seasonWinsByPlayerId: Record<number, number[]>;
  /** Shown under the table: the week's recap and recent matches. */
  bottomContent?: ReactNode;
};

export default function LeaderboardClient({
  tableRows,
  seasonCountdown,
  leaderboardTotalsVisible,
  placementRulesActive,
  streakThreshold,
  mmrConfig,
  lastPlayedCutoff,
  seasonWinsByPlayerId,
  bottomContent,
}: LeaderboardClientProps) {
  return (
    <PageWrapper title="Leaderboard" className="max-w-6xl">
      <section
        aria-labelledby="leaderboard-rankings-heading"
        className="flex flex-col gap-2 md:rounded-2xl md:border md:border-border md:bg-card md:p-4 lg:p-6"
      >
        <h2 id="leaderboard-rankings-heading" className="sr-only">
          Rankings
        </h2>
        <div className="flex items-center gap-2">
          {seasonCountdown ? (
            <span className="rounded-full bg-muted px-3 py-1 font-stats text-sm text-muted-foreground">
              {seasonCountdown}
            </span>
          ) : null}
          {/* No record button here: the Record tab (phone) and the header's Record match
              (desktop) are the one way to record, on every page. */}
          <div className="ml-auto flex items-center gap-1">
            <LeaderboardSettings placementRulesActive={placementRulesActive} />
          </div>
        </div>
        <LeaderboardTable
          rows={tableRows}
          totalsVisible={leaderboardTotalsVisible}
          streakThreshold={streakThreshold}
          lastPlayedCutoff={lastPlayedCutoff}
          seasonWinsByPlayerId={seasonWinsByPlayerId}
          mmrConfig={mmrConfig}
        />
      </section>

      {bottomContent}
    </PageWrapper>
  );
}
