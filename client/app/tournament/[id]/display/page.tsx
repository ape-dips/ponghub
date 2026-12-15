import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TournamentDisplay } from "@/components/tournament/display/TournamentDisplay";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague } from "@/lib/server/pageLeague";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; league?: string }> };

async function load(params: Params["params"]) {
  const { id } = await params;
  const { tournamentService, playerService } = await getServices(await pageLeague(params));
  let tournament = null;
  try { tournament = tournamentService.getTournament(id); } catch { /* not found */ }
  return { tournament, players: tournament ? await playerService.listPlayers() : [] };
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { tournament } = await load(params);
  return { title: tournament ? `${tournament.name} | PongHub` : "Tournament | PongHub" };
}

/** The tournament on a TV: full screen, no site header or nav (AppShell leaves them out here). */
export default async function TournamentDisplayPage({ params }: Params) {
  const { tournament, players } = await load(params);
  if (!tournament) notFound();
  return <TournamentDisplay initialTournament={tournament} players={players.map((p) => ({ id: p.id, name: p.name }))} />;
}
