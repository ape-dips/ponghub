"use client";

import { useState } from "react";
import Link from "next/link";
import { Ellipsis } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useKeyboardOpen } from "./useKeyboardOpen";
import { useLeagueHref, useLeagueId, useLeaguePath } from "@/components/league/useLeague";
import { history, isActive, isMoreActive, leaderboard, moreItemsFor, record, tournaments, type NavItem } from "./navItems";

const tab =
  "group flex min-w-0 flex-auto flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium text-muted-foreground transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:text-highlight data-[active=true]:text-highlight";
const pill =
  "flex h-8 w-14 max-w-full items-center justify-center rounded-full transition-colors group-aria-[current=page]:bg-highlight/15 group-data-[active=true]:bg-highlight/15";
const label = "max-w-full truncate leading-4 tracking-tight";

function Tab({ item, pathname }: { item: NavItem; pathname: string }) {
  const Icon = item.icon;
  const current = isActive(item, pathname);
  const toHref = useLeagueHref();
  return (
    <Link href={toHref(item.href)} aria-label={item.name} aria-current={current ? "page" : undefined} className={tab}>
      <span className={pill}>
        <Icon className="size-5" aria-hidden="true" strokeWidth={current ? 2.25 : 1.75} />
      </span>
      <span className={label}>{item.label}</span>
    </Link>
  );
}

/** Record: the primary action, a filled pill in the centre. */
function RecordTab({ pathname }: { pathname: string }) {
  const Icon = record.icon;
  const current = isActive(record, pathname);
  const toHref = useLeagueHref();
  return (
    <Link href={toHref(record.href)} aria-label={record.name} aria-current={current ? "page" : undefined} className={tab}>
      <span className="flex h-8 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-transform group-active:scale-95">
        <Icon className="size-5" aria-hidden="true" strokeWidth={2.5} />
      </span>
      <span className={label}>{record.label}</span>
    </Link>
  );
}

function MoreTab({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false);
  const toHref = useLeagueHref();
  const leagueId = useLeagueId();
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className={tab} data-active={isMoreActive(pathname) || open}>
        <span className={pill}>
          <Ellipsis className="size-5" aria-hidden="true" />
        </span>
        <span className={label}>More</span>
      </SheetTrigger>
      <SheetContent aria-describedby={undefined}>
        <SheetTitle className="px-4 pt-5 pb-2">More</SheetTitle>
        <ul className="flex flex-col px-2 pb-4">
          {moreItemsFor(leagueId).map((item) => {
            const Icon = item.icon;
            const current = isActive(item, pathname);
            return (
              <li key={item.href}>
                <Link
                  href={toHref(item.href)}
                  onClick={() => setOpen(false)}
                  aria-current={current ? "page" : undefined}
                  className="flex min-h-14 items-center gap-4 rounded-xl px-3 text-base font-medium text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-muted aria-[current=page]:text-highlight"
                >
                  <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </SheetContent>
    </Sheet>
  );
}

/**
 * The phone and tablet navigation: five tabs fixed to the bottom edge, above
 * the home indicator. Hidden from `lg`, where SiteHeader shows the top nav.
 * AppShell pads the page by `--tab-bar-height` so the bar never covers content.
 * It steps aside while the on-screen keyboard is open, where it would ride up
 * and cover the field being typed in.
 */
export default function MobileTabBar() {
  // Inside a league (/league/<id>/...) the tabs stay in it and "active" ignores the prefix (#266).
  const pathname = useLeaguePath();
  const keyboardOpen = useKeyboardOpen();
  return (
    <nav
      aria-label="Main"
      data-tab-bar
      hidden={keyboardOpen}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {/* The 1px top border counts towards --tab-bar-height, so the shell pads by exactly the bar.
          Each tab starts at its own width and shares the rest (flex-auto), not five equal columns:
          at 320px "Leaderboard" and "Tournaments" need the room "History" and "More" don't. */}
      <div className="mx-auto flex h-[calc(var(--tab-bar-height)-1px)] max-w-xl px-1">
        <Tab item={leaderboard} pathname={pathname} />
        <Tab item={history} pathname={pathname} />
        <RecordTab pathname={pathname} />
        <Tab item={tournaments} pathname={pathname} />
        <MoreTab pathname={pathname} />
      </div>
    </nav>
  );
}
