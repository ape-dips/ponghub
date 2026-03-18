'use client';

import Image from "next/image";
import Link from "next/link";
import AuthControls from "./AuthControls";
import AppNavigationMenu, { navSections } from "./AppNavigationMenu";
import { MobileNavDrawer } from "./MobileNavDrawer";

export default function SiteHeader() {
  return (
    <header className="site-header pointer-events-auto">
      <div className="site-header__inner pointer-events-auto">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="site-header__brand shrink-0" aria-label="PongHub home">
            <Image
              src="/ponghub-logo.svg"
              alt="PongHub logo"
              width={120}
              height={45}
              priority
            />
          </Link>
          
          <AppNavigationMenu />

          <div className="site-header__actions flex items-center gap-2">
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
      </div>
    </header>
  );
}
