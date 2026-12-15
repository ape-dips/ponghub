"use client";

import { useEffect, useMemo, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { knockoutSlotLabels } from "@/lib/tournamentGroups";
import { normalizeScores } from "@/lib/tournamentUtils";
import type { PlayerIdentity, Tournament, TournamentMatch } from "@/lib/types";
import { championPath, isGroupMatch, knockoutRounds, latestResults, thirdPlaceMatch, upNext } from "../bracket";
import { NB, TournamentCopyProvider } from "../copy";
import { GroupTable } from "../GroupStage";
import { KnockoutBracket } from "../KnockoutBracket";
import { ChampionBanner } from "../TournamentSummary";
import { FitToScreen } from "./FitToScreen";
import { GroupResults } from "./GroupResults";
import { useLiveTournament, useWakeLock } from "./useLiveTournament";
import { useLeagueHref } from "@/components/league/useLeague";

type DisplayProps = { initialTournament: Tournament; players: PlayerIdentity[] };

const noop = () => {};
/**
 * The bracket's cards and the tables are sized for a laptop; this brings their names up to the left column's.
 * zoom, not scale: it changes the layout size, so FitToScreen measures them as drawn.
 */
const ZOOM = 1.25;
const HEADING = "font-display text-4xl tracking-wide text-foreground";
/** One text size and a shared baseline: the score's mono font sits higher in its box than the names', so centring the boxes misaligns them. */
const ROW = "grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_6.5rem] items-baseline gap-3 px-5 py-4 text-xl [&>*:last-child]:whitespace-nowrap";

/** Group tables side by side, in rows that keep the board close to 16:9. */
const groupColumns = (count: number) => (count <= 2 ? count : count <= 4 ? 2 : count <= 6 ? 3 : 4);

function where(match: TournamentMatch, totalRounds: number) {
  if (match.groupId) return `Gruppe ${match.groupId}`;
  return match.thirdPlace ? NB.thirdPlace[1] : NB.roundShortName(match.round, totalRounds);
}

/** Winner, the score from the winner's side (points for one game, games won for a series), loser. */
function result(match: TournamentMatch, names: Map<number, string>) {
  const games = normalizeScores(match.scores);
  const winnerFirst = match.winnerId === match.playerOneId;
  const [w, l] = winnerFirst ? [0, 1] : [1, 0];
  const score =
    games.length === 1 ? [games[0][w], games[0][l]] : [games.filter((g) => g[w] > g[l]).length, games.filter((g) => g[l] > g[w]).length];
  const name = (id: number | null) => (id === null ? "TBD" : (names.get(id) ?? "Unknown"));
  const [winner, loser] = winnerFirst ? [match.playerOneId, match.playerTwoId] : [match.playerTwoId, match.playerOneId];
  return { winner: name(winner), loser: name(loser), score: `${score[0]}–${score[1]}` };
}

function Panel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-4">
      <h2 id={id} className={HEADING}>{title}</h2>
      <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{children}</ol>
    </section>
  );
}

function Name({ name, className = "" }: { name: string; className?: string }) {
  return <span title={name} className={`min-w-0 truncate ${className}`}>{name}</span>;
}

/** How the people watching follow along and record results from their phones. Owner's wording. */
function FollowAlong({ name }: { name: string }) {
  return (
    <section aria-labelledby="display-follow" className="space-y-4">
      <h2 id="display-follow" className={HEADING}>Følg med på mobilen</h2>
      <div className="space-y-4 rounded-xl border border-border bg-card px-5 py-4 text-xl leading-relaxed">
        <ol className="list-inside list-decimal space-y-1">
          <li>Åpne <span className="font-semibold">ponghub.no</span></li>
          <li>Trykk på <span className="font-semibold">Tournaments</span></li>
          <li>Trykk på <span className="font-semibold break-words">{name}</span></li>
        </ol>
        <div className="space-y-1 text-muted-foreground">
          <p>Skal du også føre matcher, må du logge på (Sign in).</p>
          <p>Passordet står på whiteboardet ved bordtennisbordet.</p>
        </div>
      </div>
    </section>
  );
}

/**
 * The tournament for a TV across the room, in Norwegian (../copy.tsx): Up next, how to follow along on
 * a phone and the latest results on the left, the bracket or the group tables on the right, the whole board
 * scaled to fill the screen. It follows new results by itself (useLiveTournament).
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
  const name = (id: number | null) => (id === null ? "TBD" : (names.get(id) ?? "Unknown"));

  return (
    <main lang="nb" aria-labelledby="display-title" className="bg-background text-foreground">
      <TournamentCopyProvider value={NB}>
      <FitToScreen>
        <div className="flex flex-col gap-10 p-12">
          <h1 id="display-title" className="mx-auto max-w-[64rem] break-words text-center font-display text-7xl leading-[1.1] tracking-wide">{tournament.name}</h1>

          {/* Every column as tall as the tallest, its content spread to fill it, so they all end on one line. */}
          <div className="flex items-stretch gap-14">
            <div className="flex w-[28rem] shrink-0 flex-col justify-between gap-10">
              {championName && <ChampionBanner name={championName} />}

              {next.length > 0 && (
                <Panel id="display-up-next" title="Neste">
                  {next.map((match) => (
                    <li key={match.id} className={ROW}>
                      <Name name={name(match.playerOneId)} className="text-right" />
                      <span className="text-muted-foreground">–</span>
                      <Name name={name(match.playerTwoId)} />
                      <span className="text-right text-muted-foreground">{where(match, rounds.length)}</span>
                    </li>
                  ))}
                </Panel>
              )}

              {tournament.status === "active" && <FollowAlong name={tournament.name} />}

              {latest.length > 0 && (
                <Panel id="display-latest" title="Siste">
                  {latest.map((match) => {
                    const { winner, loser, score } = result(match, names);
                    const isFresh = fresh.has(match.id);
                    return (
                      <li
                        key={match.id}
                        data-fresh={isFresh || undefined}
                        className={`${ROW} transition-colors duration-1000 ${isFresh ? "bg-primary/15 animate-in fade-in slide-in-from-top-4 duration-700" : ""}`}
                      >
                        <Name name={winner} className="text-right font-semibold" />
                        <span className="font-stats text-highlight">{score}</span>
                        <Name name={loser} className="text-muted-foreground" />
                        <span className="text-right text-muted-foreground">{where(match, rounds.length)}</span>
                      </li>
                    );
                  })}
                </Panel>
              )}
            </div>

            {groupStage ? (
              <div className="grid content-start gap-8" style={{ gridTemplateColumns: `repeat(${groupColumns(groups.length)}, 30rem)` }}>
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
            ) : (
              <>
                <section aria-labelledby="display-knockout" className="flex flex-col gap-4">
                  <h2 id="display-knockout" className={HEADING}>Sluttspill</h2>
                  <div style={{ zoom: ZOOM }} className="flex-1">
                    <KnockoutBracket rounds={rounds} names={names} canRecord={false} onOpen={noop} champion={champion} slots={slots} thirdPlace={third} />
                  </div>
                </section>
                {groups.length > 0 && <GroupResults tournament={tournament} names={names} zoom={ZOOM} heading={HEADING} />}
              </>
            )}
          </div>
        </div>
      </FitToScreen>
      </TournamentCopyProvider>
    </main>
  );
}
