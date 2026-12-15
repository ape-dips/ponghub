import type { Metadata } from "next";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { buildHeadToHead, computePlayerInsights } from "@/lib/playerStats";
import MatchupClient from "@/components/MatchupClient";
import PageWrapper from "@/components/PageWrapper";

export const dynamic = "force-dynamic";

type PageProps = {
  params?: PageParams;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function parseId(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return null;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const resolved = (await searchParams) ?? {};
  const idA = parseId(resolved.a);
  const idB = parseId(resolved.b);

  if (idA === null || idB === null) {
    return { title: "Head-to-Head | PongHub" };
  }

  const { playerService } = await getServices(await pageLeague(params));
  const players = await playerService.listPlayers();
  const playerA = players.find((p) => p.id === idA);
  const playerB = players.find((p) => p.id === idB);

  if (!playerA || !playerB) {
    return { title: "Head-to-Head | PongHub" };
  }

  return { title: `${playerA.name} vs ${playerB.name} | PongHub` };
}

export default async function MatchupPage({ params, searchParams }: PageProps) {
  const resolved = (await searchParams) ?? {};
  const idA = parseId(resolved.a);
  const idB = parseId(resolved.b);

  if (idA === null || idB === null || idA === idB) {
    return (
      <PageWrapper title="Head-to-Head" className="max-w-4xl">
        <p className="text-muted-foreground">Select two different players to compare.</p>
      </PageWrapper>
    );
  }

  const { playerService, matchService, seasonsService } = await getServices(await pageLeague(params));
  const [players, allMatches, season] = await Promise.all([
    playerService.listPlayers(),
    matchService.listMatches(),
    seasonsService.getActiveSeason(),
  ]);

  const playerA = players.find((p) => p.id === idA);
  const playerB = players.find((p) => p.id === idB);

  if (!playerA || !playerB) {
    return (
      <PageWrapper title="Head-to-Head" className="max-w-4xl">
        <p className="text-muted-foreground">One or both players were not found.</p>
      </PageWrapper>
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
    <PageWrapper title="Head-to-Head" className="max-w-4xl">
      <MatchupClient
        playerA={playerA}
        playerB={playerB}
        h2hStats={h2hStats}
        eloHistoryA={insightsA?.eloHistory ?? []}
        eloHistoryB={insightsB?.eloHistory ?? []}
        filteredMatches={filteredMatches}
      />
    </PageWrapper>
  );
}
