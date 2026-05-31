'use client';

import Image from "next/image";
import Link from "next/link";
import AuthControls from "./AuthControls";
import AppNavigationMenu, { navSections } from "./AppNavigationMenu";
import { MobileNavDrawer } from "./MobileNavDrawer";

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="shrink-0" aria-label="PongHub home">
          <Image
            src="/ponghub-logo.svg"
            alt="PongHub logo"
            width={120}
            height={45}
            priority
          />
        </Link>

        <AppNavigationMenu />

        <div className="flex items-center gap-2">
          <AuthControls />
          <MobileNavDrawer
            sections={[
              { label: 'Match', items: navSections.match },
              { label: 'Players', items: navSections.players },
              { label: 'Tournament', items: [{ title: 'Tournaments', href: '/tournament', description: 'Manage and view brackets.' }] },
            ]}
          />
        </div>
      </div>
    </header>
  );
}
