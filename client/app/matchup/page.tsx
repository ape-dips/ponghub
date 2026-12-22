import type { Metadata } from "next";
import { getServices } from "@/lib/server/services/factory";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";
import { pageLeagueNameOrNull } from "@/lib/server/pageLeagueName";
import { leaguePageTitle } from "@/lib/leagueTitle";
import { buildHeadToHead, computePlayerInsights } from "@/lib/playerStats";
import MatchupClient from "@/components/MatchupClient";
import PlayerPairPicker from "@/components/PlayerPairPicker";
import { matchupSelection } from "@/lib/matchupSelection";
import type { Match, MmrConfig, Player } from "@/lib/types";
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
  // First, so an unknown league is a 404 with the 404 page's title (#449).
  const leagueName = await pageLeagueNameOrNull(params);
  const resolved = (await searchParams) ?? {};
  const idA = parseId(resolved.a);
  const idB = parseId(resolved.b);

  if (idA === null || idB === null) {
    return { title: leaguePageTitle("Head-to-Head", leagueName) };
  }

  const { playerService } = await getServices(await pageLeague(params));
  const players = await playerService.listPlayers();
  const playerA = players.find((p) => p.id === idA);
  const playerB = players.find((p) => p.id === idB);

  if (!playerA || !playerB) {
    return { title: leaguePageTitle("Head-to-Head", leagueName) };
  }

  return { title: leaguePageTitle(`${playerA.name} vs ${playerB.name}`, leagueName) };
}

export default async function MatchupPage({ params, searchParams }: PageProps) {
  // One after the other: an unknown league makes both throw a 404, and Promise.all would leave the second one unhandled.
  const leagueName = await pageLeagueNameOrNull(params);
  const resolved = (await searchParams) ?? {};
  const idA = parseId(resolved.a);
  const idB = parseId(resolved.b);

  const { playerService, matchService, seasonsService } = await getServices(await pageLeague(params));
  const [players, allMatches, season] = await Promise.all([
    playerService.listPlayers(),
    matchService.listMatches(),
    seasonsService.getActiveSeason(),
  ]);
  const selection = matchupSelection(idA, idB, players);

  return (
    <PageWrapper title="Head-to-Head" leagueName={leagueName ?? undefined} className="max-w-4xl">
      <div className="flex flex-col gap-8 md:gap-6">
        <PlayerPairPicker
          players={players}
          playerAId={selection.pickedA === "" ? undefined : selection.pickedA}
          playerBId={selection.pickedB === "" ? undefined : selection.pickedB}
          path="/matchup"
        />
        {selection.status === "ready" ? (
          <MatchupContent
            playerA={selection.playerA}
            playerB={selection.playerB}
            players={players}
            allMatches={allMatches}
            mmrConfig={season?.mmr}
          />
        ) : (
          <p className="text-pretty text-muted-foreground">{selection.message}</p>
        )}
      </div>
    </PageWrapper>
  );
}

function MatchupContent({ playerA, playerB, players, allMatches, mmrConfig }: {
  playerA: Player;
  playerB: Player;
  players: Player[];
  allMatches: Match[];
  mmrConfig?: MmrConfig;
}) {
  const nameIndex = new Map(players.map((p) => [p.id, p.name]));
  const h2hStats = buildHeadToHead(playerA.id, playerB.id, allMatches, (id) => nameIndex.get(id));
  const now = new Date().getTime();
  const insightsA = computePlayerInsights(playerA.id, players, allMatches, now, undefined, mmrConfig);
  const insightsB = computePlayerInsights(playerB.id, players, allMatches, now, undefined, mmrConfig);
  const filteredMatches = allMatches.filter((m) => {
    const ids = new Set(m.playerIds);
    return ids.size === 2 && ids.has(playerA.id) && ids.has(playerB.id);
  });

  return (
    <MatchupClient
      playerA={playerA}
      playerB={playerB}
      h2hStats={h2hStats}
      eloHistoryA={insightsA?.eloHistory ?? []}
      eloHistoryB={insightsB?.eloHistory ?? []}
      filteredMatches={filteredMatches}
    />
  );
}
