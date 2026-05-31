import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PageWrapper from "@/components/PageWrapper";
import { BracketView } from "@/components/tournament/BracketView";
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
    title: tournament ? `${tournament.name} | Ponghub` : "Tournament | Ponghub",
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

  const playerIdentities = players.map((p) => ({ id: p.id, name: p.name }));

  const formattedDate = new Date(tournament.createdAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <PageWrapper
      title={tournament.name}
      description={`${tournament.participantIds.length} players · ${formattedDate}`}
      className="max-w-6xl"
    >
      <div className="flex items-center gap-2 -mt-4">
        <Link
          href="/tournament"
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          ← Tournaments
        </Link>
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            tournament.status === "active"
              ? "bg-emerald-100 text-emerald-700"
              : "bg-muted text-muted-foreground"
          }`}
        >
          {tournament.status === "active" ? "Active" : "Completed"}
        </span>
      </div>

      <article className="rounded-3xl border border-border bg-card p-6 shadow-sm sm:p-8 overflow-x-auto">
        <BracketView initialTournament={tournament} players={playerIdentities} />
      </article>
    </PageWrapper>
  );
}
