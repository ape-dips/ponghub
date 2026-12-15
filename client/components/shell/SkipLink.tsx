"use client";

import type { MouseEvent } from "react";
import { focusSectionHeading } from "@/components/settings/focus";

/** The id of the shell's content wrapper (AppShell), where the skip link sends focus. */
export const CONTENT_ID = "content";

/**
 * The first Tab stop on every page (#310): jumps past the header and its nav
 * to the page. Hidden (sr-only) until it has focus, then shown over the header's
 * top-left corner. It moves focus itself so the URL keeps no #content.
 * On a page with a side menu (settings, #325) it skips that too, to the section's heading.
 */
export default function SkipLink() {
  const skip = (event: MouseEvent<HTMLAnchorElement>) => {
    if (focusSectionHeading()) {
      event.preventDefault();
      return;
    }
    const target = document.getElementById(CONTENT_ID);
    if (!target) return;
    event.preventDefault();
    target.focus();
  };
  return (
    <a
      href={`#${CONTENT_ID}`}
      onClick={skip}
      className="sr-only rounded-md bg-primary text-sm font-medium text-primary-foreground shadow-sm outline-none focus:fixed focus:top-[calc(env(safe-area-inset-top)+0.5rem)] focus:left-4 focus:z-50 focus:m-0 focus:h-auto focus:w-auto focus:overflow-visible focus:px-4 focus:py-3 focus:[clip-path:none] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      Skip to content
    </a>
  );
}
