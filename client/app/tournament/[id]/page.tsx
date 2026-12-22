import type { Metadata } from "next";
import { formatDate } from "@/lib/dates";
import { notFound } from "next/navigation";
import PageWrapper from "@/components/PageWrapper";
import { TournamentView } from "@/components/tournament/TournamentView";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague } from "@/lib/server/pageLeague";
import { pageLeagueNameOrNull } from "@/lib/server/pageLeagueName";
import { leaguePageTitle } from "@/lib/leagueTitle";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; league?: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const leagueName = await pageLeagueNameOrNull(params);
  const { tournamentService } = await getServices(await pageLeague(params));
  let tournament = null;
  try { tournament = tournamentService.getTournament(id); } catch { /* not found */ }
  // Next.js resolves the metadata before the page throws notFound(), so a missing tournament 404s here,
  // for the 404 page's own title (#449).
  if (!tournament) notFound();
  return { title: leaguePageTitle(tournament.name, leagueName) };
}

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ id: string; league?: string }>;
}) {
  const { id } = await params;
  // One after the other: an unknown league makes both throw a 404, and Promise.all would leave the second one unhandled.
  const leagueName = await pageLeagueNameOrNull(params);
  const { tournamentService, playerService } = await getServices(await pageLeague(params));
  let tournament = null;
  try { tournament = tournamentService.getTournament(id); } catch { /* not found */ }
  const players = await playerService.listPlayers();

  if (!tournament) {
    notFound();
  }

  const createdLabel = formatDate(tournament.createdAt, "UTC");

  return (
    // Tournament names are free text: the heading wraps a long word instead of running off a phone.
    <PageWrapper title={tournament.name} leagueName={leagueName ?? undefined} className="max-w-6xl" headerClassName="min-w-0 [&>h1]:break-words">
      <TournamentView
        initialTournament={tournament}
        players={players.map((p) => ({ id: p.id, name: p.name }))}
        createdLabel={createdLabel}
      />
    </PageWrapper>
  );
}
