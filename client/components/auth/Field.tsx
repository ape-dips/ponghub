"use client";

import { useId, type InputHTMLAttributes } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { FieldError } from "./FieldError";

type FieldProps = {
  label: string;
  hint?: string;
  error?: string | null;
  /** `settings`: the look of the settings pages' fields (#358), a smaller input from lg and a foreground label. */
  look?: "dialog" | "settings";
} & InputHTMLAttributes<HTMLInputElement>;

/**
 * A labelled input of the account forms, with an optional hint and its error
 * under it (#298): the input points at both with aria-describedby.
 */
export function Field({ label, hint, error, look = "dialog", ...input }: FieldProps) {
  const settings = look === "settings";
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ");
  return (
    <div className={cn("flex flex-col", settings ? "gap-1.5" : "gap-2")}>
      <label htmlFor={id} className={cn("text-sm font-medium", !settings && "text-muted-foreground")}>
        {label}
      </label>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={cn("aria-invalid:border-destructive", settings && "lg:h-10 lg:text-sm")}
        {...input}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-pretty text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`} message={error ?? null} />
    </div>
  );
}
