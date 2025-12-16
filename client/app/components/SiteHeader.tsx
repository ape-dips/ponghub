'use client';

import Image from "next/image";
import Link from "next/link";
import AuthControls from "./AuthControls";

export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link href="/" className="site-header__brand" aria-label="PongHub home">
          <Image
            src="/ponghub-logo.svg"
            alt="PongHub logo"
            width={120}
            height={45}
            priority
          />
        </Link>
        <div className="site-header__actions">
          <AuthControls />
        </div>
      </div>
    </header>
  );
}
