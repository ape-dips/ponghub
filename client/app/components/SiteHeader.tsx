'use client';

import Image from "next/image";
import Link from "next/link";
import AuthControls from "./AuthControls";
import AppNavigationMenu from "./AppNavigationMenu";

export default function SiteHeader() {
  return (
    <header className="site-header pointer-events-auto">
      <div className="site-header__inner pointer-events-auto">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-center gap-4">
          <Link href="/" className="site-header__brand" aria-label="PongHub home">
            <Image
              src="/ponghub-logo.svg"
              alt="PongHub logo"
              width={120}
              height={45}
              priority
            />
          </Link>
          <AppNavigationMenu />
          <div className="site-header__actions">
            <AuthControls />
          </div>
        </div>
      </div>
    </header>
  );
}
