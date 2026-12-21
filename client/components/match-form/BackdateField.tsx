"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** "Backdate this match?": a date and time for a match played earlier. */
export default function BackdateField({ onChange }: { onChange: (playedAt: string | null) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  // Now, as a datetime-local value. Lazy, so it is computed once and not during every render.
  const [initial] = useState(() =>
    new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16),
  );

  return (
    <div data-name="backdate-section">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-9"
        aria-expanded={isOpen}
        aria-controls="backdate-panel"
      >
        Backdate this match?
        <ChevronDown className={cn("size-4 transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
      </button>
      {isOpen && (
        <label id="backdate-panel" className="mt-1 flex flex-col gap-1.5">
          <span className="text-sm text-muted-foreground">Match date and time</span>
          <input
            type="datetime-local"
            className="h-12 rounded-lg border border-input bg-card px-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring lg:h-10 lg:text-sm"
            defaultValue={initial}
            onChange={(event) => onChange(event.target.value ? new Date(event.target.value).toISOString() : null)}
          />
          <span className="text-xs text-muted-foreground">Leave blank to use today&apos;s date.</span>
        </label>
      )}
    </div>
  );
}
