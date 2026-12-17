"use client";

import { useId, useRef, useState, type FormEvent, type InputHTMLAttributes } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "./AuthContext";
import { useAccount } from "./AccountContext";
import { errorMessage, type AccountField } from "./formErrors";
import { AccountFormError } from "./authErrors";
import { FieldError } from "./FieldError";

export type AccountFormMode = "signin" | "create";

type FieldProps = { label: string; hint?: string; error?: string | null } & InputHTMLAttributes<HTMLInputElement>;

function Field({ label, hint, error, ...input }: FieldProps) {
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
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`} message={error ?? null} />
    </div>
  );
}

type FormError = { field: AccountField | null; message: string };

/**
 * Email sign-in, or a new account (name, email, password, an optional invite
 * code), through Better Auth (#355). The server checks everything and says what
 * to fix (authErrors.ts maps its codes to our copy), so the form doesn't
 * duplicate its rules. Its reason shows under the field at fault, which
 * takes focus (#298); a reason about no field shows above the buttons.
 */
type AccountFormProps = {
  mode: AccountFormMode;
  onModeChange: (mode: AccountFormMode) => void;
  /** The account was created and the verification email is on its way to `email`. */
  onCreated: (email: string) => void;
};

export default function AccountForm({ mode, onModeChange, onCreated }: AccountFormProps) {
  const { closeLogin } = useAuth();
  const { signIn, signUp } = useAccount();
  const formErrorId = useId();
  const [values, setValues] = useState<Record<AccountField, string>>({ name: "", email: "", password: "", inviteCode: "" });
  const [error, setError] = useState<FormError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const creating = mode === "create";

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    const fields = event.currentTarget.elements;
    setIsSubmitting(true);
    try {
      const { name, email, password, inviteCode } = values;
      if (creating) {
        await signUp(name, email, password, inviteCode);
        onCreated(email.trim());
      } else await signIn(email, password);
    } catch (caught) {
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
      <Field label="Email" type="email" inputMode="email" autoComplete="email" data-autofocus {...field("email")} />
      <Field
        label="Password"
        type="password"
        autoComplete={creating ? "new-password" : "current-password"}
        hint={creating ? "At least 8 characters" : undefined}
        {...field("password")}
      />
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
      <p className="flex flex-wrap items-center justify-center gap-x-1 border-t border-border pt-3 text-sm text-muted-foreground">
        {creating ? "Have an account?" : "No account yet?"}
        <Button type="button" variant="link" size="sm" className="px-1" onClick={switchMode} disabled={isSubmitting}>
          {creating ? "Sign in" : "Create account"}
        </Button>
      </p>
    </form>
  );
}
