"use client";

import { useEffect, useRef, type ReactNode } from "react";
import IdleScreensaver from "./IdleScreensaver";
import SiteHeader from "./SiteHeader";
import MobileTabBar from "./shell/MobileTabBar";
import SiteFooter from "./shell/SiteFooter";
import SkipLink, { CONTENT_ID } from "./shell/SkipLink";
import AuthLayer from "./auth/AuthLayer";
import { useLeaguePath } from "./league/useLeague";

/** Radix modals (dialogs, sheets, modal menus) set this on <body> while open. */
const MODAL_OPEN = "data-scroll-locked";

/**
 * Full-screen pages for screens on the office wall: the tournament on a TV (/tournament/<id>/display) and the
 * voice-recording tablet (/match/voice), also inside a league (#266). No header, nav, footer or screensaver.
 */
const FULL_SCREEN = /^\/(tournament\/[^/]+\/display|match\/voice(\/collect)?)\/?$/;

/**
 * Makes the shell inert while a Radix modal is open. Radix hides everything
 * outside the modal with aria-hidden, but leaves it focusable, so axe reports
 * aria-hidden-focus (#183). Modals portal to <body>, outside the shell, so
 * they stay usable. The observer runs before Radix returns focus on close.
 */
function useInertWhileModalOpen() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sync = () => {
      if (ref.current) ref.current.inert = document.body.hasAttribute(MODAL_OPEN);
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: [MODAL_OPEN] });
    sync();
    return () => observer.disconnect();
  }, []);
  return ref;
}

export default function AppShell({ children }: { children: ReactNode }) {
  const shell = useInertWhileModalOpen();
  const pathname = useLeaguePath();
  if (FULL_SCREEN.test(pathname)) return <AuthLayer>{children}</AuthLayer>;
  return (
    <AuthLayer>
      <IdleScreensaver />
      <div ref={shell} className="flex min-h-dvh flex-col">
        <SkipLink />
        <SiteHeader />
        {/* Pages render their own <main>. The bottom padding keeps the tab bar off the last row.
            tabIndex -1: the skip link focuses it, so the next Tab is the page's first control. */}
        <div
          id={CONTENT_ID}
          tabIndex={-1}
          className="flex flex-1 flex-col pb-[calc(var(--tab-bar-height)+env(safe-area-inset-bottom))] outline-none lg:pb-0"
        >
          {children}
          <SiteFooter />
        </div>
        <MobileTabBar />
      </div>
    </AuthLayer>
  );
}
