import type { Metadata } from "next";
import { getServices } from "@/lib/server/services/factory";
import { buildHeadToHead, computePlayerInsights } from "@/lib/playerStats";
import MatchupClient from "@/components/MatchupClient";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function parseId(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return null;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const resolved = (await searchParams) ?? {};
  const idA = parseId(resolved.a);
  const idB = parseId(resolved.b);

  if (idA === null || idB === null) {
    return { title: "Head-to-Head — PongHub" };
  }

  const { playerService } = await getServices();
  const players = await playerService.listPlayers();
  const playerA = players.find((p) => p.id === idA);
  const playerB = players.find((p) => p.id === idB);

  if (!playerA || !playerB) {
    return { title: "Head-to-Head — PongHub" };
  }

  return { title: `${playerA.name} vs ${playerB.name} — PongHub` };
}

export default async function MatchupPage({ searchParams }: PageProps) {
  const resolved = (await searchParams) ?? {};
  const idA = parseId(resolved.a);
  const idB = parseId(resolved.b);

  if (idA === null || idB === null || idA === idB) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center gap-4 px-6 py-16">
          <h1 className="text-2xl font-semibold text-foreground">Head-to-Head</h1>
          <p className="text-muted-foreground">Select two different players to compare.</p>
        </main>
      </div>
    );
  }

  const { playerService, matchService, seasonsService } = await getServices();
  const [players, allMatches, season] = await Promise.all([
    playerService.listPlayers(),
    matchService.listMatches(),
    seasonsService.getActiveSeason(),
  ]);

  const playerA = players.find((p) => p.id === idA);
  const playerB = players.find((p) => p.id === idB);

  if (!playerA || !playerB) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center gap-4 px-6 py-16">
          <h1 className="text-2xl font-semibold text-foreground">Head-to-Head</h1>
          <p className="text-muted-foreground">One or both players were not found.</p>
        </main>
      </div>
    );
  }

  const nameIndex = new Map(players.map((p) => [p.id, p.name]));
  const h2hStats = buildHeadToHead(idA, idB, allMatches, (id) => nameIndex.get(id));

  const mmrConfig = season?.mmr;
  const insightsA = computePlayerInsights(idA, players, allMatches, undefined, mmrConfig);
  const insightsB = computePlayerInsights(idB, players, allMatches, undefined, mmrConfig);

  const filteredMatches = allMatches.filter((m) => {
    const ids = new Set(m.playerIds);
    return ids.size === 2 && ids.has(idA) && ids.has(idB);
  });

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-6 py-16">
        <MatchupClient
          playerA={playerA}
          playerB={playerB}
          h2hStats={h2hStats}
          eloHistoryA={insightsA?.eloHistory ?? []}
          eloHistoryB={insightsB?.eloHistory ?? []}
          filteredMatches={filteredMatches}
          mmrConfig={mmrConfig}
        />
      </main>
    </div>
  );
}
