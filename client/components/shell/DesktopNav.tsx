"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useGroupHref, useGroupSlug, useLeaguePath } from "@/components/group/useGroup";
import { history, isActive, isMoreActive, leaderboard, moreItemsFor, tournaments } from "./navItems";

const link =
  "inline-flex h-9 items-center gap-1 rounded-full px-3 text-sm font-semibold text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-muted aria-[current=page]:text-foreground data-[active=true]:text-foreground data-[state=open]:bg-muted data-[state=open]:text-foreground";

/** The top nav from `lg`: the same pages as the tab bar, in the same order, with no descriptions. */
export default function DesktopNav() {
  // Inside a group (/group/<slug>/...) the links stay in it and "active" ignores the prefix (#266).
  const pathname = useLeaguePath();
  const toHref = useGroupHref();
  const slug = useGroupSlug();
  return (
    <nav aria-label="Main" className="hidden lg:block">
      <ul className="flex items-center gap-1">
        {[leaderboard, history, tournaments].map((item) => (
          <li key={item.href}>
            <Link href={toHref(item.href)} aria-current={isActive(item, pathname) ? "page" : undefined} className={link}>
              {item.label}
            </Link>
          </li>
        ))}
        <li>
          {/* Not modal: nothing behind it gets aria-hidden, and the page stays scrollable. */}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className={link} data-active={isMoreActive(pathname)}>
              More
              <ChevronDown className="size-4" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52 p-1.5">
              {moreItemsFor(slug).map((item) => {
                const Icon = item.icon;
                return (
                  <DropdownMenuItem key={item.href} asChild>
                    <Link
                      href={toHref(item.href)}
                      aria-current={isActive(item, pathname) ? "page" : undefined}
                      className="gap-3 py-2 aria-[current=page]:text-highlight"
                    >
                      <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                      {item.label}
                    </Link>
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </li>
      </ul>
    </nav>
  );
}
