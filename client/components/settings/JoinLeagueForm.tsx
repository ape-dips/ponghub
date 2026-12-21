"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldError } from "@/components/auth/FieldError";
import { errorMessage } from "@/components/auth/formErrors";
import type { AccountMembership, AccountUser } from "@/components/auth/accountApi";
import { leagueHome } from "./sections";
import { joinLeague } from "./settingsApi";

/**
 * Joining a league with its invite code (POST /backend/leagues/join): the field,
 * the reason under it when the code is wrong, and once joined a way to the
 * league. In Settings > Your leagues and, for someone in no league, above the
 * combined Leaderboard (#333). The caller gives it its heading, and may give the
 * field a description (`describedBy`, an element's id).
 */
export default function JoinLeagueForm({
  user,
  onJoined,
  describedBy,
}: {
  user: AccountUser;
  onJoined: (leagueId: string) => Promise<void>;
  describedBy?: string;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ league: AccountMembership; already: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const goTo = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (result) goTo.current?.focus();
  }, [result]);

  const join = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    // Record match on `/` focuses this field for someone in no league (#339): Enter on it empty isn't a wrong code.
    if (code.trim() === "") {
      setResult(null);
      setError("Enter the invite code");
      input.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const league = await joinLeague(code);
      const already = user.memberships.some((m) => m.leagueId === league.leagueId);
      setError(null);
      setCode("");
      await onJoined(league.leagueId);
      setResult({ league, already });
    } catch (failure) {
      setResult(null);
      setError(errorMessage(failure));
      input.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <form onSubmit={join} noValidate className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-48 flex-[0_1_18rem] flex-col gap-1.5 max-sm:flex-auto">
          <label htmlFor="join-code" className="text-sm font-medium">
            Invite code
          </label>
          <Input
            ref={input}
            id="join-code"
            value={code}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => setCode(event.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={[describedBy, error ? "join-code-error" : null].filter(Boolean).join(" ") || undefined}
            className="font-stats lg:h-10 lg:text-sm"
          />
          <FieldError id="join-code-error" message={error} />
        </div>
        <Button type="submit" className="max-sm:w-full sm:mt-7">
          {busy ? "Joining…" : "Join"}
        </Button>
      </form>
      {result && (
        <div className="flex max-w-xl flex-wrap items-center gap-3 rounded-lg bg-muted px-3 py-2.5 text-sm">
          <p role="status">{result.already ? `You're already in ${result.league.name}.` : `Joined ${result.league.name}.`}</p>
          <Button asChild size="sm" variant="outline">
            <Link ref={goTo} href={leagueHome(result.league.leagueId)}>
              Go to {result.league.name}
            </Link>
          </Button>
        </div>
      )}
    </>
  );
}
