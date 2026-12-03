"use client";

import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import type { MmrConfig, Player } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { useAuthGate } from "@/components/auth/useAuthGate";
import LeaderboardSettings from "../LeaderboardSettings";
import MatchRecordModal from "../MatchRecordModal";
import PageWrapper from "../PageWrapper";
import LeaderboardTable from "./LeaderboardTable";
import type { LeaderboardRowData } from "./types";

type LeaderboardClientProps = {
  players: Player[];
  tableRows: LeaderboardRowData[];
  seasonCountdown: string | null;
  leaderboardTotalsVisible: boolean;
  placementRulesActive: boolean;
  streakThreshold: number;
  mmrConfig?: MmrConfig;
  lastPlayedCutoff: number;
  seasonWinsByPlayerId: Record<number, number[]>;
  /** Shown under the table: the week's recap and recent matches. */
  bottomContent?: ReactNode;
};

export default function LeaderboardClient({
  players,
  tableRows,
  seasonCountdown,
  leaderboardTotalsVisible,
  placementRulesActive,
  streakThreshold,
  mmrConfig,
  lastPlayedCutoff,
  seasonWinsByPlayerId,
  bottomContent,
}: LeaderboardClientProps) {
  const [isMatchRecordOpen, setIsMatchRecordOpen] = useState(false);
  const { ensureAuthenticated } = useAuthGate();

  const handleNewClick = () => {
    if (!ensureAuthenticated("Sign in to record matches")) return;
    setIsMatchRecordOpen(true);
  };

  return (
    <PageWrapper title="Leaderboard" className="max-w-6xl">
      <section
        aria-labelledby="leaderboard-rankings-heading"
        className="flex flex-col gap-2 md:rounded-2xl md:border md:border-border md:bg-card md:p-4 lg:p-6"
      >
        <h2 id="leaderboard-rankings-heading" className="sr-only">
          Rankings
        </h2>
        <div className="flex items-center gap-2">
          {seasonCountdown ? (
            <span className="rounded-full bg-muted px-3 py-1 font-stats text-sm text-muted-foreground">
              {seasonCountdown}
            </span>
          ) : null}
          <div className="ml-auto flex items-center gap-1">
            <LeaderboardSettings placementRulesActive={placementRulesActive} />
            {/* Outline, not filled: the Record tab (phone) and the header's Record match
                (desktop) are the screen's one primary action (design principles, mobile first 7). */}
            <Button
              variant="outline"
              className="h-11 gap-1.5 rounded-xl px-4 text-base lg:h-10"
              onClick={handleNewClick}
              aria-label="New: Record a match"
              title="Record a match"
            >
              <Plus className="size-4" aria-hidden="true" />
              New
            </Button>
          </div>
        </div>
        <LeaderboardTable
          rows={tableRows}
          totalsVisible={leaderboardTotalsVisible}
          streakThreshold={streakThreshold}
          lastPlayedCutoff={lastPlayedCutoff}
          seasonWinsByPlayerId={seasonWinsByPlayerId}
          mmrConfig={mmrConfig}
        />
      </section>

      {bottomContent}
      <MatchRecordModal
        isOpen={isMatchRecordOpen}
        onOpenChange={setIsMatchRecordOpen}
        players={players}
        mmrConfig={mmrConfig}
      />
    </PageWrapper>
  );
}
