"use client";

import type { ComponentType } from "react";
import { FaGoogle, FaMicrosoft } from "react-icons/fa6";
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
 * The marks are one colour, like the rest of the dialog.
 */
export default function SocialSignInButtons({ providers, opening, busy, onPick }: Props) {
  if (providers.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
        or
      </p>
      {providers.map((provider) => {
        const Mark = MARKS[provider];
        const name = PROVIDER_NAMES[provider];
        return (
          <Button key={provider} type="button" variant="outline" className="w-full" onClick={() => onPick(provider)} aria-disabled={busy || undefined}>
            <Mark className="size-4" aria-hidden />
            {opening === provider ? `Opening ${name}…` : `Continue with ${name}`}
          </Button>
        );
      })}
    </div>
  );
}
