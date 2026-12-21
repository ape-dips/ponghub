import Link from "next/link";
import { ScrollText, ShieldCheck } from "lucide-react";
import ThemePicker from "./ThemePicker";
import GitHubMark from "./GitHubMark";

/** The public repository: the rules and code anyone can check. */
export const SOURCE_URL = "https://github.com/ape-dips/ponghub";

const ICON_LINK =
  "flex size-9 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Small icons after the page: What's New, Privacy, the theme and the code on GitHub. Out of
 * the way on purpose; the nav is for the pages people use every day.
 * Centred, so they sit under the content whether a page is wide or narrow.
 */
export default function SiteFooter() {
  return (
    <footer className="mx-auto mt-auto flex w-full max-w-6xl justify-center gap-2 px-4 py-3">
      <Link href="/whats-new" aria-label="What's New" title="What's New" className={ICON_LINK}>
        <ScrollText className="size-4" aria-hidden="true" />
      </Link>
      <Link href="/privacy" aria-label="Privacy" title="Privacy" className={ICON_LINK}>
        <ShieldCheck className="size-4" aria-hidden="true" />
      </Link>
      <ThemePicker className={ICON_LINK} />
      <a href={SOURCE_URL} aria-label="PongHub on GitHub" title="PongHub on GitHub" className={ICON_LINK}>
        <GitHubMark />
      </a>
    </footer>
  );
}
