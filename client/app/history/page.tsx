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
    <PageWrapper
      title="Match History"
      className="max-w-5xl"
    >
      <article className="rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <MatchHistoryManager initialMatches={matches} players={players} />
      </article>
    </PageWrapper>
  );

}
