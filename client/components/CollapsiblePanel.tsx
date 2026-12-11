"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

type CollapsiblePanelProps = {
  title: string;
  children: ReactNode;
  /** Start open. Closed by default. */
  defaultOpen?: boolean;
};

/** A panel with a full-width, 44px toggle. */
export default function CollapsiblePanel({ title, children, defaultOpen = false }: CollapsiblePanelProps) {
  return (
    <Collapsible defaultOpen={defaultOpen} className="group rounded-2xl border border-border bg-card">
      <CollapsibleTrigger
        className="flex min-h-12 w-full items-center justify-between gap-2 rounded-2xl px-4 text-left text-base font-semibold text-foreground hover:text-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {title}
        <ChevronDown
          className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180"
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="px-4 pb-4">{children}</CollapsibleContent>
    </Collapsible>
  );
}
