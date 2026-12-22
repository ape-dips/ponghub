"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// The building blocks of the settings sections (#325, #326): lists of rows,
// badges, status lines, and the inline confirm with its focus rules (focus to
// Cancel when it opens, back to what opened it when it closes).

/** A list of rows in one bordered box. On phones too: each row is a discrete thing. */
export function RowList({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cn("divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-card-foreground", className)}>{children}</ul>;
}

/** One row: what it is on the left, its actions on the right, anything below (a reason, a confirm) on its own line. */
export function Row({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <li className={cn("flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3", className)}>
      {children}
    </li>
  );
}

/** A row's text: the name, and a muted line under it. */
export function RowText({ title, detail, badge }: { title: ReactNode; detail?: ReactNode; badge?: ReactNode }) {
  return (
    <div className="min-w-40 flex-1">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
        <span className="min-w-0 break-words">{title}</span>
        {badge}
      </p>
      {detail && <p className="text-sm break-words text-muted-foreground">{detail}</p>}
    </div>
  );
}

export function RowActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

/** Why a control can't be used, on its own line in the row. The control points at it with aria-describedby. */
export function Reason({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="w-full text-pretty text-sm text-muted-foreground">
      {children}
    </p>
  );
}

export function Badge({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "primary" }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap",
        tone === "primary" ? "bg-primary/25 text-foreground" : "bg-muted text-foreground",
      )}
    >
      {children}
    </span>
  );
}

/**
 * What just happened, read out by screen readers. The live region stays
 * mounted (out of the layout while empty) and only its text changes: many
 * screen readers skip a region that arrives with its text already in it.
 */
export function Status({ message, error = false, className }: { message: string | null; error?: boolean; className?: string }) {
  return (
    <p role="status" className={cn("text-sm empty:sr-only", error ? "text-destructive" : "text-win", className)}>
      {message ?? ""}
    </p>
  );
}

/** A sub-heading inside a section. */
export function SubHeading({ children }: { children: ReactNode }) {
  return <h3 className="mt-4 text-base font-semibold text-foreground">{children}</h3>;
}

export const HELP = "text-sm text-muted-foreground";

/**
 * Which inline confirm is open, and focus around it: Cancel takes focus when it
 * opens (ConfirmRow), and closing it returns focus to what opened it, or to
 * `fallback` when that is gone.
 */
export function useConfirm<T extends string>() {
  const [open, setOpen] = useState<T | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const ask = useCallback((id: T, from?: HTMLElement | null) => {
    opener.current = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setOpen(id);
  }, []);
  const cancel = useCallback(() => {
    setOpen(null);
    const target = opener.current;
    setTimeout(() => {
      if (target?.isConnected) target.focus();
    });
  }, []);
  const done = useCallback(() => setOpen(null), []);
  return { open, ask, cancel, done };
}

/** The inline confirm under a row or a form: the question, the action and Cancel. Escape cancels. */
export function ConfirmRow({
  children,
  action,
  onConfirm,
  onCancel,
  busy = false,
  busyAction,
  danger = true,
}: {
  children: ReactNode;
  action: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  /** The action button's label while it runs, e.g. "Removing…". */
  busyAction?: string;
  danger?: boolean;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelRef.current?.focus(), []);
  return (
    <div
      role="group"
      aria-label={action}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onCancel();
        }
      }}
      className={cn("flex w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3 py-2.5 text-sm", danger ? "bg-destructive/10" : "bg-muted")}
    >
      <p className="min-w-0 flex-1 basis-56 text-pretty">{children}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={danger ? "destructive" : "default"} onClick={busy ? undefined : onConfirm} aria-disabled={busy || undefined}>
          {busy && busyAction ? busyAction : action}
        </Button>
        <Button ref={cancelRef} size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** Copies `text` to the clipboard; the button says Copied once it has. */
export function CopyButton({
  text,
  label,
  id,
  variant = "ghost",
  size = "sm",
}: {
  text: string;
  label: string;
  id?: string;
  variant?: "ghost" | "outline";
  size?: "sm" | "default";
}) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  return (
    <Button id={id} size={size} variant={variant} onClick={copy} aria-label={copied ? `${label}: copied` : label}>
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}
