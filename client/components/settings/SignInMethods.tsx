"use client";

import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/components/auth/AccountContext";
import { requestPasswordReset } from "@/components/auth/accountApi";
import { errorMessage } from "@/components/auth/formErrors";
import { PROVIDER_MARKS } from "@/components/auth/ProviderMarks";
import { startSocial, useOfferedProviders } from "@/components/auth/socialSignIn";
import { focusSectionHeading } from "./focus";
import { ConfirmRow, Reason, Row, RowActions, RowList, RowText, Status, SubHeading, useConfirm } from "./parts";
import { SIGNED_IN_TOO_LONG_AGO, fetchAccountDetails, signedInTooLongAgo } from "./settingsApi";
import {
  SessionNotFreshError,
  disconnectSignInMethod,
  listSignInMethods,
  methodRows,
  type ListedMethod,
  type Method,
  type MethodRow,
} from "./methodRows";

const RETURN_TO = "/settings/profile";

type Loaded = { listed: ListedMethod[]; githubLogin: string | null; freshUntil: string | null };

/**
 * Settings > Profile's sign-in methods (#361): the password and each social
 * sign-in that's set up, with Connect or Disconnect. The last one can't be
 * disconnected, and Microsoft can't be connected (methodRows.ts says why).
 * Connect goes to the provider and back here, where AccountProvider says how it
 * went; Add password emails the reset link, which adds a password.
 * Disconnecting needs a session signed in within the last day: from an older
 * one the confirm asks to sign in again instead, and comes back here (#438).
 */
export function SignInMethods() {
  const { user, signInAgain } = useAccount();
  const offered = useOfferedProviders();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ message: string; error: boolean } | null>(null);
  const [pending, setPending] = useState<Method | null>(null);
  const confirm = useConfirm<Method>();
  // The confirm open asks to sign in again first: the session is too old to disconnect (#438).
  const [needsSignIn, setNeedsSignIn] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([listSignInMethods(), fetchAccountDetails()])
      .then(([listed, details]) => live && setLoaded({ listed, githubLogin: details.githubLogin, freshUntil: details.freshUntil }))
      .catch((failure: unknown) => live && setLoadError(errorMessage(failure)));
    return () => {
      live = false;
    };
  }, []);

  const disconnect = async (row: MethodRow) => {
    if (pending || !row.accountId) return;
    setPending(row.method);
    try {
      await disconnectSignInMethod(row.accountId);
      setLoaded((current) => current && { ...current, listed: current.listed.filter((account) => account.id !== row.accountId) });
      confirm.done();
      setStatus({ message: row.method === "password" ? "Password removed" : `${row.name} disconnected`, error: false });
      // The row stays, now with Connect (or Add password): focus moves there, next to the status.
      setTimeout(() => focusRowButton(row.method));
    } catch (failure) {
      if (failure instanceof SessionNotFreshError) setNeedsSignIn(true);
      else {
        confirm.cancel();
        setStatus({ message: `Could not ${whatOf(row)}. ${errorMessage(failure)}`, error: true });
      }
    } finally {
      setPending(null);
    }
  };

  // Checked when Disconnect is pressed, not when the list loaded: the page may have been open a while.
  const askToDisconnect = (method: Method, from: HTMLElement) => {
    setNeedsSignIn(signedInTooLongAgo(loaded?.freshUntil ?? null));
    setStatus(null);
    confirm.ask(method, from);
  };

  const signInFirst = async (method: Method) => {
    if (pending) return;
    setPending(method);
    try {
      await signInAgain();
    } catch (failure) {
      setPending(null);
      setStatus({ message: `Could not sign out. ${errorMessage(failure)}`, error: true });
    }
  };

  // Connect stays busy until the browser has left for the provider.
  const connect = async (row: MethodRow) => {
    if (pending) return;
    setPending(row.method);
    setStatus(null);
    try {
      if (row.method !== "password") {
        await startSocial(row.method, "connect", RETURN_TO);
        return;
      }
      if (!user?.email) return;
      await requestPasswordReset(user.email);
      setStatus({ message: `Link sent to ${user.email}. Open it to add your password. It works for 1 hour.`, error: false });
    } catch (failure) {
      const what = row.method === "password" ? "send the link" : `connect ${row.name}`;
      setStatus({ message: `Could not ${what}. ${errorMessage(failure)}`, error: true });
    }
    setPending(null);
  };

  const rows = loaded ? methodRows(loaded.listed, offered) : [];
  const remaining = (row: MethodRow) =>
    rows.filter((other) => other.accountId && other !== row).map((other) => (other.method === "password" ? "your password" : other.name));

  return (
    <>
      <SubHeading>Sign-in methods</SubHeading>
      {loadError && <Status message={`Could not load your sign-in methods. ${loadError}`} error />}
      {!loaded && !loadError && <p className="text-sm text-muted-foreground">Loading…</p>}
      {loaded && (
        <RowList>
          {rows.map((row) => (
            <Row key={row.method}>
              <RowText title={<MethodName row={row} />} detail={detailOf(row, loaded.githubLogin)} />
              <RowActions>
                <MethodButton row={row} pending={pending} canSetPassword={!!user?.email} onConnect={connect} onDisconnect={askToDisconnect} />
              </RowActions>
              {reasonOf(row, !!user?.email) && <Reason id={reasonId(row)}>{reasonOf(row, !!user?.email)}</Reason>}
              {confirm.open === row.method && needsSignIn && (
                // Its own key: Cancel takes focus, so a screen reader hears the new question.
                <ConfirmRow
                  key="sign-in-again"
                  action="Sign in again"
                  busy={pending === row.method}
                  busyAction="Signing out…"
                  danger={false}
                  onConfirm={() => void signInFirst(row.method)}
                  onCancel={confirm.cancel}
                >
                  {SIGNED_IN_TOO_LONG_AGO} Sign in again to {whatOf(row)}.
                </ConfirmRow>
              )}
              {confirm.open === row.method && !needsSignIn && (
                <ConfirmRow
                  key="disconnect"
                  action={row.method === "password" ? "Remove" : "Disconnect"}
                  busy={pending === row.method}
                  busyAction={row.method === "password" ? "Removing…" : "Disconnecting…"}
                  danger={false}
                  onConfirm={() => void disconnect(row)}
                  onCancel={confirm.cancel}
                >
                  {row.method === "password" ? "Remove your password?" : `Disconnect ${row.name}?`} You&apos;ll sign in with {orList(remaining(row))}.
                </ConfirmRow>
              )}
            </Row>
          ))}
        </RowList>
      )}
      <Status message={status?.message ?? null} error={status?.error} />
    </>
  );
}

/** The method's name with its mark: the provider's logo, or a key for the password. */
function MethodName({ row }: { row: MethodRow }) {
  const Mark = row.method === "password" ? null : PROVIDER_MARKS[row.method];
  return (
    <span className="inline-flex items-center gap-2">
      {Mark ? <Mark className="size-4 shrink-0" aria-hidden /> : <KeyRound className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      {row.name}
    </span>
  );
}

const whatOf = (row: MethodRow) => (row.method === "password" ? "remove your password" : `disconnect ${row.name}`);

const reasonId = (row: MethodRow) => `sign-in-${row.method}-reason`;
const buttonId = (method: Method) => `sign-in-${method}-button`;

/** Focus a row's button after it changed, or the section's heading when the row has none. */
function focusRowButton(method: Method) {
  const button = document.getElementById(buttonId(method));
  if (button) button.focus();
  else focusSectionHeading();
}

/** Adding a password emails a link, so an account without an email can't have one. */
const NO_EMAIL_FOR_PASSWORD = "Your account has no email, so it can't have a password.";

const reasonOf = (row: MethodRow, hasEmail: boolean) =>
  row.method === "password" && row.action === "connect" && !hasEmail ? NO_EMAIL_FOR_PASSWORD : row.reason;

function detailOf(row: MethodRow, githubLogin: string | null): string {
  if (row.method === "password") return row.accountId ? "Added" : "Not added";
  if (!row.accountId) return "Not connected";
  return row.method === "github" && githubLogin ? `Connected as ${githubLogin}` : "Connected";
}

const orList = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`);

type ButtonProps = {
  row: MethodRow;
  pending: Method | null;
  canSetPassword: boolean;
  onConnect: (row: MethodRow) => void;
  onDisconnect: (method: Method, from: HTMLElement) => void;
};

function MethodButton({ row, pending, canSetPassword, onConnect, onDisconnect }: ButtonProps) {
  const isPassword = row.method === "password";
  if (row.action === "connect") {
    if (isPassword && !canSetPassword) return null;
    const busy = pending === row.method;
    return (
      <Button
        id={buttonId(row.method)}
        size="sm"
        variant="outline"
        aria-label={isPassword ? undefined : `Connect ${row.name}`}
        aria-disabled={busy || undefined}
        onClick={() => void onConnect(row)}
      >
        {busy ? (isPassword ? "Sending…" : "Connecting…") : isPassword ? "Add password" : "Connect"}
      </Button>
    );
  }
  if (row.action !== "disconnect" && row.action !== "keep") return null;
  const kept = row.action === "keep";
  return (
    <Button
      id={buttonId(row.method)}
      size="sm"
      variant="ghost"
      aria-label={isPassword ? "Remove password" : `Disconnect ${row.name}`}
      aria-disabled={kept || undefined}
      aria-describedby={kept ? reasonId(row) : undefined}
      className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      onClick={(event) => !kept && onDisconnect(row.method, event.currentTarget)}
    >
      {isPassword ? "Remove" : "Disconnect"}
    </Button>
  );
}
