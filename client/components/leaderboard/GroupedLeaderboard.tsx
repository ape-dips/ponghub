"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { useSessionStatus, useSignedInUser } from "@/components/auth/AccountContext";
import { boardsToShow, leagueSections, type LeagueBoard, type LeagueSection } from "@/lib/leaderboardGroups";
import { leagueHref } from "@/lib/leaguePaths";
import { yourLastMatch } from "@/lib/leaderboardYou";
import LeaderboardSettings from "../LeaderboardSettings";
import PageWrapper from "../PageWrapper";
import HiddenPlayers from "./HiddenPlayers";
import LastMatchNote from "./LastMatchNote";
import { LeaderboardBoard } from "./LeaderboardClient";
import LeaderboardKey from "./LeaderboardKey";
import LeaderboardTable from "./LeaderboardTable";
import { useYourRowKeys } from "./useYouInView";

type GroupedLeaderboardProps = {
  /** Every league's rows after the display settings, ranked within the league. */
  boards: LeagueBoard[];
  leaderboardTotalsVisible: boolean;
  placementRulesActive: boolean;
  streakThreshold: number;
  lastPlayedCutoff: number;
  /** Past seasons won, by row key (leaderboardRowKey). */
  seasonWins: Record<string, number[]>;
  /** Phones show every row, as this device's saved choice (#427): used when one league is shown alone. */
  showAllOnPhones?: boolean;
  /**
   * The signed-in user's leagues as the server read them from the session: what
   * the first render shows, so nothing jumps when the browser has loaded it too.
   * Null signed out. The browser's own session takes over once it has loaded.
   */
  memberships: LeagueMembership[] | null;
  /** The join entry for someone in no league. */
  aboveTable?: ReactNode;
};

type LeagueMembership = { leagueId: string; playerId?: number };

type SectionProps = Omit<GroupedLeaderboardProps, "boards" | "aboveTable" | "placementRulesActive" | "memberships"> & {
  section: LeagueSection;
  yours: ReadonlySet<string>;
};

const linkFocus = "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** One league: its name linking to its Leaderboard, its top 5 and your row, and Show all when there are more. */
function LeagueTable({ section, yours, ...display }: SectionProps) {
  const { league, rows, shown, hiddenCount } = section;
  const href = leagueHref(league.id, "/");
  const headingId = `league-${league.id}-heading`;
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-2 md:rounded-2xl md:border md:border-border md:bg-card md:p-4 xl:p-6"
    >
      <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id={headingId} className="min-w-0 text-lg font-semibold break-words text-foreground">
          <Link href={href} className={`inline-flex min-h-11 items-center gap-1 underline-offset-4 hover:underline lg:min-h-0 ${linkFocus}`}>
            {league.name}
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </h2>
        <LastMatchNote match={yourLastMatch(rows, yours)} />
      </div>
      {rows.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">
          {hiddenCount > 0 ? "No players match the display settings." : "No matches recorded yet."}
        </p>
      ) : (
        <LeaderboardTable
          rows={shown}
          totalsVisible={display.leaderboardTotalsVisible}
          streakThreshold={display.streakThreshold}
          lastPlayedCutoff={display.lastPlayedCutoff}
          seasonWinsByPlayerId={display.seasonWins}
          leagues={[league]}
          leagueColumn={false}
          tableId={`league-${league.id}-rankings`}
          pinYourRow={false}
        />
      )}
      {rows.length > shown.length ? (
        <Link
          href={href}
          className={`flex min-h-11 w-full items-center justify-center rounded-md border border-border text-sm font-semibold text-foreground hover:bg-muted/60 lg:min-h-9 ${linkFocus}`}
        >
          Show all {rows.length} players
        </Link>
      ) : null}
    </section>
  );
}

type SectionsProps = Omit<GroupedLeaderboardProps, "boards" | "aboveTable" | "showAllOnPhones" | "memberships"> & {
  sections: LeagueSection[];
  yours: ReadonlySet<string>;
  hiddenCount: number;
  shownCount: number;
};

/** The settings and a section per league. */
function LeagueSections({ sections, yours, hiddenCount, shownCount, placementRulesActive, ...display }: SectionsProps) {
  return (
    <>
      {/* The settings sit right above the leagues they filter, not in a row of their own. */}
      <div className="flex flex-col gap-2">
        <div className="flex min-h-11 items-center gap-2">
          {/* The count form even when everyone is hidden: each league's section says it has no one to show. */}
          <HiddenPlayers hiddenCount={hiddenCount} shownCount={Math.max(shownCount, 1)} />
          <div className="ml-auto flex items-center gap-1">
            <LeaderboardSettings placementRulesActive={placementRulesActive} />
          </div>
        </div>
        <div className="flex flex-col gap-6 lg:gap-8">
          {sections.length === 0 ? <p className="text-sm text-muted-foreground">No matches recorded yet.</p> : null}
          {sections.map((section) => (
            <LeagueTable key={section.league.id} section={section} yours={yours} {...display} />
          ))}
        </div>
      </div>
      {shownCount > 0 ? <LeaderboardKey /> : null}
    </>
  );
}

/**
 * All leagues at `/` grouped by league (#426, behind the groupedLeaderboard
 * toggle): a section per league with its own ranks, so nothing compares
 * players across leagues. Once the session has loaded, someone in a league sees
 * only their leagues (#476). When that is one league, or only one exists, it's
 * that league's full Leaderboard, as at its own URL, without the recent matches
 * beside it.
 */
export default function GroupedLeaderboard({
  boards: allBoards,
  memberships: serverMemberships,
  aboveTable,
  placementRulesActive,
  showAllOnPhones,
  ...display
}: GroupedLeaderboardProps) {
  const user = useSignedInUser();
  // The server's reading of the session until the browser has its own (then a join or sign-out shows at once).
  const memberships = useSessionStatus() === "ready" ? (user?.memberships ?? null) : serverMemberships;
  const yours = useYourRowKeys(true);
  const boards = boardsToShow(allBoards, memberships);
  const sections = leagueSections(boards, memberships);
  const hiddenCount = boards.reduce((sum, board) => sum + board.hiddenCount, 0);
  const shownCount = boards.reduce((sum, board) => sum + board.rows.length, 0);
  // The page and what's above the table stay the same elements when the session narrows All leagues to one league, so the join entry keeps its state.
  const sole = boards.length === 1 ? boards[0] : null;
  return (
    <PageWrapper title="Leaderboard" leagueName={sole?.league.name} className="max-w-6xl">
      {aboveTable}
      {sole ? (
        <LeaderboardBoard
          tableRows={sole.rows}
          hiddenCount={sole.hiddenCount}
          seasonStatus={sole.seasonStatus}
          leaderboardTotalsVisible={display.leaderboardTotalsVisible}
          placementRulesActive={placementRulesActive}
          streakThreshold={display.streakThreshold}
          lastPlayedCutoff={display.lastPlayedCutoff}
          seasonWinsByPlayerId={display.seasonWins}
          showAllOnPhones={showAllOnPhones}
          leagues={[sole.league]}
          soleLeague
        />
      ) : (
        <LeagueSections
          sections={sections}
          yours={yours}
          hiddenCount={hiddenCount}
          shownCount={shownCount}
          placementRulesActive={placementRulesActive}
          {...display}
        />
      )}
    </PageWrapper>
  );
}
