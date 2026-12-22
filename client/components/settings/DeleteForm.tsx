"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldError } from "@/components/auth/FieldError";
import { errorMessage } from "@/components/auth/formErrors";
import { SIGNED_IN_TOO_LONG_AGO, SessionNotFreshError } from "./settingsApi";

/**
 * Deleting needs a session signed in within the last day (#455): `needed` when
 * the page already knows it's older, `reason` ends the sentence after "You signed
 * in more than a day ago.", and `onSignIn` signs out and opens the sign-in dialog.
 */
export type SignInFirst = { needed: boolean; reason: string; onSignIn: () => Promise<void> };

/**
 * Deleting something for good on a settings page (#325, #326): what goes, a
 * field to type `name` into (or, with `password`, the account's password, #433),
 * and the button, `aria-disabled` (pointing at the field's label) until it's
 * filled in. Pressing it early moves focus to the field; a refusal from the
 * server shows under the field. With `signInFirst`, a session that's too old
 * gets Sign in again instead of the field and the button: known up front, or
 * once the server says so (SessionNotFreshError).
 */
export function DeleteForm({
  title,
  name,
  busyLabel,
  password = false,
  signInFirst,
  onDelete,
  children,
}: {
  title: string;
  name: string;
  busyLabel: string;
  /** Confirm with the password instead of typing the name. */
  password?: boolean;
  signInFirst?: SignInFirst;
  /** Deletes; throws an Error with the reason to show. Stays busy on success, since the page moves on. */
  onDelete: (typed: string) => Promise<void>;
  children: ReactNode;
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // The server found the session too old after all (a clock that's off).
  const [expired, setExpired] = useState(false);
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
      setBusy(false);
      if (signInFirst && failure instanceof SessionNotFreshError) {
        setExpired(true);
        return;
      }
      setError(errorMessage(failure));
      input.current?.focus();
    }
  };

  if (signInFirst && (signInFirst.needed || expired)) {
    return (
      // Once the field is gone, focus moves to Sign in again, which reads out why.
      <SignInAgainForm title={title} signInFirst={signInFirst} focus={expired}>
        {children}
      </SignInAgainForm>
    );
  }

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

/** The Delete form's place, from a session too old to delete from (#455): why, and Sign in again. */
function SignInAgainForm({
  title,
  signInFirst,
  focus,
  children,
}: {
  title: string;
  signInFirst: SignInFirst;
  /** Focus Sign in again when it appears: it took the place of the field that had focus. */
  focus: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focus) button.current?.focus();
  }, [focus]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await signInFirst.onSignIn();
    } catch (failure) {
      setBusy(false);
      setError(`Could not sign out. ${errorMessage(failure)}`);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-3 rounded-xl border border-destructive/60 p-4">
      <h3 className="text-base font-semibold text-destructive">{title}</h3>
      <p className="max-w-prose text-sm">{children}</p>
      <p id={`${id}-why`} className="max-w-prose text-sm font-medium">
        {SIGNED_IN_TOO_LONG_AGO} {signInFirst.reason}
      </p>
      <div className="flex flex-col gap-1.5">
        <div>
          <Button ref={button} type="submit" variant="outline" aria-describedby={`${id}-why`} className="max-sm:w-full">
            {busy ? "Signing out…" : "Sign in again"}
          </Button>
        </div>
        <FieldError id={`${id}-error`} message={error} />
      </div>
    </form>
  );
}
