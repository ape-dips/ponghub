"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/**
 * A page that threw while loading, say Redis being down (#310): the shell stays,
 * with a plain message and a way to try again (design rubric §6).
 */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-start gap-4 px-4 pt-6 pb-8 sm:px-6 sm:pt-8 lg:px-8 lg:pt-12 lg:pb-16">
      <h1 className="font-display text-4xl leading-[1.1] tracking-wide break-words text-foreground uppercase sm:text-5xl lg:text-6xl">
        Could not load this page
      </h1>
      <Button onClick={() => retry()}>
        Try again
      </Button>
    </main>
  );
}
