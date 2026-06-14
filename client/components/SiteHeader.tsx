'use client';

import Image from "next/image";
import Link from "next/link";
import AuthControls from "./AuthControls";
import AppNavigationMenu, { navSections } from "./AppNavigationMenu";
import { MobileNavDrawer } from "./MobileNavDrawer";

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-primary/40 bg-background">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center px-4 sm:px-6">
        {/* Left column — mobile logo only, acts as flex-1 spacer on desktop */}
        <div className="flex flex-1 items-center">
          <Link href="/" className="shrink-0 md:hidden" aria-label="PongHub home">
            <Image
              src="/ponghub-logo.svg"
              alt="PongHub logo"
              width={120}
              height={45}
              priority
            />
          </Link>
        </div>

        {/* Center column — logo + nav buttons + auth as one group, naturally centered */}
        <div className="hidden md:flex items-center">
          <Link href="/" aria-label="PongHub home" className="flex items-center px-3">
            <Image src="/ponghub-logo.svg" alt="PongHub logo" width={90} height={34} priority />
          </Link>
          <AppNavigationMenu />
          <div className="pl-2">
            <AuthControls />
          </div>
        </div>

        {/* Right column — mobile controls only on desktop, flex-1 keeps centering balanced */}
        <div className="flex flex-1 justify-end items-center gap-2">
          <MobileNavDrawer
            sections={[
              { label: 'Match', items: navSections.match },
              { label: 'Players', items: navSections.players },
              { label: 'Tournament', items: [{ title: 'Tournaments', href: '/tournament', description: 'Manage and view brackets.' }] },
              { label: 'Records', items: [{ title: 'Hall of Fame', href: '/stats', description: 'All-time records and achievements.' }] },
            ]}
          />
        </div>
      </div>
    </header>
  );
}
