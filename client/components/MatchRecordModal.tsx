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
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto px-4 pb-4 pt-14 sm:px-6 sm:pb-6">
        <DialogTitle className="sr-only">Record match</DialogTitle>
        <MatchResultForm
          players={players}
          mmrConfig={mmrConfig}
          initialPlayerOneId={initialPlayerOneId}
          initialPlayerTwoId={initialPlayerTwoId}
          bare
        />
      </DialogContent>
    </Dialog>
  );
}
