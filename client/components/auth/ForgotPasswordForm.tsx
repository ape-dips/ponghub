"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { requestPasswordReset } from "./accountApi";
import { AccountFormError } from "./authErrors";
import { errorMessage } from "./formErrors";
import { Field } from "./Field";
import { FieldError } from "./FieldError";

/** What the dialog and the reset page say about asking for a link. */
export const RESET_HINT = "We email you a link to choose a new password.";

/**
 * What the dialog and the page say once the link is asked for. Better Auth
 * answers the same whether the email has an account or not, so this does too.
 */
export function ResetLinkSent({ email }: { email: string }) {
  return (
    <>
      If <span className="font-medium break-words text-foreground">{email}</span> has a PongHub account, a link to choose a new
      password is on its way. It works for 1 hour.
    </>
  );
}

/** Next to ResetLinkSent: what to do when nothing arrives. Back returns to the form with the email. */
export const NO_EMAIL = "No email? Check the address and your spam folder, or go back and send a new link.";

type Props = {
  initialEmail?: string;
  /** Focus the email field on mount: the dialog switched to this form from Sign in. */
  autoFocus?: boolean;
  /** The link was asked for, to this address. */
  onSent: (email: string) => void;
  /** The dialog's way back to Sign in, with the email typed so far. None on the page. */
  onBack?: (email: string) => void;
};

/**
 * Forgot password (#357): an email, and Better Auth sends a link to choose a
 * new password (accountApi.ts). In the sign-in dialog and on /reset-password,
 * where an expired link asks for a new one. Errors show under the field like
 * the account form's (#298).
 */
export default function ForgotPasswordForm({ initialEmail = "", autoFocus = false, onSent, onBack }: Props) {
  const formErrorId = useId();
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState<AccountFormError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    const field = event.currentTarget.elements.namedItem("email") as HTMLInputElement | null;
    setIsSubmitting(true);
    try {
      await requestPasswordReset(email);
      onSent(email.trim());
    } catch (caught) {
      const reason = caught instanceof AccountFormError ? caught : new AccountFormError(errorMessage(caught), null);
      setError(reason);
      setIsSubmitting(false);
      if (reason.field) field?.focus();
    }
  };

  const fieldError = error?.field ? error.message : null;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <Field
        label="Email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoFocus={autoFocus}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          if (error?.field) setError(null);
        }}
        error={fieldError}
        readOnly={isSubmitting}
      />
      <FieldError id={formErrorId} message={error && !error.field ? error.message : null} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
        {onBack ? (
          <Button type="button" variant="ghost" onClick={() => onBack(email)} disabled={isSubmitting}>
            Back
          </Button>
        ) : null}
        <Button type="submit" aria-disabled={isSubmitting || undefined}>
          {isSubmitting ? "Sending…" : "Send link"}
        </Button>
      </div>
    </form>
  );
}
