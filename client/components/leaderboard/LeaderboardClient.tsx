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

type LeaderboardBoardProps = {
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
  /** The one league All leagues shows alone (#476): the League column is left out and the season line links into it. */
  soleLeague?: boolean;
  /** Phones show every row, as this device's saved choice (#427). */
  showAllOnPhones?: boolean;
};

type LeaderboardClientProps = LeaderboardBoardProps & {
  /** A league's own Leaderboard (`/league/<id>`) names its league under the heading (#425). */
  leagueName?: string;
  aboveTable?: ReactNode;
};

/** The rankings with the season line and settings above them, and the recent matches beside them: a page's content, without the page. */
export function LeaderboardBoard({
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
  soleLeague,
  showAllOnPhones,
}: LeaderboardBoardProps) {
  const empty = tableRows.length === 0;
  // What your last match did (#410), for a while after it; nothing signed out.
  const yours = useYourRowKeys(leagues !== undefined);
  const lastMatch = yourLastMatch(tableRows, yours);
  return (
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
            <SeasonStatusLine status={seasonStatus} leagueId={soleLeague ? leagues?.[0]?.id : undefined} />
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
              leagueColumn={soleLeague ? false : undefined}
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
}

export default function LeaderboardClient({ leagueName, aboveTable, ...board }: LeaderboardClientProps) {
  return (
    <PageWrapper title="Leaderboard" leagueName={leagueName} className="max-w-6xl">
      {aboveTable ? (
        <div className="flex flex-col gap-6">
          {aboveTable}
          <LeaderboardBoard {...board} />
        </div>
      ) : (
        <LeaderboardBoard {...board} />
      )}
    </PageWrapper>
  );
}
