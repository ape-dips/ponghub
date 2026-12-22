"use client";

import type { ReactNode } from "react";
import type { MmrConfig } from "@/lib/types";
import type { SeasonStatus } from "@/lib/seasonStatus";
import type { CombinedLeague } from "@/lib/leaderboardRows";
import { cn } from "@/lib/utils";
import LeaderboardSettings from "../LeaderboardSettings";
import PageWrapper from "../PageWrapper";
import HiddenPlayers from "./HiddenPlayers";
import LeaderboardKey from "./LeaderboardKey";
import LastMatchNote from "./LastMatchNote";
import LeaderboardTable from "./LeaderboardTable";
import SeasonStatusLine from "./SeasonStatusLine";
import type { LeaderboardRowData } from "./types";
import { useYourRowKeys } from "./useYouInView";
import { yourLastMatch } from "@/lib/leaderboardYou";

type LeaderboardClientProps = {
  /** A league's own Leaderboard (`/league/<id>`) names its league under the heading (#425). */
  leagueName?: string;
  tableRows: LeaderboardRowData[];
  /** Players the display settings hide. */
  hiddenCount: number;
  seasonStatus: SeasonStatus | null;
  leaderboardTotalsVisible: boolean;
  placementRulesActive: boolean;
  streakThreshold: number;
  mmrConfig?: MmrConfig;
  lastPlayedCutoff: number;
  seasonWinsByPlayerId: Record<string, number[]>;
  /** Recent matches and the last 7 days: beside the table from `lg`, under it on smaller screens. */
  sideContent?: ReactNode;
  /** The combined Leaderboard (#333): its leagues, a line in place of the season's status and what goes above the table. */
  leagues?: CombinedLeague[];
  note?: string;
  aboveTable?: ReactNode;
  /** Phones show every row, as this device's saved choice (#427). */
  showAllOnPhones?: boolean;
};

export default function LeaderboardClient({
  leagueName,
  tableRows,
  hiddenCount,
  seasonStatus,
  leaderboardTotalsVisible,
  placementRulesActive,
  streakThreshold,
  mmrConfig,
  lastPlayedCutoff,
  seasonWinsByPlayerId,
  sideContent,
  leagues,
  note,
  aboveTable,
  showAllOnPhones,
}: LeaderboardClientProps) {
  const empty = tableRows.length === 0;
  // What your last match did (#410), for a while after it; nothing signed out.
  const yours = useYourRowKeys(leagues !== undefined);
  const lastMatch = yourLastMatch(tableRows, yours);
  const board = (
    <div
      className={cn(
        "grid items-start gap-6",
        sideContent && "lg:grid-cols-[minmax(0,1fr)_18rem]",
      )}
    >
      <section
        aria-labelledby="leaderboard-rankings-heading"
        className="flex min-w-0 flex-col gap-2 md:rounded-2xl md:border md:border-border md:bg-card md:p-4 xl:p-6"
      >
        <h2 id="leaderboard-rankings-heading" className="sr-only">
          Rankings
        </h2>
        <div className="flex min-h-11 items-center gap-2">
          {note ? (
            <p className="min-w-0 text-sm text-muted-foreground">{note}</p>
          ) : (
            <SeasonStatusLine status={seasonStatus} />
          )}
          {/* No record button here: the Record tab (phone) and the header's Record match
                (desktop) are the one way to record, on every page. */}
          <LastMatchNote match={lastMatch} />
          <div className="ml-auto flex items-center gap-1">
            <LeaderboardSettings placementRulesActive={placementRulesActive} />
          </div>
        </div>
        <HiddenPlayers
          hiddenCount={hiddenCount}
          shownCount={tableRows.length}
        />
        {empty && hiddenCount === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">
            No matches recorded yet.
          </p>
        ) : null}
        {empty ? null : (
          <>
            <LeaderboardTable
              rows={tableRows}
              totalsVisible={leaderboardTotalsVisible}
              streakThreshold={streakThreshold}
              lastPlayedCutoff={lastPlayedCutoff}
              seasonWinsByPlayerId={seasonWinsByPlayerId}
              mmrConfig={mmrConfig}
              leagues={leagues}
              showAllOnPhones={showAllOnPhones}
            />
            <LeaderboardKey />
          </>
        )}
      </section>
      {sideContent ? (
        <div className="flex min-w-0 flex-col gap-4">{sideContent}</div>
      ) : null}
    </div>
  );
  return (
    <PageWrapper title="Leaderboard" leagueName={leagueName} className="max-w-6xl">
      {aboveTable ? (
        <div className="flex flex-col gap-6">
          {aboveTable}
          {board}
        </div>
      ) : (
        board
      )}
    </PageWrapper>
  );
}
