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
import { useLeagueHref } from "@/components/league/useLeague";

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
  const toHref = useLeagueHref();
  // Edit and Delete run once the menu has closed and put focus back on this
  // button: the edit form can then take focus, and a confirmation or sign-in
  // dialog returns focus here, not to <body> (#297).
  const pending = useRef<(() => void) | null>(null);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 lg:size-9"
        aria-label={`Actions for ${playerOneName} vs ${playerTwoName}`}
        title="Actions"
        data-match-actions={match.id}
        disabled={isDeleting}
      >
        <Ellipsis className="size-5" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-44"
        loop
        onCloseAutoFocus={() => {
          const action = pending.current;
          pending.current = null;
          // After Radix has focused the trigger, which happens right after this handler.
          if (action) queueMicrotask(action);
        }}
      >
        <DropdownMenuItem
          className={ITEM}
          disabled={editDisabled}
          onSelect={() => {
            pending.current = onEdit;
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
            pending.current = onDelete;
          }}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
