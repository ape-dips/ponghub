"use client";

import { useId, type InputHTMLAttributes } from "react";
import { Input } from "@/components/ui/input";
import { FieldError } from "./FieldError";

type FieldProps = { label: string; hint?: string; error?: string | null } & InputHTMLAttributes<HTMLInputElement>;

/**
 * A labelled input of the account forms, with an optional hint and its error
 * under it (#298): the input points at both with aria-describedby.
 */
export function Field({ label, hint, error, ...input }: FieldProps) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-muted-foreground">
        {label}
      </label>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className="aria-invalid:border-destructive"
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
