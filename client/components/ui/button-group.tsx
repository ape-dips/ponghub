import * as React from "react";
import { cn } from "@/lib/utils";

function ButtonGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      role="group"
      className={cn(
        "inline-flex flex-wrap items-center overflow-hidden rounded-xl border border-zinc-200 bg-white",
        className,
      )}
      {...props}
    />
  );
}

function ButtonGroupSeparator({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      aria-hidden="true"
      className={cn("mx-1 h-4 w-px bg-zinc-200", className)}
      {...props}
    />
  );
}

function ButtonGroupText({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn("px-2 text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500", className)}
      {...props}
    />
  );
}

export { ButtonGroup, ButtonGroupSeparator, ButtonGroupText };