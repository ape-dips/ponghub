import { combinedLeaderboard } from "@/lib/server/combinedLeaderboard";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { filterLeaderboard } from "@/lib/leaderboardRows";
import GroupedLeaderboard from "@/components/leaderboard/GroupedLeaderboard";
import LeaderboardClient from "@/components/leaderboard/LeaderboardClient";
import JoinLeaguePrompt from "@/components/league/JoinLeaguePrompt";
import { pageMemberships } from "@/lib/server/accounts/pageSession";
import { leaderboardDisplay, type SearchParams } from "./displaySettings";

/**
 * `/` with the accounts toggle on (#333): every league's players in one table,
 * each with their own league's rating and a League column. The same table,
 * phone layout and display settings as a league's Leaderboard. With the
 * groupedLeaderboard toggle on (#426), a section per league with its own ranks.
 */
export default async function CombinedLeaderboard({ searchParams }: { searchParams?: Promise<SearchParams> }) {
  const now = new Date().getTime();
  const grouped = isFeatureEnabled("groupedLeaderboard");
  const [{ rows: rankedRows, leagues, boards, seasonWins }, display, memberships] = await Promise.all([
    combinedLeaderboard(now),
    leaderboardDisplay(searchParams, now),
    // Which leagues to show is decided here, so a member's first paint has only theirs (#476).
    grouped ? pageMemberships() : null,
  ]);
  const filter = { placementRulesActive: display.placementRulesActive, lastPlayedCutoff: display.lastPlayedCutoff };

  if (grouped) {
    return (
      <GroupedLeaderboard
        memberships={memberships}
        boards={boards.map((board) => ({ league: board.league, seasonStatus: board.seasonStatus, ...filterLeaderboard(board.rows, display.filters, filter) }))}
        leaderboardTotalsVisible={display.leaderboardTotalsVisible}
        placementRulesActive={display.placementRulesActive}
        streakThreshold={display.streakThreshold}
        lastPlayedCutoff={display.lastPlayedCutoff}
        seasonWins={seasonWins}
        showAllOnPhones={display.showAllOnPhones}
        aboveTable={<JoinLeaguePrompt />}
      />
    );
  }

  const { rows: tableRows, hiddenCount } = filterLeaderboard(rankedRows, display.filters, filter);
  return (
    <LeaderboardClient
      tableRows={tableRows}
      hiddenCount={hiddenCount}
      seasonStatus={null}
      note="Ratings are per league, so ranks across leagues don't compare."
      leaderboardTotalsVisible={display.leaderboardTotalsVisible}
      placementRulesActive={display.placementRulesActive}
      streakThreshold={display.streakThreshold}
      lastPlayedCutoff={display.lastPlayedCutoff}
      seasonWinsByPlayerId={seasonWins}
      showAllOnPhones={display.showAllOnPhones}
      leagues={leagues}
      aboveTable={<JoinLeaguePrompt />}
    />
  );
}
