"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount } from "@/components/auth/AccountContext";
import { FieldError } from "@/components/auth/FieldError";
import { errorMessage } from "@/components/auth/formErrors";
import type { AccountUser } from "@/components/auth/accountApi";
import { startGitHub, useGitHubOffered } from "@/components/auth/socialSignIn";
import { SettingsSection } from "./SettingsFrame";
import { focusSectionHeading } from "./focus";
import { ConfirmRow, HELP, Reason, Row, RowActions, RowList, RowText, Status, SubHeading, useConfirm } from "./parts";
import { disconnectGitHub, fetchAccountDetails, renameAccount, type AccountDetails } from "./settingsApi";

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

function SignInMethods() {
  const { replaceUser } = useAccount();
  const [details, setDetails] = useState<AccountDetails | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const githubOffered = useGitHubOffered();
  const [status, setStatus] = useState<{ message: string; error: boolean } | null>(null);
  const confirm = useConfirm<"github">();
  const [pending, setPending] = useState<"connect" | "disconnect" | null>(null);

  useEffect(() => {
    let live = true;
    fetchAccountDetails()
      .then((loaded) => live && setDetails(loaded))
      .catch((failure: unknown) => live && setLoadError(errorMessage(failure)));
    return () => {
      live = false;
    };
  }, []);

  const disconnect = async () => {
    if (pending) return;
    setPending("disconnect");
    try {
      const user = await disconnectGitHub();
      replaceUser(user);
      setDetails((current) => current && { ...current, signInMethods: current.signInMethods.filter((m) => m !== "github") });
      confirm.done();
      setStatus({ message: "GitHub disconnected", error: false });
      setTimeout(focusSectionHeading);
    } catch (failure) {
      confirm.cancel();
      setStatus({ message: `Could not disconnect GitHub. ${errorMessage(failure)}`, error: true });
    } finally {
      setPending(null);
    }
  };

  // Connect goes to GitHub and back here (#359), where AccountProvider says how it
  // went. It stays busy until the browser has left for GitHub.
  const connect = async () => {
    if (pending) return;
    setPending("connect");
    try {
      await startGitHub("connect", "/settings/profile");
    } catch (failure) {
      setStatus({ message: `Could not connect GitHub. ${errorMessage(failure)}`, error: true });
      setPending(null);
    }
  };

  const hasPassword = details?.signInMethods.includes("password") ?? false;
  const hasGitHub = details?.signInMethods.includes("github") ?? false;
  const onlyGitHub = hasGitHub && details?.signInMethods.length === 1;

  return (
    <>
      <SubHeading>Sign-in methods</SubHeading>
      {loadError && <Status message={`Could not load your sign-in methods. ${loadError}`} error />}
      {!details && !loadError && <p className="text-sm text-muted-foreground">Loading…</p>}
      {details && (
        <RowList>
          <Row>
            <RowText title="Password" detail={hasPassword ? "Set" : "Not set"} />
          </Row>
          {(hasGitHub || githubOffered) && (
          <Row>
            <RowText title="GitHub" detail={hasGitHub ? (details.githubLogin ? `Connected as ${details.githubLogin}` : "Connected") : "Not connected"} />
            <RowActions>
              {hasGitHub ? (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-disabled={onlyGitHub || undefined}
                  aria-describedby={onlyGitHub ? "github-only" : undefined}
                  className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                  onClick={(event) => !onlyGitHub && confirm.ask("github", event.currentTarget)}
                >
                  Disconnect
                </Button>
              ) : (
                githubOffered && (
                  <Button size="sm" variant="outline" onClick={() => void connect()} aria-disabled={pending === "connect" || undefined}>
                    {pending === "connect" ? "Connecting…" : "Connect"}
                  </Button>
                )
              )}
            </RowActions>
            {onlyGitHub && <Reason id="github-only">GitHub is your only way to sign in, so it stays connected.</Reason>}
            {confirm.open === "github" && (
              <ConfirmRow
                action="Disconnect"
                busy={pending === "disconnect"}
                busyAction="Disconnecting…"
                danger={false}
                onConfirm={() => void disconnect()}
                onCancel={confirm.cancel}
              >
                Disconnect GitHub?{hasPassword ? " You'll sign in with your email and password." : ""}
              </ConfirmRow>
            )}
          </Row>
          )}
        </RowList>
      )}
      <Status message={status?.message ?? null} error={status?.error} />
    </>
  );
}
