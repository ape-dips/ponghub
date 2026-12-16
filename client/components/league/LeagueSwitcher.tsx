"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, ChevronsUpDown, Settings, UsersRound } from "lucide-react";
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
import type { AccountUser } from "@/components/auth/accountApi";
import { LEGACY_LEAGUE_ID, switchLeagueHref } from "@/lib/leaguePaths";
import { useLeagueId } from "./useLeague";

// The trigger as a round icon button, where the header has no room for the name.
const ICON_ONLY = "max-sm:size-11 max-sm:px-0 lg:max-xl:size-10 lg:max-xl:px-0 lg:max-xl:pl-0";
const ITEM = "min-h-11 gap-3 py-2 lg:min-h-0";

// The league's admins and site admins manage a league (#326).
const canManage = (user: AccountUser, leagueId: string) =>
  user.siteAdmin || user.memberships.some((m) => m.leagueId === leagueId && m.role === "admin");

/** `/`, the combined Leaderboard (#333). */
const ALL_LEAGUES = "All leagues";

const isAccountPage = (pathname: string) => pathname === "/settings" || pathname.startsWith("/settings/");

/** A league's settings page. Kept here, not imported from components/settings, so the header doesn't load the settings pages. */
const settingsHref = (leagueId: string) => `/league/${encodeURIComponent(leagueId)}/settings`;

/**
 * The header's league switcher (#267), with the `accounts` toggle on and a
 * signed-in user in at least one league. Lists the user's leagues and goes to the
 * same page in the picked one (switchLeagueHref), marking the current league;
 * on a league's settings, to the same section where you manage the other one
 * (#326). Under them, All leagues goes to `/`, the combined Leaderboard (#333),
 * and inside a league League settings is there for its admins and site admins.
 * A Radix menu, so it's keyboard first: Enter or the arrows open it, the arrows
 * move, Enter picks, Escape closes, and focus goes back to the trigger.
 * Below `sm`, and from `lg` until `xl` (next to the top nav), the trigger is the
 * icon alone, so the header fits in one row.
 */
export default function LeagueSwitcher() {
  const { enabled, user } = useAccount();
  const urlLeague = useLeagueId();
  const pathname = usePathname() ?? "/";
  if (!enabled || !user || user.memberships.length === 0) return null;

  // `/` is every league (#333) and your own settings belong to none; the other old URLs are the legacy league's.
  const allLeagues = pathname === "/";
  const current = urlLeague ?? (allLeagues || isAccountPage(pathname) ? null : LEGACY_LEAGUE_ID);
  const label = allLeagues ? ALL_LEAGUES : (user.memberships.find((m) => m.leagueId === current)?.name ?? "Leagues");
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-label={`${label}: switch league`}
          title={label}
          className={`shrink-0 rounded-full sm:max-w-40 sm:pl-2.5 ${ICON_ONLY}`}
        >
          <UsersRound className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate max-sm:hidden lg:max-xl:hidden">{label}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground max-sm:hidden lg:max-xl:hidden" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      {/* No closing animation: while one runs, the menu is still mounted and swallows a quick reopen. */}
      <DropdownMenuContent align="end" className="w-64 p-1.5 data-[state=closed]:animate-none!">
        <DropdownMenuLabel className="text-muted-foreground">Leagues</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {user.memberships.map((league) => {
          const isCurrent = league.leagueId === current;
          return (
            <DropdownMenuItem key={league.leagueId} asChild>
              <Link
                href={switchLeagueHref(pathname, league.leagueId, canManage(user, league.leagueId))}
                aria-current={isCurrent ? "page" : undefined}
                className={`${ITEM} aria-[current=page]:text-highlight`}
              >
                <Check className={isCurrent ? "size-4" : "invisible size-4"} aria-hidden="true" />
                <span className="min-w-0 truncate" title={league.name}>
                  {league.name}
                </span>
              </Link>
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/" aria-current={allLeagues ? "page" : undefined} className={`${ITEM} aria-[current=page]:text-highlight`}>
            <Check className={allLeagues ? "size-4" : "invisible size-4"} aria-hidden="true" />
            {ALL_LEAGUES}
          </Link>
        </DropdownMenuItem>
        {urlLeague !== null && canManage(user, urlLeague) && (
          <DropdownMenuItem asChild>
            <Link href={settingsHref(urlLeague)} className={ITEM}>
              <Settings className="size-4" aria-hidden="true" />
              League settings
            </Link>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
