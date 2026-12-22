import type { Metadata } from "next";
import MatchHistoryManager from "@/components/MatchHistoryManager";
import PageWrapper from "@/components/PageWrapper";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { pageLeagueNameOrNull } from "@/lib/server/pageLeagueName";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Match History | PongHub",
};
export default async function MatchHistoryPage({ params }: { params?: PageParams }) {
  // One after the other: an unknown league makes both throw a 404, and Promise.all would leave the second one unhandled.
  const leagueName = await pageLeagueNameOrNull(params);
  const { playerService, matchService } = await getServices(await pageLeague(params));
  const [players, matches] = await Promise.all([
    playerService.listPlayers(),
    matchService.listMatches(),
  ]);
  const now = new Date().getTime();
  return (
    // A feed reads best at a readable width; it doesn't stretch to max-w-6xl.
    <PageWrapper title="Match History" leagueName={leagueName ?? undefined} className="max-w-3xl">
      <MatchHistoryManager initialMatches={matches} players={players} now={now} />
    </PageWrapper>
  );
}
