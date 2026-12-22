"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { knockoutSlotLabels } from "@/lib/tournamentGroups";
import type { PlayerIdentity, Tournament } from "@/lib/types";
import { championPath, isGroupMatch, knockoutRounds, latestResults, thirdPlaceMatch, upNext } from "../bracket";
import { NB, TournamentCopyProvider } from "../copy";
import { GroupTable } from "../GroupStage";
import { KnockoutBracket } from "../KnockoutBracket";
import { ChampionBanner } from "../TournamentSummary";
import { FollowAlong, HEADING, Latest, UpNext } from "./DisplayPanels";
import { FitToScreen } from "./FitToScreen";
import { GroupResults } from "./GroupResults";
import { useLiveTournament, useWakeLock } from "./useLiveTournament";
import { useLeagueHref } from "@/components/league/useLeague";

type DisplayProps = { initialTournament: Tournament; players: PlayerIdentity[] };

const noop = () => {};
/**
 * The bracket's cards and the tables are sized for a laptop (text-sm names); this brings their names up to
 * the panels' text-xl. zoom, not scale: it changes the layout size, so FitToScreen measures them as drawn.
 */
const ZOOM = 1.25 / 0.875;

/** Group tables side by side, in rows that keep the board close to 16:9: up to three in a row, above the panels. */
const groupColumns = (count: number) => (count <= 3 ? count : count === 4 ? 2 : count <= 6 ? 3 : 4);

/**
 * The tournament for a TV across the room, in Norwegian (../copy.tsx), the whole board scaled to fill the
 * screen. It follows new results by itself (useLiveTournament). The layout follows the content's shape, so
 * the board stays close to 16:9 and nothing tall decides the scale on its own (#440):
 * - the bracket is tall: Up next and the latest results beside it, how to follow along on a phone in a band
 *   along the bottom;
 * - group tables are wide and short: up to three in a row, with Up next, the latest results and how to
 *   follow along in a row of panels under them.
 */
export function TournamentDisplay({ initialTournament, players }: DisplayProps) {
  const toHref = useLeagueHref();
  const router = useRouter();
  const { tournament, fresh } = useLiveTournament(initialTournament);
  useWakeLock();

  // A keyboard, if the screen has one, gets back to the normal page.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") router.push(toHref(`/tournament/${tournament.id}`));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, toHref, tournament.id]);

  const names = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  const rounds = useMemo(() => knockoutRounds(tournament), [tournament]);
  const third = useMemo(() => thirdPlaceMatch(tournament), [tournament]);
  const slots = useMemo(() => knockoutSlotLabels(tournament), [tournament]);
  const champion = useMemo(() => championPath(tournament), [tournament]);
  const next = useMemo(() => (tournament.status === "active" ? upNext(tournament) : []), [tournament]);
  const latest = useMemo(() => latestResults(tournament), [tournament]);

  const groups = tournament.kind === "groups" ? (tournament.groups ?? []) : [];
  const groupStage = groups.length > 0 && tournament.stage === "group";
  const championName = tournament.winnerId !== undefined ? (names.get(tournament.winnerId) ?? "Unknown") : null;
  const active = tournament.status === "active";

  const upNextPanel = next.length > 0 && <UpNext matches={next} names={names} totalRounds={rounds.length} />;
  const latestPanel = latest.length > 0 && <Latest matches={latest} names={names} fresh={fresh} totalRounds={rounds.length} />;

  return (
    <main lang="nb" aria-labelledby="display-title" className="bg-background text-foreground">
      <TournamentCopyProvider value={NB}>
      <FitToScreen>
        <div className="flex flex-col gap-10 p-12">
          <h1 id="display-title" className="mx-auto max-w-[64rem] break-words text-center font-display text-7xl leading-[1.1] tracking-wide">{tournament.name}</h1>

          {groupStage ? (
            <>
              <div className="grid content-start gap-8" style={{ gridTemplateColumns: `repeat(${groupColumns(groups.length)}, 34rem)` }}>
                {groups.map((group) => {
                  const matches = tournament.matches.filter((m) => isGroupMatch(m) && m.groupId === group.id);
                  const played = matches.filter((m) => m.winnerId !== undefined).length;
                  return (
                    <section key={group.id} aria-labelledby={`display-group-${group.id}`} className="flex flex-col gap-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 id={`display-group-${group.id}`} className={HEADING}>{NB.groupName(group)}</h2>
                        <span className="font-stats text-base text-muted-foreground">{`${played}/${matches.length} spilt`}</span>
                      </div>
                      <div style={{ zoom: ZOOM }} className="overflow-hidden rounded-xl border border-border bg-card">
                        <GroupTable tournament={tournament} group={group} names={names} />
                      </div>
                    </section>
                  );
                })}
              </div>
              <div className="grid grid-cols-[repeat(3,minmax(28rem,1fr))] items-start gap-8">
                {upNextPanel}
                {latestPanel}
                {active && <FollowAlong name={tournament.name} layout="column" />}
              </div>
            </>
          ) : (
            <>
              {/* Every column as tall as the tallest, its content spread to fill it, so they all end on one line. */}
              <div className="flex items-stretch gap-14">
                <div className="flex w-[28rem] shrink-0 flex-col justify-between gap-10">
                  {championName && <ChampionBanner name={championName} />}
                  {upNextPanel}
                  {latestPanel}
                </div>
                <section aria-labelledby="display-knockout" className="flex flex-col gap-4">
                  <h2 id="display-knockout" className={HEADING}>Sluttspill</h2>
                  <div style={{ zoom: ZOOM }} className="flex-1">
                    <KnockoutBracket rounds={rounds} names={names} canRecord={false} onOpen={noop} champion={champion} slots={slots} thirdPlace={third} />
                  </div>
                </section>
                {groups.length > 0 && <GroupResults tournament={tournament} names={names} zoom={ZOOM} heading={HEADING} />}
              </div>
              {active && <FollowAlong name={tournament.name} layout="row" />}
            </>
          )}
        </div>
      </FitToScreen>
      </TournamentCopyProvider>
    </main>
  );
}
