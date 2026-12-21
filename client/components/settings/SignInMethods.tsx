"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/components/auth/AccountContext";
import { requestPasswordReset } from "@/components/auth/accountApi";
import { errorMessage } from "@/components/auth/formErrors";
import { startSocial, useOfferedProviders } from "@/components/auth/socialSignIn";
import { focusSectionHeading } from "./focus";
import { ConfirmRow, Reason, Row, RowActions, RowList, RowText, Status, SubHeading, useConfirm } from "./parts";
import { fetchAccountDetails } from "./settingsApi";
import { disconnectSignInMethod, listSignInMethods, methodRows, type ListedMethod, type Method, type MethodRow } from "./methodRows";

const RETURN_TO = "/settings/profile";

type Loaded = { listed: ListedMethod[]; githubLogin: string | null };

/**
 * Settings > Profile's sign-in methods (#361): the password and each social
 * sign-in that's set up, with Connect or Disconnect. The last one can't be
 * disconnected, and Microsoft can't be connected (methodRows.ts says why).
 * Connect goes to the provider and back here, where AccountProvider says how it
 * went; Add password emails the reset link, which adds a password.
 */
export function SignInMethods() {
  const { user } = useAccount();
  const offered = useOfferedProviders();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ message: string; error: boolean } | null>(null);
  const [pending, setPending] = useState<Method | null>(null);
  const confirm = useConfirm<Method>();

  useEffect(() => {
    let live = true;
    Promise.all([listSignInMethods(), fetchAccountDetails()])
      .then(([listed, details]) => live && setLoaded({ listed, githubLogin: details.githubLogin }))
      .catch((failure: unknown) => live && setLoadError(errorMessage(failure)));
    return () => {
      live = false;
    };
  }, []);

  const disconnect = async (row: MethodRow) => {
    if (pending || !row.accountId) return;
    setPending(row.method);
    const what = row.method === "password" ? "remove your password" : `disconnect ${row.name}`;
    try {
      await disconnectSignInMethod(row.accountId);
      setLoaded((current) => current && { ...current, listed: current.listed.filter((account) => account.id !== row.accountId) });
      confirm.done();
      setStatus({ message: row.method === "password" ? "Password removed" : `${row.name} disconnected`, error: false });
      // The row stays, now with Connect (or Add password): focus moves there, next to the status.
      setTimeout(() => focusRowButton(row.method));
    } catch (failure) {
      confirm.cancel();
      setStatus({ message: `Could not ${what}. ${errorMessage(failure)}`, error: true });
    } finally {
      setPending(null);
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
              <RowText title={row.name} detail={detailOf(row, loaded.githubLogin)} />
              <RowActions>
                <MethodButton row={row} pending={pending} canSetPassword={!!user?.email} onConnect={connect} onDisconnect={confirm.ask} />
              </RowActions>
              {reasonOf(row, !!user?.email) && <Reason id={reasonId(row)}>{reasonOf(row, !!user?.email)}</Reason>}
              {confirm.open === row.method && (
                <ConfirmRow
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
