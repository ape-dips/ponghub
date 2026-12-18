"use client";

import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useAccount } from "./AccountContext";
import { resetPassword } from "./accountApi";
import { AccountFormError } from "./authErrors";
import { errorMessage } from "./formErrors";
import { Field } from "./Field";
import { FieldError } from "./FieldError";
import ForgotPasswordForm, { NO_EMAIL, ResetLinkSent } from "./ForgotPasswordForm";

type Step =
  | { kind: "choose" }
  /** Ask for a link. `focus`: the step replaced what had focus (a refused link, Back). */
  | { kind: "ask"; expired: boolean; email: string; focus: boolean }
  | { kind: "sent"; email: string }
  | { kind: "changed" };

/** Focuses a heading that replaced the form that had focus, so it isn't left on <body>. */
const focusOnMount = (el: HTMLElement | null) => el?.focus();

function StepHeading({ id, focus, children }: { id: string; focus: boolean; children: ReactNode }) {
  return (
    <h2 id={id} tabIndex={-1} ref={focus ? focusOnMount : undefined} className="text-lg font-semibold outline-none">
      {children}
    </h2>
  );
}

/**
 * The reset page's content (#357): a new password for the link's token, or
 * (no token, or a used or expired link) a form to ask for a link. The new
 * password ends every session the user had, this browser's too, so the page
 * then offers Sign in, and goes to the Leaderboard once they're signed in.
 */
export default function ResetPasswordPanel({ token, expired }: { token: string | null; expired: boolean }) {
  const router = useRouter();
  const { user, refresh, openAccountSignIn } = useAccount();
  const [step, setStep] = useState<Step>(token ? { kind: "choose" } : { kind: "ask", expired, email: "", focus: false });

  const changed = step.kind === "changed";
  useEffect(() => {
    if (changed && user) router.replace("/");
  }, [changed, user, router]);

  if (step.kind === "choose" && token) {
    return (
      <NewPasswordForm
        token={token}
        onDone={async (result) => {
          if (result === "expired") return setStep({ kind: "ask", expired: true, email: "", focus: true });
          // The session ended on the server: the header shows Sign in again.
          await refresh();
          setStep({ kind: "changed" });
        }}
      />
    );
  }

  if (step.kind === "changed") {
    return (
      <section aria-labelledby="password-changed" className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <StepHeading id="password-changed" focus={false}>
            Password changed
          </StepHeading>
          <p id="password-changed-note" className="text-muted-foreground">
            You are signed out on every device.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row">
          <Button type="button" onClick={openAccountSignIn} autoFocus aria-describedby="password-changed password-changed-note">
            Sign in
          </Button>
        </div>
      </section>
    );
  }

  if (step.kind === "sent") {
    const back = () => setStep({ kind: "ask", expired: false, email: step.email, focus: true });
    return (
      <section aria-labelledby="reset-sent" className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <StepHeading id="reset-sent" focus>
            Check your email
          </StepHeading>
          <p className="text-muted-foreground">
            <ResetLinkSent email={step.email} />
          </p>
          <p className="text-muted-foreground">{NO_EMAIL}</p>
        </div>
        <div className="flex flex-col sm:flex-row">
          <Button type="button" variant="outline" onClick={back}>
            Back
          </Button>
        </div>
      </section>
    );
  }

  const ask = step.kind === "ask" ? step : null;
  const onSent = (email: string) => setStep({ kind: "sent", email });
  if (ask?.expired) {
    return (
      <section aria-labelledby="link-expired" className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <StepHeading id="link-expired" focus={ask.focus}>
            This link no longer works
          </StepHeading>
          <p className="text-muted-foreground">It has expired or was already used. Send yourself a new one.</p>
        </div>
        <ForgotPasswordForm initialEmail={ask.email} onSent={onSent} />
      </section>
    );
  }
  // The page heading says what this is: no description above the form (design rubric §1.2).
  return <ForgotPasswordForm initialEmail={ask?.email ?? ""} autoFocus={ask?.focus ?? false} onSent={onSent} />;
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
        hint="At least 8 characters. Saving signs you out on every device."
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
