import { combinedLeaderboard } from "@/lib/server/combinedLeaderboard";
import { filterLeaderboard } from "@/lib/leaderboardRows";
import LeaderboardClient from "@/components/leaderboard/LeaderboardClient";
import JoinLeaguePrompt from "@/components/league/JoinLeaguePrompt";
import { leaderboardDisplay, type SearchParams } from "./displaySettings";

/**
 * `/` with the accounts toggle on (#333): every league's players in one table,
 * each with their own league's rating and a League column. The same table,
 * phone layout and display settings as a league's Leaderboard.
 */
export default async function CombinedLeaderboard({ searchParams }: { searchParams?: Promise<SearchParams> }) {
  const now = new Date().getTime();
  const [{ rows: rankedRows, leagues, seasonWins }, display] = await Promise.all([
    combinedLeaderboard(now),
    leaderboardDisplay(searchParams, now),
  ]);
  const { rows: tableRows, hiddenCount } = filterLeaderboard(rankedRows, display.filters, {
    placementRulesActive: display.placementRulesActive,
    lastPlayedCutoff: display.lastPlayedCutoff,
  });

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
