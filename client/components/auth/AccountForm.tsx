"use client";

import { useId, useState, type FormEvent, type InputHTMLAttributes } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "./AuthContext";
import { useAccount } from "./AccountContext";

export type AccountFormMode = "signin" | "create";

function Field({ label, hint, ...input }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-muted-foreground">
        {label}
      </label>
      <Input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Email sign-in, or a new account (name, email, password). The server checks
 * everything and says what to fix, so the form doesn't duplicate its rules;
 * its reason shows in the "Could not …" toast (design rubric §6).
 */
export default function AccountForm({ mode, onModeChange }: { mode: AccountFormMode; onModeChange: (mode: AccountFormMode) => void }) {
  const { closeLogin } = useAuth();
  const { signIn, signUp } = useAccount();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const creating = mode === "create";

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      if (creating) await signUp(name, email, password);
      else await signIn(email, password);
    } catch (error) {
      toast.error(creating ? "Could not create account" : "Could not sign in", {
        description: error instanceof Error ? error.message : "Unexpected error",
        className: "text-base",
      });
      setIsSubmitting(false);
    }
  };

  const submitLabel = creating
    ? isSubmitting ? "Creating account…" : "Create account"
    : isSubmitting ? "Signing in…" : "Sign in";

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
      {creating ? (
        <Field
          label="Name"
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={isSubmitting}
          autoFocus
        />
      ) : null}
      <Field
        label="Email"
        type="email"
        inputMode="email"
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        disabled={isSubmitting}
        autoFocus={!creating}
      />
      <Field
        label="Password"
        type="password"
        autoComplete={creating ? "new-password" : "current-password"}
        hint={creating ? "At least 8 characters" : undefined}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        disabled={isSubmitting}
      />
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
        <Button type="button" variant="ghost" onClick={closeLogin} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
      <p className="flex flex-wrap items-center justify-center gap-x-1 border-t border-border pt-3 text-sm text-muted-foreground">
        {creating ? "Have an account?" : "No account yet?"}
        <Button
          type="button"
          variant="link"
          size="sm"
          className="px-1"
          onClick={() => onModeChange(creating ? "signin" : "create")}
          disabled={isSubmitting}
        >
          {creating ? "Sign in" : "Create account"}
        </Button>
      </p>
    </form>
  );
}
