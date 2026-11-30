import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PageWrapper from "@/components/PageWrapper";
import { TournamentView } from "@/components/tournament/TournamentView";
import { getServices } from "@/lib/server/services/factory";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { tournamentService } = await getServices();
  let tournament = null;
  try { tournament = tournamentService.getTournament(id); } catch { /* not found */ }
  return {
    title: tournament ? `${tournament.name} | PongHub` : "Tournament | PongHub",
  };
}

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { tournamentService, playerService } = await getServices();
  let tournament = null;
  try { tournament = tournamentService.getTournament(id); } catch { /* not found */ }
  const players = await playerService.listPlayers();

  if (!tournament) {
    notFound();
  }

  const createdLabel = new Date(tournament.createdAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    // Tournament names are free text: the heading wraps a long word instead of running off a phone.
    <PageWrapper title={tournament.name} className="max-w-6xl" headerClassName="min-w-0 [&>h1]:break-words">
      <TournamentView
        initialTournament={tournament}
        players={players.map((p) => ({ id: p.id, name: p.name }))}
        createdLabel={createdLabel}
      />
    </PageWrapper>
  );
}
