"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useAccount } from "./AccountContext";
import { resetPassword } from "./accountApi";
import { AccountFormError } from "./authErrors";
import { errorMessage } from "./formErrors";
import { Field } from "./Field";
import { FieldError } from "./FieldError";
import ForgotPasswordForm, { RESET_HINT, ResetLinkSent } from "./ForgotPasswordForm";

type Step =
  | { kind: "choose" }
  | { kind: "ask"; expired: boolean }
  | { kind: "sent"; email: string }
  | { kind: "changed" };

/** Focuses a message that replaced the form that had focus, so it isn't left on <body>. */
const focusOnMount = (el: HTMLElement | null) => el?.focus();

/**
 * The reset page's content (#357): a new password for the link's token, or
 * (no token, or a used or expired link) a form to ask for a link. The new
 * password ends every session the user had, this browser's too, so the page
 * then offers Sign in, and goes to the Leaderboard once they're signed in.
 */
export default function ResetPasswordPanel({ token, expired }: { token: string | null; expired: boolean }) {
  const router = useRouter();
  const { user, refresh, openAccountSignIn } = useAccount();
  const [step, setStep] = useState<Step>(token ? { kind: "choose" } : { kind: "ask", expired });

  const changed = step.kind === "changed";
  useEffect(() => {
    if (changed && user) router.replace("/");
  }, [changed, user, router]);

  if (step.kind === "choose" && token) {
    return (
      <NewPasswordForm
        token={token}
        onDone={async (result) => {
          if (result === "expired") return setStep({ kind: "ask", expired: true });
          // The session ended on the server: the header shows Sign in again.
          await refresh();
          setStep({ kind: "changed" });
        }}
      />
    );
  }

  if (step.kind === "changed") {
    return (
      <div className="flex flex-col gap-5">
        <p id="password-changed" className="text-muted-foreground">
          Password changed. You are signed out on every device.
        </p>
        <div>
          <Button type="button" onClick={openAccountSignIn} autoFocus aria-describedby="password-changed">
            Sign in
          </Button>
        </div>
      </div>
    );
  }

  if (step.kind === "sent") {
    return (
      <section aria-labelledby="reset-sent" className="flex flex-col gap-2">
        <h2 id="reset-sent" tabIndex={-1} ref={focusOnMount} className="text-lg font-semibold outline-none">
          Check your email
        </h2>
        <p className="text-muted-foreground">
          <ResetLinkSent email={step.email} />
        </p>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-muted-foreground">
        {step.kind === "ask" && step.expired ? "This link has expired or was already used. Send yourself a new one." : RESET_HINT}
      </p>
      <ForgotPasswordForm onSent={(email) => setStep({ kind: "sent", email })} />
    </div>
  );
}

/** The new password, saved with the link's token. Better Auth's reasons show under the field (#298). */
function NewPasswordForm({ token, onDone }: { token: string; onDone: (result: "changed" | "expired") => Promise<void> }) {
  const formErrorId = useId();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<AccountFormError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    const field = event.currentTarget.elements.namedItem("password") as HTMLInputElement | null;
    setIsSubmitting(true);
    try {
      await onDone(await resetPassword(token, password));
    } catch (caught) {
      const reason = caught instanceof AccountFormError ? caught : new AccountFormError(errorMessage(caught), null);
      setError(reason);
      setIsSubmitting(false);
      if (reason.field) field?.focus();
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <Field
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters"
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
          if (error?.field) setError(null);
        }}
        error={error?.field ? error.message : null}
        readOnly={isSubmitting}
      />
      <FieldError id={formErrorId} message={error && !error.field ? error.message : null} />
      <div className="flex flex-col sm:flex-row sm:justify-end">
        <Button type="submit" aria-disabled={isSubmitting || undefined}>
          {isSubmitting ? "Saving…" : "Save password"}
        </Button>
      </div>
    </form>
  );
}
