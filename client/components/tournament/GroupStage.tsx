"use client";

import { groupStandings } from "@/lib/tournamentGroups";
import type { Tournament, TournamentGroup, TournamentMatch } from "@/lib/types";
import { groupListOrder, isGroupMatch } from "./bracket";
import { useTournamentCopy } from "./copy";
import { GroupMatchList } from "./GroupMatchList";

type GroupStageProps = {
  tournament: Tournament;
  names: Map<number, string>;
  canRecord: boolean;
  onOpen: (match: TournamentMatch) => void;
};

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const num = "px-2 text-right font-stats tabular-nums";

/**
 * A group's table: rank, player, played, won, lost, game difference, point difference (the tie-breaks
 * after wins, docs/how-it-works.md). `compact` drops played and lost.
 */
export function GroupTable({ tournament, group, names, compact = false }: { tournament: Tournament; group: TournamentGroup; names: Map<number, string>; compact?: boolean }) {
  const copy = useTournamentCopy();
  const t = copy.table;
  const rows = groupStandings(tournament, group.id);
  const advance = tournament.advancePerGroup ?? 2;
  // Until the group has a result, the order is only the draw: nobody is through yet.
  const started = rows.some((row) => row.played > 0);
  const full = compact ? "hidden" : "hidden sm:table-cell";
  // Phones keep four columns (docs/design-principles.md): rank, player, won and point difference.
  const wide = "hidden sm:table-cell";
  return (
    <table className="w-full table-fixed text-sm">
      <caption className="sr-only">{t.caption(copy.groupName(group))}</caption>
      <thead>
        <tr className="border-b border-border text-xs text-muted-foreground">
          <th scope="col" className="w-10 py-2 pr-3 text-right font-medium">
            <abbr title={t.rank} className="no-underline">#</abbr>
          </th>
          <th scope="col" className="py-2 pl-1 text-left font-medium">{t.player}</th>
          <th scope="col" className={`${num} ${full} w-10 font-medium`}><abbr title={t.played[1]} className="no-underline">{t.played[0]}</abbr></th>
          <th scope="col" className={`${num} w-10 font-medium`}><abbr title={t.won[1]} className="no-underline">{t.won[0]}</abbr></th>
          <th scope="col" className={`${num} ${full} w-10 font-medium`}><abbr title={t.lost[1]} className="no-underline">{t.lost[0]}</abbr></th>
          <th scope="col" className={`${num} ${wide} w-12 font-medium`}><abbr title={t.games[1]} className="no-underline">{t.games[0]}</abbr></th>
          <th scope="col" className={`${num} w-14 pr-3 font-medium`}><abbr title={t.points[1]} className="no-underline">{t.points[0]}</abbr></th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const through = started && row.rank <= advance;
          const name = names.get(row.playerId) ?? "Unknown";
          return (
            <tr key={row.playerId} data-player-id={row.playerId} data-advancing={through || undefined} className="relative h-14 border-b border-border last:border-0 lg:h-11">
              <td className={`pr-3 text-right font-stats ${through ? "text-highlight" : "text-muted-foreground"}`}>
                {through && <span role="img" aria-label={t.advancing} title={t.advancing} className="absolute inset-y-2 left-0 w-1 rounded-r bg-primary" />}
                {row.rank}
              </td>
              <td className="truncate pl-1 text-base text-foreground lg:text-sm" title={name}>{name}</td>
              <td className={`${num} ${full} text-muted-foreground`}>{row.played}</td>
              <td className={`${num} text-foreground`}>{row.won}</td>
              <td className={`${num} ${full} text-muted-foreground`}>{row.lost}</td>
              <td className={`${num} ${wide} text-muted-foreground`}>{signed(row.gamesWon - row.gamesLost)}</td>
              <td className={`${num} pr-3 text-muted-foreground`}>{signed(row.pointsWon - row.pointsLost)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** One section per group: its table, then its matches. */
export function GroupStage({ tournament, names, canRecord, onOpen }: GroupStageProps) {
  const t = useTournamentCopy().table;
  const groups = tournament.groups ?? [];
  const advance = tournament.advancePerGroup ?? 2;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {advance === 1 ? "Group winners advance." : `Top ${advance} in each group advance.`}
        {tournament.anyOrder && " Group matches can be played in any order."}{" "}
        {/* The headers' own abbreviations, spelled out: a title alone is hover-only. */}
        <span data-key="phone" className="sm:hidden">{`${t.points[0]} is ${t.points[1].toLowerCase()}.`}</span>
        <span data-key="wide" className="hidden sm:inline">{`${t.games[0]} is ${t.games[1].toLowerCase()}, ${t.points[0]} ${t.points[1].toLowerCase()}.`}</span>
      </p>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-6">
        {groups.map((group) => {
          const matches = tournament.matches.filter((m) => isGroupMatch(m) && m.groupId === group.id);
          const played = matches.filter((m) => m.winnerId !== undefined).length;
          return (
            <section key={group.id} aria-labelledby={`group-${group.id}`} data-group={group.id} className="min-w-0 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h3 id={`group-${group.id}`} className="font-display text-2xl tracking-wide text-foreground">{group.name}</h3>
                <span className="font-stats text-xs text-muted-foreground">{`${played}/${matches.length} played`}</span>
              </div>
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <GroupTable tournament={tournament} group={group} names={names} />
              </div>
              <GroupMatchList label={`${group.name} matches`} matches={groupListOrder(matches, tournament.anyOrder === true)} names={names} canRecord={canRecord} onOpen={onOpen} />
            </section>
          );
        })}
      </div>
    </div>
  );
}
