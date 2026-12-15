"use client";

import { createContext, useContext, useEffect, useId, useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { SECTION_HEADING, focusFirstShown, focusSectionHeading } from "./focus";
import { currentItem, type SettingsGroup, type SettingsItem } from "./sections";

// A settings page with sections (#325), for your own settings and a league's
// (#326). From `lg`: the page heading, a side menu and the section beside it.
// Below `lg`: the home URL is a list of the sections you tap into, and each
// section has a back link naming the page above its own heading. Each section
// is its own URL. Focus goes to the section's heading on navigation, and back
// to the section's link in the list when you go back.

type Frame = { title: string; home: string };
const FrameContext = createContext<Frame>({ title: "Settings", home: "/settings" });

const PAGE_HEADING = "font-display text-4xl leading-[1.1] tracking-wide break-words text-foreground uppercase outline-none sm:text-5xl lg:text-6xl";
const LINK_ID = "data-settings-link";
const ring = "outline-none focus-visible:ring-2 focus-visible:ring-ring";

function useFocusOnNavigation(pathname: string, home: string) {
  const previous = useRef(pathname);
  useEffect(() => {
    const from = previous.current;
    previous.current = pathname;
    if (from === pathname) return;
    // Back to the list on a phone: to the section you came from.
    if (pathname === home && focusFirstShown(`[${LINK_ID}="${CSS.escape(from)}"]`)) return;
    if (!focusSectionHeading()) document.querySelector<HTMLElement>("[data-frame-heading]")?.focus();
  }, [pathname, home]);
}

/** From `lg`: the sections as a plain list of links, group labels as text. */
function SideMenu({ groups, current, title }: { groups: SettingsGroup[]; current: SettingsItem | null; title: string }) {
  return (
    <nav aria-label={title} className="flex flex-col gap-5 max-lg:hidden lg:sticky lg:top-[calc(var(--header-height)+1.5rem)]">
      {groups.map((group, index) => (
        <div key={group.label ?? index} className="flex flex-col gap-0.5">
          {group.label && <p className="mb-1.5 ml-2.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">{group.label}</p>}
          {group.items.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={current?.href === href ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground transition-colors hover:bg-muted aria-[current=page]:bg-primary/20 aria-[current=page]:font-semibold",
                ring,
              )}
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

/** Below `lg`, on the home URL: the sections to tap into. */
function SectionList({ groups, title }: { groups: SettingsGroup[]; title: string }) {
  return (
    <nav aria-label={title} className="flex flex-col gap-6 lg:hidden">
      {groups.map((group, index) => (
        <div key={group.label ?? index}>
          {group.label && <h2 className="mb-2 px-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">{group.label}</h2>}
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {group.items.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  {...{ [LINK_ID]: href }}
                  className={cn("flex min-h-14 items-center gap-3 px-4 text-base text-card-foreground hover:bg-muted", "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset")}
                >
                  <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{label}</span>
                  <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function SettingsFrame({ title, home, groups, children }: Frame & { groups: SettingsGroup[]; children: ReactNode }) {
  const pathname = usePathname() ?? home;
  const isHome = pathname === home;
  const headingId = useId();
  useFocusOnNavigation(pathname, home);
  return (
    <FrameContext.Provider value={{ title, home }}>
      <main
        aria-labelledby={headingId}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 pb-8 sm:px-6 sm:pt-8 lg:gap-8 lg:px-8 lg:pt-12 lg:pb-16"
      >
        <h1 id={headingId} tabIndex={-1} data-frame-heading className={cn(PAGE_HEADING, !isHome && "max-lg:sr-only")}>
          {title}
        </h1>
        {isHome && <SectionList groups={groups} title={title} />}
        <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-12">
          <SideMenu groups={groups} current={currentItem(groups, home, pathname)} title={title} />
          <div className={cn("max-w-2xl min-w-0", isHome && "max-lg:hidden")}>{children}</div>
        </div>
      </main>
    </FrameContext.Provider>
  );
}

/**
 * One section. Below `lg` it has the page's back link, and its heading is styled
 * as the page heading (the page's own h1 is only for screen readers there, so
 * the outline stays h1, h2, h3); from `lg` it sits under the page's, beside
 * the side menu.
 */
export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  const frame = useContext(FrameContext);
  const id = useId();
  const heading = { tabIndex: -1, [SECTION_HEADING]: "" };
  return (
    <>
      <div className="mb-1 lg:hidden">
        <Link
          href={frame.home}
          className={cn("-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-base text-muted-foreground hover:text-foreground", ring)}
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
          {frame.title}
        </Link>
      </div>
      <section aria-labelledby={id} className="flex flex-col gap-4">
        <h2 id={id} {...heading} className={cn(PAGE_HEADING, "lg:font-sans lg:text-xl lg:font-semibold lg:tracking-normal lg:normal-case")}>
          {title}
        </h2>
        {children}
      </section>
    </>
  );
}
