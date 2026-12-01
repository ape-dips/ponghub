import type { Metadata } from "next";
import MatchHistoryManager from "@/components/MatchHistoryManager";
import PageWrapper from "@/components/PageWrapper";
import { getServices } from "@/lib/server/services/factory";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Match History | PongHub",
};
export default async function MatchHistoryPage() {
  const { playerService, matchService } = await getServices();
  const [players, matches] = await Promise.all([
    playerService.listPlayers(),
    matchService.listMatches(),
  ]);
  return (
    // A feed reads best at a readable width; it doesn't stretch to max-w-6xl.
    <PageWrapper title="Match History" className="max-w-3xl">
      <MatchHistoryManager initialMatches={matches} players={players} />
    </PageWrapper>
  );
}
