import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type PageWrapperProps = {
  /** Page title - will be rendered as h1 */
  title: string;
  /**
   * A short line of facts under the title, such as a tournament's player count
   * and date. Not a page description: pages have none (design rubric §1.2).
   */
  description?: string;
  /**
   * The league the page shows, on a league's own pages (`/league/<id>/...`, #425):
   * a line under the title, so a shared link says whose page it is. Not set at the
   * old URLs, which look as they always did.
   */
  leagueName?: string;
  /** Main content */
  children: ReactNode;
  /** Optional className for main wrapper (e.g. a narrower `max-w-*`) */
  className?: string;
  /** Optional className for the header section */
  headerClassName?: string;
};

/**
 * The page: a <main> with the h1 and the content below it, mobile first
 * (docs/design-principles.md, "Mobile first", point 2).
 * - Gutters 16px, 24px from `sm`, 32px from `lg`, the same as SiteHeader.
 * - Content capped at `max-w-6xl` and centred; pass a narrower cap in className.
 * - The heading is the page name in the display face, `text-4xl` up to `lg:text-6xl`,
 *   at `leading-[1.1]`: the display glyphs hang below a tighter line box into the line under it.
 * No card around the page: content sits on the page background.
 */
export default function PageWrapper({
  title,
  description,
  leagueName,
  children,
  className = "",
  headerClassName = "",
}: PageWrapperProps) {
  const titleId = `page-title-${title.toLowerCase().replace(/\s+/g, "-")}`;

  return (
    <main
      aria-labelledby={titleId}
      className={cn(
        "mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-6 pb-8 sm:px-6 sm:pt-8 lg:gap-8 lg:px-8 lg:pt-12 lg:pb-16",
        className,
      )}
    >
      <header className={cn("flex flex-col gap-2", headerClassName)}>
        <h1
          id={titleId}
          className="font-display text-4xl leading-[1.1] tracking-wide break-words text-foreground uppercase sm:text-5xl lg:text-6xl"
        >
          {title}
        </h1>
        {leagueName && (
          <p data-testid="league-name" className="text-lg leading-snug break-words text-foreground">
            {leagueName}
          </p>
        )}
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </header>

      {children}
    </main>
  );
}
