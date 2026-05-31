import Link from "next/link";
import { Card, CardHeader, CardTitle, CardDescription, CardAction } from "@/components/ui/card";
import type { Tournament, PlayerIdentity } from "@/lib/types";

function StatusBadge({ status }: { status: Tournament["status"] }) {
  const isActive = status === "active";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        isActive
          ? "bg-emerald-100 text-emerald-700"
          : "bg-muted text-muted-foreground"
      }`}
    >
      {isActive ? "Active" : "Completed"}
    </span>
  );
}

type TournamentCardProps = {
  tournament: Tournament;
  players: PlayerIdentity[];
};

export function TournamentCard({ tournament, players }: TournamentCardProps) {
  const playerMap = new Map(players.map((p) => [p.id, p.name]));

  const completedMatches = tournament.matches.filter(
    (m) => !m.isBye && m.winnerId !== undefined,
  ).length;
  const totalMatches = tournament.matches.filter((m) => !m.isBye).length;

  const winner = tournament.winnerId ? playerMap.get(tournament.winnerId) : undefined;
  const formattedDate = new Date(tournament.createdAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <Link href={`/tournament/${tournament.id}`} className="block group">
      <Card className="py-4 transition-shadow group-hover:shadow-md cursor-pointer">
        <CardHeader>
          <div className="flex items-center gap-2 flex-wrap">
            <CardTitle className="text-base">{tournament.name}</CardTitle>
            <StatusBadge status={tournament.status} />
          </div>
          <CardDescription>
            {tournament.participantIds.length} players · {formattedDate}
            {tournament.status === "active" && totalMatches > 0 && (
              <> · {completedMatches}/{totalMatches} matches played</>
            )}
            {tournament.status === "completed" && winner && (
              <> · Winner: <span className="font-semibold text-muted-foreground">{winner}</span></>
            )}
          </CardDescription>
          <CardAction>
            <span className="text-muted-foreground group-hover:text-muted-foreground transition-colors text-sm">→</span>
          </CardAction>
        </CardHeader>
      </Card>
    </Link>
  );
}
