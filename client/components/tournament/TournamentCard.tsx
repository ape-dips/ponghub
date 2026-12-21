import Link from "next/link";
import { formatDate } from "@/lib/dates";
import { ChevronRight, Trophy } from "lucide-react";
import type { PlayerIdentity, Tournament } from "@/lib/types";
import { StatusBadge } from "./TournamentSummary";
import { useLeagueHref } from "@/components/league/useLeague";

type TournamentCardProps = {
  tournament: Tournament;
  players: PlayerIdentity[];
};

/** One tournament in the list. Long names wrap; the arrow keeps its place (#216). */
export function TournamentCard({ tournament, players }: TournamentCardProps) {
  const toHref = useLeagueHref();
  const winner = tournament.winnerId !== undefined ? players.find((p) => p.id === tournament.winnerId)?.name : undefined;
  const playable = tournament.matches.filter((m) => !m.isBye);
  const played = playable.filter((m) => m.winnerId !== undefined).length;
  const formattedDate = formatDate(tournament.createdAt, "UTC");
  const format = tournament.kind === "groups" ? "Groups + knockout" : "Knockout";

  return (
    <Link
      href={toHref(`/tournament/${tournament.id}`)}
      className="group flex min-h-16 items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:border-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="min-w-0 break-words text-base font-semibold text-foreground [overflow-wrap:anywhere]">{tournament.name}</h2>
          <StatusBadge status={tournament.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          {`${tournament.participantIds.length} players · ${format} · ${formattedDate}`}
        </p>
        {tournament.status === "completed" && winner ? (
          <p className="flex min-w-0 items-center gap-1.5 text-sm text-foreground">
            <Trophy className="size-4 shrink-0 text-highlight" aria-hidden="true" />
            <span className="min-w-0 truncate" title={winner}>{`Winner: ${winner}`}</span>
          </p>
        ) : (
          playable.length > 0 && <p className="font-stats text-xs leading-5 text-muted-foreground">{`${played}/${playable.length} played`}</p>
        )}
      </div>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" aria-hidden="true" />
    </Link>
  );
}
