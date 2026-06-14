"use client";

import * as React from "react";
import Link from "next/link";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuIndicator,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuViewport,
  navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu";

export const navSections = {
  match: [
    {
      title: "New",
      href: "/match",
      description: "Record the latest match result.",
    },
    {
      title: "History",
      href: "/history",
      description: "Review recent matches and outcomes.",
    },
  ],
  players: [
    {
      title: "Insights",
      href: "/players/insights",
      description: "Deep dive into ELO trends and head-to-heads.",
    },
    {
      title: "Compare",
      href: "/players/compare",
      description: "Compare two players side-by-side.",
    },
    {
      title: "Manage",
      href: "/players",
      description: "Add, edit, or retire players.",
    },
  ],
};

export default function AppNavigationMenu() {
  return (
    <NavigationMenu className="hidden md:flex">
      <NavigationMenuList className="justify-start">
        <NavigationMenuItem>
          <NavigationMenuLink asChild>
            <Link href="/" className={navigationMenuTriggerStyle()}>
              Leaderboard
            </Link>
          </NavigationMenuLink>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuTrigger>Match</NavigationMenuTrigger>
          <NavigationMenuContent>
            <ul className="grid w-60 gap-2 p-3">
              {navSections.match.map((item) => (
                <ListItem key={item.title} href={item.href} title={item.title}>
                  {item.description}
                </ListItem>
              ))}
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuTrigger>Players</NavigationMenuTrigger>
          <NavigationMenuContent>
            <ul className="grid w-[280px] gap-2 p-3">
              {navSections.players.map((item) => (
                <ListItem key={item.title} href={item.href} title={item.title}>
                  {item.description}
                </ListItem>
              ))}
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink asChild>
            <Link href="/tournament" className={navigationMenuTriggerStyle()}>
              Tournament
            </Link>
          </NavigationMenuLink>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink asChild>
            <Link href="/stats" className={navigationMenuTriggerStyle()}>
              Hall of Fame
            </Link>
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
      <NavigationMenuIndicator />
      <NavigationMenuViewport />
    </NavigationMenu>
  );
}

function ListItem({
  title,
  children,
  href,
  ...props
}: React.ComponentPropsWithoutRef<"li"> & { href: string }) {
  return (
    <li {...props}>
      <NavigationMenuLink asChild>
        <Link
          href={href}
          className="block rounded-xl px-3 py-2 text-sm transition-colors hover:bg-muted"
        >
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium leading-none text-foreground">{title}</span>
            <span className="text-xs text-muted-foreground line-clamp-2">{children}</span>
          </div>
        </Link>
      </NavigationMenuLink>
    </li>
  );
}
