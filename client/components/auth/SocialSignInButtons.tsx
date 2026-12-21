"use client";

import type { ComponentType } from "react";
import { FaGoogle, FaMicrosoft } from "react-icons/fa6";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import GitHubMark from "@/components/shell/GitHubMark";
import { PROVIDER_NAMES, type SocialProvider } from "./socialSignIn";

const MARKS: Record<SocialProvider, ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  google: FaGoogle,
  microsoft: FaMicrosoft,
  github: GitHubMark,
};

type Props = {
  /** The providers the server offers, in the dialog's order (useOfferedProviders). */
  providers: SocialProvider[];
  /** The one the browser is leaving for, whose button says so. */
  opening: SocialProvider | null;
  busy: boolean;
  onPick: (provider: SocialProvider) => void;
};

/**
 * Continue with Google, Microsoft or GitHub (#359, #360) under the sign-in
 * form: one button per provider set up here, in that order, named after it.
 * The marks are one colour, like the rest of the dialog. Phones stack them full
 * width; from `sm` they share one row and show only the name (the button's label
 * keeps "Continue with" for screen readers), so three of them don't outweigh the form's own
 * button or push Create account past the bottom of the dialog.
 */
export default function SocialSignInButtons({ providers, opening, busy, onPick }: Props) {
  if (providers.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
        or
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        {providers.map((provider) => {
          const name = PROVIDER_NAMES[provider];
          const isOpening = opening === provider;
          const Mark = isOpening ? LoaderCircle : MARKS[provider];
          const verb = isOpening ? "Opening" : "Continue with";
          return (
            <Button
              key={provider}
              type="button"
              variant="outline"
              className="w-full sm:w-auto sm:min-w-0 sm:flex-1 sm:shrink sm:basis-0 sm:px-2"
              onClick={() => onPick(provider)}
              aria-disabled={busy || undefined}
              aria-label={isOpening ? `${verb} ${name}…` : `${verb} ${name}`}
            >
              <Mark className={isOpening ? "size-4 motion-safe:animate-spin" : "size-4"} aria-hidden />
              <span>
                <span className="sm:hidden">{verb} </span>
                {name}
                {isOpening ? <span className="sm:hidden">…</span> : null}
              </span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
