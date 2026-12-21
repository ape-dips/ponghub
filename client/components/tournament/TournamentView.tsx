"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, Tv } from "lucide-react";
import { useAuthGate } from "@/components/auth/useAuthGate";
import { useLeagueApi } from "@/components/league/useLeague";
import { knockoutSlotLabels } from "@/lib/tournamentGroups";
import type { PlayerIdentity, Tournament, TournamentMatch } from "@/lib/types";
import { useIsMounted } from "@/lib/useIsMounted";
import { championPath, knockoutRounds, thirdPlaceMatch, upNext } from "./bracket";
import { GroupStage } from "./GroupStage";
import { KnockoutBracket } from "./KnockoutBracket";
import { KnockoutRounds } from "./KnockoutRounds";
import { RecordMatchDialog } from "./RecordMatchDialog";
import { Segmented } from "./Segmented";
import { EditSeriesLengths, formatsSummary } from "./SeriesLengths";
import { useCardFocus } from "./useCardFocus";
import { ChampionBanner, ChampionDialog, DeleteTournament, StatusBadge, UpNext } from "./TournamentSummary";
import { useLeagueHref } from "@/components/league/useLeague";

type TournamentViewProps = {
  initialTournament: Tournament;
  players: PlayerIdentity[];
  /** Formatted on the server, so it can't differ at hydration. */
  createdLabel: string;
};

type Stage = "group" | "knockout";

export function TournamentView({ initialTournament, players, createdLabel }: TournamentViewProps) {
  const api = useLeagueApi();
  const toHref = useLeagueHref();
  const gate = useAuthGate("Sign in to record results");
  const mounted = useIsMounted();
  const router = useRouter();
  const [tournament, setTournament] = useState(initialTournament);
  const [activeMatch, setActiveMatch] = useState<TournamentMatch | null>(null);
  const [showChampion, setShowChampion] = useState(false);
  const [pickedStage, setPickedStage] = useState<Stage | null>(null);
  const cardFocus = useCardFocus();

  // Auth comes from localStorage and the session, so it waits for hydration (server and first render match).
  const canRecord = mounted && gate.signedIn;
  // Signed in without the role: the gate says which role it takes instead of opening the result.
  const openMatch = (match: TournamentMatch) => {
    if (!gate.ensureAllowed("tournamentMatch.record")) return;
    // Remember the card, so closing the result puts focus back on it (#306).
    cardFocus.remember();
    setActiveMatch(match);
  };
  const names = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  const rounds = useMemo(() => knockoutRounds(tournament), [tournament]);
  const third = useMemo(() => thirdPlaceMatch(tournament), [tournament]);
  const slots = useMemo(() => knockoutSlotLabels(tournament), [tournament]);
  const champion = useMemo(() => championPath(tournament), [tournament]);
  const next = useMemo(() => (tournament.status === "active" ? upNext(tournament) : []), [tournament]);

  const isGroups = tournament.kind === "groups" && (tournament.groups?.length ?? 0) > 0;
  const stage: Stage = pickedStage ?? (isGroups && tournament.stage === "group" ? "group" : "knockout");
  const championName = tournament.winnerId !== undefined ? (names.get(tournament.winnerId) ?? "Unknown") : null;

  const handleDelete = async () => {
    if (!gate.ensureAllowed("tournament.delete")) return false;
    try {
      const response = await fetch(`${api}/tournaments/${tournament.id}`, {
        method: "DELETE",
        headers: gate.authHeaders,
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Could not delete tournament");
      }
      toast.success("Tournament deleted");
      router.push(toHref("/tournament"));
      return true;
    } catch (error) {
      toast.error("Could not delete tournament", { description: error instanceof Error ? error.message : undefined });
      return false;
    }
  };

  // Knockout results wait for the whole group stage, even where both players are placed.
  const canRecordKnockout = canRecord && tournament.stage !== "group";
  const knockout = (
    <>
      <div className="md:hidden">
        <KnockoutRounds rounds={rounds} names={names} canRecord={canRecordKnockout} onOpen={openMatch} champion={champion} slots={slots} thirdPlace={third} />
      </div>
      <div className="hidden md:block">
        <KnockoutBracket rounds={rounds} names={names} canRecord={canRecordKnockout} onOpen={openMatch} champion={champion} slots={slots} thirdPlace={third} />
      </div>
    </>
  );

  return (
    <div className="flex flex-col gap-8">
      <div className="-mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground sm:-mt-4">
        <Link href={toHref("/tournament")} className="-ml-2 inline-flex h-11 items-center gap-1 rounded-md px-2 hover:text-foreground lg:h-9">
          <ChevronLeft className="size-4" aria-hidden="true" />
          Tournaments
        </Link>
        <StatusBadge status={tournament.status} />
        <span>
          {`${tournament.participantIds.length} players · ${isGroups ? "Groups + knockout" : "Knockout"} · ${createdLabel}`}
          {tournament.formats && ` · ${formatsSummary(tournament.formats)}`}
        </span>
        <Link
          href={toHref(`/tournament/${tournament.id}/display`)}
          aria-label="Show on a TV"
          title="Show on a TV"
          className="-ml-2 inline-flex size-11 items-center justify-center rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:size-9"
        >
          <Tv className="size-4" aria-hidden="true" />
        </Link>
      </div>

      {/* Capped like Up next, so the two share a right edge on a wide screen. */}
      {championName && <div className="lg:max-w-2xl"><ChampionBanner name={championName} /></div>}

      {/* The hint sits with the matches it's about, and its Sign in opens the dialog right here (#419). */}
      <div className="space-y-3">
        <UpNext matches={next} names={names} canRecord={canRecord} onOpen={openMatch} totalRounds={rounds.length} />
        {mounted && !gate.signedIn && tournament.status === "active" && (
          <p className="text-sm text-muted-foreground">
            <button
              type="button"
              onClick={() => gate.ensureAllowed("tournamentMatch.record")}
              className="-my-3 inline-flex min-h-11 items-center rounded-sm font-medium text-highlight underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-6"
            >
              Sign in
            </button>
            {" to record match results."}
          </p>
        )}
      </div>

      <section aria-labelledby="stage-heading" className="space-y-4">
        {isGroups ? (
          <>
            <h2 id="stage-heading" className="sr-only">Stages</h2>
            <Segmented
              label="Stage"
              className="sm:max-w-xs"
              value={stage}
              onChange={(v) => setPickedStage(v as Stage)}
              options={[
                { value: "group", label: "Groups" },
                { value: "knockout", label: "Knockout" },
              ]}
            />
            {stage === "group" ? (
              <GroupStage tournament={tournament} names={names} canRecord={canRecord} onOpen={openMatch} />
            ) : (
              knockout
            )}
          </>
        ) : (
          <>
            <h2 id="stage-heading" className="font-display text-2xl tracking-wide text-foreground sm:text-3xl">Bracket</h2>
            {knockout}
          </>
        )}
      </section>

      {canRecord && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          {tournament.status === "active" && <EditSeriesLengths tournament={tournament} onSaved={setTournament} />}
          <DeleteTournament name={tournament.name} onDelete={handleDelete} />
        </div>
      )}

      {activeMatch && (
        <RecordMatchDialog
          tournament={tournament}
          match={activeMatch}
          players={players}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            cardFocus.restore(activeMatch.id);
          }}
          onClose={() => setActiveMatch(null)}
          onSaved={(updated) => {
            setTournament(updated);
            setActiveMatch(null);
            // The champion is named by the final, even while third place is still to play.
            if (updated.winnerId !== undefined && tournament.winnerId === undefined) setShowChampion(true);
            if (updated.stage === "knockout" && tournament.stage === "group") setPickedStage(null);
          }}
        />
      )}

      {showChampion && championName && (
        <ChampionDialog name={championName} tournamentName={tournament.name} onClose={() => setShowChampion(false)} />
      )}
    </div>
  );
}
