"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "./AuthContext";
import { errorMessage } from "./formErrors";
import { FieldError } from "./FieldError";

export const ACCESS_CODE_HINT = "Ask the maintainer for the shared code to record and edit matches.";

/**
 * The shared-code form: the only sign-in that unlocks writes until accounts can (#263).
 * `stacked` (the accounts dialog) puts the buttons full width on phones, like the
 * account form next to it; without it the form is exactly the toggle-off dialog's.
 *
 * Keyboard (#298): nothing that can hold focus is disabled while it submits, so
 * focus stays put; a wrong code shows under the field, announced, with focus in it.
 */
export function AccessCodeForm({ stacked = false }: { stacked?: boolean }) {
  const { closeLogin, login } = useAuth();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await login(code);
    } catch (caught) {
      setError(errorMessage(caught));
      setIsSubmitting(false);
      field.current?.focus();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-4">
      <div className="flex flex-col gap-2">
        <label htmlFor={id} className="text-sm font-medium text-muted-foreground">
          Access code
        </label>
        <input
          ref={field}
          id={id}
          type="password"
          autoComplete="current-password"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setError(null);
          }}
          className="h-11 rounded-lg border border-border bg-transparent px-4 text-base text-foreground shadow-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring aria-invalid:border-destructive"
          placeholder="********"
          readOnly={isSubmitting}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          data-autofocus
        />
        <FieldError id={`${id}-error`} message={error} />
      </div>
      <div className={stacked ? "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end" : "flex items-center justify-end gap-3"}>
        <Button type="button" variant="ghost" onClick={closeLogin} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" aria-disabled={isSubmitting || undefined}>
          {isSubmitting ? "Signing in…" : "Sign in"}
        </Button>
      </div>
    </form>
  );
}
