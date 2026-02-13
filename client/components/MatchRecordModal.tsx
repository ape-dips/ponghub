"use client";

import type { MmrConfig, Player } from "@/lib/types";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import MatchResultForm from "@/app/match/report/MatchResultForm";

type MatchRecordModalProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  players: Player[];
  mmrConfig?: MmrConfig;
  initialPlayerOneId?: number;
  initialPlayerTwoId?: number;
};

/**
 * Modal dialog for recording match results directly from the leaderboard
 * Wraps MatchResultForm with dialog styling and overlay
 */
export default function MatchRecordModal({
  isOpen,
  onOpenChange,
  players,
  mmrConfig,
  initialPlayerOneId,
  initialPlayerTwoId,
}: MatchRecordModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto p-0">
        <DialogTitle className="sr-only">Record Match Result</DialogTitle>
        <MatchResultForm
          players={players}
          mmrConfig={mmrConfig}
          initialPlayerOneId={initialPlayerOneId}
          initialPlayerTwoId={initialPlayerTwoId}
        />
      </DialogContent>
    </Dialog>
  );
}
