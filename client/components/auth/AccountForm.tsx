"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAuth } from "./AuthContext";
import { useAccount } from "./AccountContext";
import { errorMessage, type AccountField } from "./formErrors";
import { AccountFormError } from "./authErrors";
import { FieldError } from "./FieldError";
import { Field } from "./Field";
import { PROVIDER_NAMES, startSocial, useOfferedProviders, type SocialProvider } from "./socialSignIn";
import SocialSignInButtons from "./SocialSignInButtons";

export type AccountFormMode = "signin" | "create";

type FormError = { field: AccountField | null; message: string };

/**
 * Email sign-in, or a new account (name, email, password, an optional invite
 * code), through Better Auth (#355). The server checks everything and says what
 * to fix (authErrors.ts maps its codes to our copy), so the form doesn't
 * duplicate its rules. Its reason shows under the field at fault, which
 * takes focus (#298); a reason about no field shows above the buttons.
 * Continue with Google, Microsoft (#360) or GitHub (#359), where the server
 * offers them, signs in or creates the account there and comes back to this
 * page. On Create account it takes the invite code along (#393): a new account
 * joins that league.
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
  const providers = useOfferedProviders();
  const [opening, setOpening] = useState<SocialProvider | null>(null);

  // A browser that keeps the page (Safari's back-forward cache) brings it back
  // still "Opening Google…" when the visitor comes Back from the provider.
  useEffect(() => {
    const wake = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setIsSubmitting(false);
      setOpening(null);
    };
    window.addEventListener("pageshow", wake);
    return () => window.removeEventListener("pageshow", wake);
  }, []);

  // Stays busy until the browser has left for the provider.
  const continueWith = async (provider: SocialProvider) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setOpening(provider);
    try {
      await startSocial(provider, "signin", `${window.location.pathname}${window.location.search}`, { inviteCode: creating ? values.inviteCode : "" });
    } catch {
      setError({ field: null, message: `Could not sign in with ${PROVIDER_NAMES[provider]}. Try again.` });
      setIsSubmitting(false);
      setOpening(null);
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

  // Signing in again (#438) opens with the email filled in: the password is what's left to type.
  const startOnPassword = !creating && !focusEmail && Boolean(initial.email);

  return (
    <form ref={form} onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
      {creating ? <Field label="Name" autoComplete="name" {...field("name")} /> : null}
      <Field
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="email"
        data-autofocus={!startOnPassword || undefined}
        autoFocus={focusEmail}
        {...field("email")}
      />
      <Field
        label="Password"
        data-autofocus={startOnPassword || undefined}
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
      <SocialSignInButtons providers={providers} opening={opening} busy={isSubmitting} onPick={(provider) => void continueWith(provider)} />
      {providers.length > 0 ? (
        <p className="text-center text-sm">
          <Link
            href="/privacy"
            onClick={closeLogin}
            className="inline-flex min-h-6 items-center text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            What PongHub stores about you
          </Link>
        </p>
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
