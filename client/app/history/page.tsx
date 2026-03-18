import type { Metadata } from "next";
import MatchHistoryManager from "@/components/MatchHistoryManager";
import PageWrapper from "@/components/PageWrapper";
import { createServices } from "@/lib/server/services/factory";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Match History | Ponghub",
};
export default async function MatchHistoryPage() {
  const { playerService, matchService } = await createServices();
  const [players, matches] = await Promise.all([
    playerService.listPlayers(),
    matchService.listMatches(),
  ]);
  return (
    <PageWrapper
      title="Match History"
      className="max-w-5xl"
    >
      <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
        <MatchHistoryManager initialMatches={matches} players={players} />
      </article>
    </PageWrapper>
  );

}
