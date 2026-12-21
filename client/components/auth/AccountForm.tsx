"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "./AuthContext";
import { useAccount } from "./AccountContext";
import { errorMessage, type AccountField } from "./formErrors";
import { AccountFormError } from "./authErrors";
import { FieldError } from "./FieldError";
import { Field } from "./Field";
import { startGitHub, useGitHubOffered } from "./githubSignIn";
import GitHubMark from "@/components/shell/GitHubMark";

export type AccountFormMode = "signin" | "create";

type FormError = { field: AccountField | null; message: string };

/**
 * Email sign-in, or a new account (name, email, password, an optional invite
 * code), through Better Auth (#355). The server checks everything and says what
 * to fix (authErrors.ts maps its codes to our copy), so the form doesn't
 * duplicate its rules. Its reason shows under the field at fault, which
 * takes focus (#298); a reason about no field shows above the buttons.
 * Continue with GitHub (#359), where the server offers it, signs in or creates
 * the account on GitHub and comes back to this page.
 */
type AccountFormProps = {
  mode: AccountFormMode;
  onModeChange: (mode: AccountFormMode) => void;
  /**
   * A verification email is on its way (#379): the account was created, or a
   * sign-in was refused as unverified and asked for a new link. With what was typed, to come back to.
   */
  onLinkSent: (typed: KeptFields) => void;
  /** Forgot password? (#357), with the email typed so far. */
  onForgot: (email: string) => void;
  /** What to start with, and whether the email takes focus (back from Forgot password or Check your email). */
  initial?: KeptFields;
  focusEmail?: boolean;
};

/** What the dialog keeps of the form when it shows something else: everything but the password. */
export type KeptFields = Partial<Record<Exclude<AccountField, "password" | "currentPassword">, string>>;

export default function AccountForm({ mode, onModeChange, onLinkSent, onForgot, initial = {}, focusEmail = false }: AccountFormProps) {
  const { closeLogin } = useAuth();
  const { signIn, signUp } = useAccount();
  const formErrorId = useId();
  const [values, setValues] = useState<Record<AccountField, string>>({ name: "", email: "", currentPassword: "", inviteCode: "", ...initial, password: "" });
  const [error, setError] = useState<FormError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const creating = mode === "create";
  const githubOffered = useGitHubOffered();
  const githubHintId = useId();
  const [openingGitHub, setOpeningGitHub] = useState(false);

  // Stays busy until the browser has left for GitHub.
  const continueWithGitHub = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setOpeningGitHub(true);
    try {
      await startGitHub("signin", `${window.location.pathname}${window.location.search}`);
    } catch {
      setError({ field: null, message: "Could not sign in with GitHub. Try again." });
      setIsSubmitting(false);
      setOpeningGitHub(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    const fields = event.currentTarget.elements;
    setIsSubmitting(true);
    try {
      const { name, email, password, inviteCode } = values;
      if (creating) {
        await signUp(name, email, password, inviteCode);
        onLinkSent({ name, email: email.trim(), inviteCode });
      } else await signIn(email, password);
    } catch (caught) {
      if (caught instanceof AccountFormError && caught.code === "EMAIL_NOT_VERIFIED") return onLinkSent({ email: values.email.trim() });
      const message = errorMessage(caught);
      const field = caught instanceof AccountFormError ? caught.field : null;
      setError({ field, message });
      setIsSubmitting(false);
      if (field) (fields.namedItem(field) as HTMLInputElement | null)?.focus();
    }
  };

  const field = (name: AccountField) => ({
    name,
    value: values[name],
    onChange: (event: { target: { value: string } }) => {
      const value = event.target.value;
      setValues((current) => ({ ...current, [name]: value }));
      if (error?.field === name) setError(null);
    },
    error: error?.field === name ? error.message : null,
    readOnly: isSubmitting,
  });

  // Focus moves to the first field of the other form, not left on the link whose label just changed.
  const switchMode = () => {
    flushSync(() => {
      setError(null);
      onModeChange(creating ? "signin" : "create");
    });
    (form.current?.elements.namedItem(creating ? "email" : "name") as HTMLInputElement | null)?.focus();
  };

  const submitLabel = creating
    ? isSubmitting ? "Creating account…" : "Create account"
    : isSubmitting ? "Signing in…" : "Sign in";

  return (
    <form ref={form} onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
      {creating ? <Field label="Name" autoComplete="name" {...field("name")} /> : null}
      <Field label="Email" type="email" inputMode="email" autoComplete="email" data-autofocus autoFocus={focusEmail} {...field("email")} />
      <Field
        label="Password"
        type="password"
        autoComplete={creating ? "new-password" : "current-password"}
        hint={creating ? "At least 8 characters" : undefined}
        {...field("password")}
      />
      {creating ? null : (
        <div className="-mt-2 flex justify-end">
          <Button type="button" variant="link" size="sm" className="px-1" onClick={() => onForgot(values.email)} disabled={isSubmitting}>
            Forgot password?
          </Button>
        </div>
      )}
      {creating ? (
        <Field label="Invite code" autoComplete="off" spellCheck={false} hint="Optional. From your league's admin." {...field("inviteCode")} />
      ) : null}
      <FieldError id={formErrorId} message={error && !error.field ? error.message : null} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
        <Button type="button" variant="ghost" onClick={closeLogin} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" aria-disabled={isSubmitting || undefined}>
          {submitLabel}
        </Button>
      </div>
      {githubOffered ? (
        <div className="space-y-2">
          <p className="flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
            or
          </p>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => void continueWithGitHub()}
            aria-disabled={isSubmitting || undefined}
            aria-describedby={creating ? githubHintId : undefined}
          >
            <GitHubMark />
            {openingGitHub ? "Opening GitHub…" : "Continue with GitHub"}
          </Button>
          {creating ? (
            <p id={githubHintId} className="text-sm text-muted-foreground">
              With GitHub, enter your invite code after signing in.
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="flex flex-wrap items-center justify-center gap-x-1 border-t border-border pt-3 text-sm text-muted-foreground">
        {creating ? "Have an account?" : "No account yet?"}
        <Button type="button" variant="link" size="sm" className="px-1" onClick={switchMode} disabled={isSubmitting}>
          {creating ? "Sign in" : "Create account"}
        </Button>
      </p>
    </form>
  );
}
