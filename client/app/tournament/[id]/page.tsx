import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PageWrapper from "@/components/PageWrapper";
import { BracketView } from "@/components/tournament/BracketView";
import { API_BASE_URL, apiFetch } from "@/lib/config";
import type { Tournament, Player } from "@/lib/types";

async function getTournament(id: string): Promise<Tournament | null> {
  try {
    const response = await apiFetch(`${API_BASE_URL}/tournaments/${id}`, { cache: "no-store" });
    if (!response.ok) return null;
    return response.json();
  } catch {
    return null;
  }
}

async function getPlayers(): Promise<Player[]> {
  try {
    const response = await apiFetch(`${API_BASE_URL}/players`, { cache: "no-store" });
    if (!response.ok) return [];
    return response.json();
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const tournament = await getTournament(id);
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
  const [tournament, players] = await Promise.all([getTournament(id), getPlayers()]);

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
          className="text-sm text-zinc-500 hover:text-zinc-800 transition-colors"
        >
          ← Tournaments
        </Link>
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            tournament.status === "active"
              ? "bg-emerald-100 text-emerald-700"
              : "bg-zinc-100 text-zinc-500"
          }`}
        >
          {tournament.status === "active" ? "Active" : "Completed"}
        </span>
      </div>

      <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8 overflow-x-auto">
        <BracketView initialTournament={tournament} players={playerIdentities} />
      </article>
    </PageWrapper>
  );
}
