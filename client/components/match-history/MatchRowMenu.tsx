"use client";

import Link from "next/link";
import { useRef } from "react";
import { Ellipsis, Pencil, RotateCcw, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Match } from "@/lib/types";
import { useGroupHref } from "@/components/group/useGroup";

const ITEM = "min-h-11 px-3 text-base lg:min-h-9 lg:text-sm";

type MatchRowMenuProps = {
  match: Match;
  playerOneName: string;
  playerTwoName: string;
  editDisabled: boolean;
  isDeleting: boolean;
  onEdit: () => void;
  onDelete: () => void;
};

/** Edit, Rematch and Delete for one history row, behind one 44px button. */
export default function MatchRowMenu({
  match,
  playerOneName,
  playerTwoName,
  editDisabled,
  isDeleting,
  onEdit,
  onDelete,
}: MatchRowMenuProps) {
  const toHref = useGroupHref();
  // After Edit or Delete, focus belongs to the edit form or a dialog
  // (confirm, sign in), not back on the trigger.
  const acted = useRef(false);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 lg:size-9"
        aria-label={`Actions for ${playerOneName} vs ${playerTwoName}`}
        title="Actions"
        disabled={isDeleting}
      >
        <Ellipsis className="size-5" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-44"
        onCloseAutoFocus={(event) => {
          if (acted.current) event.preventDefault();
          acted.current = false;
        }}
      >
        <DropdownMenuItem
          className={ITEM}
          disabled={editDisabled}
          onSelect={() => {
            acted.current = true;
            onEdit();
          }}
        >
          <Pencil className="size-4" aria-hidden="true" />
          Edit
        </DropdownMenuItem>
        <DropdownMenuItem className={ITEM} asChild>
          <Link href={toHref(`/match?p1=${match.playerIds[0]}&p2=${match.playerIds[1]}`)}>
            <RotateCcw className="size-4" aria-hidden="true" />
            Rematch
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className={`${ITEM} text-loss focus:text-loss`}
          onSelect={() => {
            acted.current = true;
            onDelete();
          }}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
