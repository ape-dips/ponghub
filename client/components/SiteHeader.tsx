"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useLeagueHref, useLeaguePath } from "@/components/league/useLeague";
import { useNavLeague, useRememberLeague } from "@/components/league/useNavLeague";
import { joinFirstLink } from "@/components/league/joinFirst";
import AuthControls from "./AuthControls";
import LeagueSwitcher from "./league/LeagueSwitcher";
import PongHubLogo from "./PongHubLogo";
import DesktopNav from "./shell/DesktopNav";
import { isActive, record } from "./shell/navItems";

/**
 * Below `lg`: a 56px top bar with the logo and sign-in (the tab bar has the
 * nav). From `lg`: logo, the top nav, Record match and sign-in in one row.
 * With the `accounts` toggle on, the league switcher sits next to sign-in.
 * Gutters match PageWrapper so the logo lines up with the page heading.
 */
export default function SiteHeader() {
  const pathname = useLeaguePath();
  const toHref = useLeagueHref();
  useRememberLeague();
  // Record match follows the user's league on a page of no league; in no league it points at joining one (#339).
  const nav = useNavLeague();
  const joinFirst = nav.target.kind === "join";
  const recordName = nav.nameFor(record.name ?? record.label, record.href);
  const RecordIcon = record.icon;
  return (
    <header className="sticky top-0 z-40 w-full border-b border-primary/40 bg-background pt-[env(safe-area-inset-top)]">
      {/* --header-height (globals.css): 56px, 64px from lg. The scroll padding that keeps focus clear of the header uses it too. */}
      <div className="mx-auto flex h-(--header-height) w-full max-w-6xl items-center gap-4 px-4 sm:px-6 lg:gap-6 lg:px-8">
        <Link
          href={toHref("/")}
          aria-label="PongHub home"
          className="-ml-1 flex h-11 shrink-0 items-center rounded-md px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PongHubLogo width={96} height={36} />
        </Link>
        <DesktopNav />
        <div className="ml-auto flex min-w-0 items-center gap-3">
          <Link
            href={nav.toHref(record.href)}
            aria-label={recordName}
            title={recordName}
            {...(joinFirst ? joinFirstLink : {})}
            aria-current={isActive(record, pathname) ? "page" : undefined}
            // In no league, Join above the table is the one filled action (design-principles, Mobile first §7).
            className={cn(buttonVariants({ size: "sm", variant: joinFirst ? "outline" : "default" }), "hidden rounded-full pl-3 lg:inline-flex")}
          >
            <RecordIcon className="size-4" aria-hidden="true" strokeWidth={2.5} />
            {record.name}
          </Link>
          <LeagueSwitcher />
          <AuthControls />
        </div>
      </div>
    </header>
  );
}
