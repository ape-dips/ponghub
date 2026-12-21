"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldError } from "@/components/auth/FieldError";
import { errorMessage } from "@/components/auth/formErrors";

/**
 * Deleting something for good on a settings page (#325, #326): what goes, a
 * field to type `name` into (or, with `password`, the account's password, #433),
 * and the button, `aria-disabled` (pointing at the field's label) until it's
 * filled in. Pressing it early moves focus to the field; a refusal from the
 * server shows under the field.
 */
export function DeleteForm({
  title,
  name,
  busyLabel,
  password = false,
  onDelete,
  children,
}: {
  title: string;
  name: string;
  busyLabel: string;
  /** Confirm with the password instead of typing the name. */
  password?: boolean;
  /** Deletes; throws an Error with the reason to show. Stays busy on success, since the page moves on. */
  onDelete: (typed: string) => Promise<void>;
  children: ReactNode;
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const ready = password ? typed.length > 0 : typed.trim() === name;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) {
      input.current?.focus();
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await onDelete(password ? typed : typed.trim());
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
      input.current?.focus();
    }
  };

  return (
    <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-3 rounded-xl border border-destructive/60 p-4">
      <h3 className="text-base font-semibold text-destructive">{title}</h3>
      <p className="max-w-prose text-sm">{children}</p>
      <div className="flex max-w-md flex-col gap-1.5">
        <label htmlFor={`${id}-confirm`} id={`${id}-label`} className="text-sm font-medium">
          {password ? (
            "Password"
          ) : (
            <>
              Type <span className="font-stats">{name}</span> to confirm
            </>
          )}
        </label>
        <Input
          ref={input}
          id={`${id}-confirm`}
          value={typed}
          type={password ? "password" : "text"}
          autoComplete={password ? "current-password" : "off"}
          spellCheck={false}
          onChange={(event) => {
            setTyped(event.target.value);
            setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="lg:h-10 lg:text-sm"
        />
        <FieldError id={`${id}-error`} message={error} />
      </div>
      <div>
        <Button
          type="submit"
          variant="destructive"
          aria-disabled={!ready || undefined}
          aria-describedby={ready ? undefined : `${id}-label`}
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50 max-sm:w-full"
        >
          {busy ? busyLabel : title}
        </Button>
      </div>
    </form>
  );
}
