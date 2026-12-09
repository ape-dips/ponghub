"use client";

import { useEffect, useMemo, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { knockoutSlotLabels } from "@/lib/tournamentGroups";
import { normalizeScores } from "@/lib/tournamentUtils";
import type { PlayerIdentity, Tournament, TournamentMatch } from "@/lib/types";
import { championPath, isGroupMatch, knockoutRounds, latestResults, roundShortName, upNext } from "../bracket";
import { GroupTable } from "../GroupStage";
import { KnockoutBracket } from "../KnockoutBracket";
import { ChampionBanner } from "../TournamentSummary";
import { FitToScreen } from "./FitToScreen";
import { useLiveTournament, useWakeLock } from "./useLiveTournament";

type DisplayProps = { initialTournament: Tournament; players: PlayerIdentity[] };

const noop = () => {};
/** The bracket's cards are sized for a laptop; this brings their names up to the left column's. */
const BRACKET_ZOOM = 1.25;
const ROW = "grid min-h-16 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_4rem] items-center gap-3 px-5 text-xl";

/** Group tables side by side, in rows that keep the board close to 16:9. */
const groupColumns = (count: number) => (count <= 2 ? count : count <= 4 ? 2 : count <= 6 ? 3 : 4);

function where(match: TournamentMatch, totalRounds: number) {
  return match.groupId ? `Group ${match.groupId}` : roundShortName(match.round, totalRounds);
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
      <h2 id={id} className="font-display text-4xl tracking-wide text-foreground">{title}</h2>
      <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{children}</ol>
    </section>
  );
}

function Name({ name, className = "" }: { name: string; className?: string }) {
  return <span title={name} className={`min-w-0 truncate ${className}`}>{name}</span>;
}

/**
 * The tournament for a TV across the room: Up next and the latest results on
 * the left, the bracket or the group tables on the right, the whole board
 * scaled to fill the screen. It follows new results by itself (useLiveTournament).
 */
export function TournamentDisplay({ initialTournament, players }: DisplayProps) {
  const router = useRouter();
  const { tournament, fresh } = useLiveTournament(initialTournament);
  useWakeLock();

  // A keyboard, if the screen has one, gets back to the normal page.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") router.push(`/tournament/${tournament.id}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, tournament.id]);

  const names = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  const rounds = useMemo(() => knockoutRounds(tournament), [tournament]);
  const slots = useMemo(() => knockoutSlotLabels(tournament), [tournament]);
  const champion = useMemo(() => championPath(tournament), [tournament]);
  const next = useMemo(() => (tournament.status === "active" ? upNext(tournament) : []), [tournament]);
  const latest = useMemo(() => latestResults(tournament), [tournament]);

  const groups = tournament.kind === "groups" ? (tournament.groups ?? []) : [];
  const groupStage = groups.length > 0 && tournament.stage === "group";
  const advance = tournament.advancePerGroup ?? 2;
  const championName = tournament.winnerId !== undefined ? (names.get(tournament.winnerId) ?? "Unknown") : null;
  const facts = [
    `${tournament.participantIds.length} players`,
    groups.length > 0 ? "Groups + knockout" : "Knockout",
    ...(groupStage ? [advance === 1 ? "Group winners advance" : `Top ${advance} in each group advance`] : []),
  ].join(" · ");
  const name = (id: number | null) => (id === null ? "TBD" : (names.get(id) ?? "Unknown"));

  return (
    <main aria-labelledby="display-title" className="bg-background text-foreground">
      <FitToScreen>
        <div className="flex flex-col gap-10 p-12">
          <header className="max-w-[64rem]">
            <h1 id="display-title" className="break-words font-display text-7xl leading-[1.1] tracking-wide">{tournament.name}</h1>
            <p className="mt-2 text-2xl text-muted-foreground">{facts}</p>
          </header>

          <div className="flex items-start gap-14">
            <div className="flex w-[26rem] shrink-0 flex-col gap-10">
              {championName && <ChampionBanner name={championName} />}

              {next.length > 0 && (
                <Panel id="display-up-next" title="Up next">
                  {next.map((match) => (
                    <li key={match.id} className={ROW}>
                      <Name name={name(match.playerOneId)} className="text-right" />
                      <span className="text-base text-muted-foreground">v</span>
                      <Name name={name(match.playerTwoId)} />
                      <span className="text-right text-base text-muted-foreground">{where(match, rounds.length)}</span>
                    </li>
                  ))}
                </Panel>
              )}

              {latest.length > 0 && (
                <Panel id="display-latest" title="Latest results">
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
                        <span className="text-right text-base text-muted-foreground">{where(match, rounds.length)}</span>
                      </li>
                    );
                  })}
                </Panel>
              )}

              {!championName && next.length === 0 && latest.length === 0 && (
                <p className="text-2xl text-muted-foreground">Group matches can be played in any order.</p>
              )}
            </div>

            {groupStage ? (
              <div className="grid gap-8" style={{ gridTemplateColumns: `repeat(${groupColumns(groups.length)}, 24rem)` }}>
                {groups.map((group) => {
                  const matches = tournament.matches.filter((m) => isGroupMatch(m) && m.groupId === group.id);
                  const played = matches.filter((m) => m.winnerId !== undefined).length;
                  return (
                    <section key={group.id} aria-labelledby={`display-group-${group.id}`} className="space-y-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 id={`display-group-${group.id}`} className="font-display text-4xl tracking-wide">{group.name}</h2>
                        <span className="font-stats text-base text-muted-foreground">{`${played}/${matches.length} played`}</span>
                      </div>
                      <div className="overflow-hidden rounded-xl border border-border bg-card">
                        <GroupTable tournament={tournament} group={group} names={names} />
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : (
              // zoom, not scale: it changes the layout size, so FitToScreen measures the bracket as drawn.
              <section aria-label="Bracket" style={{ zoom: BRACKET_ZOOM }}>
                <KnockoutBracket rounds={rounds} names={names} canRecord={false} onOpen={noop} champion={champion} slots={slots} />
              </section>
            )}
          </div>
        </div>
      </FitToScreen>
    </main>
  );
}
