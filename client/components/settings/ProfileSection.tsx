"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount } from "@/components/auth/AccountContext";
import { FieldError } from "@/components/auth/FieldError";
import { errorMessage } from "@/components/auth/formErrors";
import type { AccountUser } from "@/components/auth/accountApi";
import { SettingsSection } from "./SettingsFrame";
import { HELP, Status } from "./parts";
import { renameAccount } from "./settingsApi";
import { SignInMethods } from "./SignInMethods";

/** Settings > Profile (#325): your name, your email, and how you sign in. */
export default function ProfileSection() {
  const { user } = useAccount();
  if (!user) return null;
  return (
    <SettingsSection title="Profile">
      <NameForm user={user} />
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">Email</p>
        {user.email ? (
          <>
            <p className="break-words">{user.email}</p>
            <p className={HELP}>Used to sign in. Only admins of your leagues see it.</p>
          </>
        ) : (
          <p className="text-muted-foreground">No email. You sign in with GitHub.</p>
        )}
      </div>
      <SignInMethods />
    </SettingsSection>
  );
}

function NameForm({ user }: { user: AccountUser }) {
  const { replaceUser } = useAccount();
  const [name, setName] = useState(user.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter your name");
      input.current?.focus();
      return;
    }
    if (trimmed === user.name) {
      setName(trimmed);
      return;
    }
    setSaving(true);
    setSaved(null);
    try {
      const updated = await renameAccount(trimmed);
      replaceUser(updated);
      setName(updated.name);
      setError(null);
      setSaved("Saved");
    } catch (failure) {
      setError(errorMessage(failure));
      input.current?.focus();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-3" noValidate>
      <div className="flex max-w-md flex-col gap-1.5">
        <label htmlFor="profile-name" className="text-sm font-medium">
          Name
        </label>
        <Input
          ref={input}
          id="profile-name"
          value={name}
          autoComplete="name"
          maxLength={60}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
            setSaved(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "profile-name-error profile-name-help" : "profile-name-help"}
          className="lg:h-10 lg:text-sm"
        />
        <FieldError id="profile-name-error" message={error} />
        <p id="profile-name-help" className={HELP}>
          Shown on members lists in your leagues, and on the Leaderboard as your player&apos;s name.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="max-sm:w-full">
          {saving ? "Saving…" : "Save"}
        </Button>
        <Status message={saved} />
      </div>
    </form>
  );
}
