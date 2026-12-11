"use client";

import Link from "next/link";
import { Check, ChevronsUpDown, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAccount } from "@/components/auth/AccountContext";
import { LEGACY_SLUG, switchGroupHref } from "@/lib/groupPaths";
import { useGroupSlug, useLeaguePath } from "./useGroup";

// The trigger as a round icon button, where the header has no room for the name.
const ICON_ONLY = "max-sm:size-11 max-sm:px-0 lg:max-xl:size-10 lg:max-xl:px-0 lg:max-xl:pl-0";

/**
 * The header's group switcher (#267), with the `accounts` toggle on and a
 * signed-in user in at least one group. Lists the user's groups and goes to the
 * same page in the picked one (switchGroupHref), marking the current group.
 * A Radix menu, so it's keyboard first: Enter or the arrows open it, the arrows
 * move, Enter picks, Escape closes, and focus goes back to the trigger.
 * Below `sm`, and from `lg` until `xl` (next to the top nav), the trigger is the
 * icon alone, so the header fits in one row.
 */
export default function GroupSwitcher() {
  const { enabled, user } = useAccount();
  const current = useGroupSlug() ?? LEGACY_SLUG;
  const path = useLeaguePath();
  if (!enabled || !user || user.memberships.length === 0) return null;

  const label = user.memberships.find((m) => m.slug === current)?.name ?? "Groups";
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-label={`${label}: switch group`}
          title={label}
          className={`shrink-0 rounded-full sm:max-w-40 sm:pl-2.5 ${ICON_ONLY}`}
        >
          <UsersRound className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate max-sm:hidden lg:max-xl:hidden">{label}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground max-sm:hidden lg:max-xl:hidden" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 p-1.5">
        <DropdownMenuLabel className="text-muted-foreground">Groups</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {user.memberships.map((group) => {
          const isCurrent = group.slug === current;
          return (
            <DropdownMenuItem key={group.groupId} asChild>
              <Link
                href={switchGroupHref(path, group.slug)}
                aria-current={isCurrent ? "page" : undefined}
                className="min-h-11 gap-3 py-2 aria-[current=page]:text-highlight lg:min-h-0"
              >
                <Check className={isCurrent ? "size-4" : "invisible size-4"} aria-hidden="true" />
                <span className="min-w-0 truncate" title={group.name}>
                  {group.name}
                </span>
              </Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
