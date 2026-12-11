"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "./AuthContext";

export const ACCESS_CODE_HINT = "Ask the maintainer for the shared code to record and edit matches.";

/**
 * The shared-code form: the only sign-in that unlocks writes until accounts can (#263).
 * `stacked` (the accounts dialog) puts the buttons full width on phones, like the
 * account form next to it; without it the form is exactly the toggle-off dialog's.
 */
export function AccessCodeForm({ stacked = false }: { stacked?: boolean }) {
  const { closeLogin, login } = useAuth();
  const [code, setCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      await login(code);
    } catch (error) {
      toast.error("Could not sign in", {
        description: error instanceof Error ? error.message : "Unexpected error",
        className: "text-base",
      });
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-4">
      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium text-muted-foreground">Access code</span>
        <input
          type="password"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          className="h-11 rounded-lg border border-border bg-transparent px-4 text-base text-foreground shadow-sm focus:border-ring focus:outline-none"
          placeholder="********"
          disabled={isSubmitting}
          autoFocus
        />
      </label>
      <div
        className={
          stacked
            ? "flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end"
            : "flex items-center justify-end gap-3"
        }
      >
        <Button type="button" variant="ghost" onClick={closeLogin} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Signing in…" : "Sign in"}
        </Button>
      </div>
    </form>
  );
}
