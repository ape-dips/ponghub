"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/components/auth/formErrors";
import { ConfirmRow, HELP, Row, RowActions, RowList, RowText, Status, SubHeading, useConfirm } from "./parts";
import { addSiteAdmin, fetchAccounts, type AccountOption } from "./settingsApi";

const SEARCH_DELAY_MS = 250;

/**
 * Adding a site admin (#325): find an existing account by name or email (the
 * server returns at most 20, so this searches rather than listing everyone),
 * then confirm. Focus goes back to the search field afterwards.
 */
export function AddSiteAdmin({ adminIds, onAdded }: { adminIds: string[]; onAdded: (name: string) => Promise<void> }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<AccountOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(0);

  const lookUp = (text: string) => {
    const ticket = ++latest.current;
    fetchAccounts(text)
      .then((accounts) => {
        if (ticket !== latest.current) return;
        setFound(accounts);
        setError(null);
      })
      .catch((failure: unknown) => ticket === latest.current && setError(errorMessage(failure)));
  };

  useEffect(() => {
    lookUp("");
    return () => clearTimeout(timer.current);
  }, []);

  const added = async (name: string) => {
    await onAdded(name);
    lookUp(query);
    search.current?.focus();
  };

  const candidates = found?.filter((account) => !adminIds.includes(account.id)) ?? null;

  return (
    <>
      <SubHeading>Add a site admin</SubHeading>
      <div className="flex max-w-md flex-col gap-1.5">
        <label htmlFor="site-admin-search" className="text-sm font-medium">
          Find an account
        </label>
        <Input
          ref={search}
          id="site-admin-search"
          type="search"
          value={query}
          autoComplete="off"
          spellCheck={false}
          aria-describedby="site-admin-search-help"
          onChange={(event) => {
            const text = event.target.value;
            setQuery(text);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => lookUp(text), SEARCH_DELAY_MS);
          }}
          className="lg:h-10 lg:text-sm"
        />
        <p id="site-admin-search-help" className={HELP}>
          Name or email. Shows up to 20 accounts.
        </p>
      </div>
      <Status message={error} error />
      {candidates && candidates.length === 0 && <p className={HELP}>No accounts match.</p>}
      {candidates && candidates.length > 0 && (
        <RowList>
          {candidates.map((account) => (
            <Candidate key={account.id} account={account} onAdded={added} onError={setError} />
          ))}
        </RowList>
      )}
    </>
  );
}

function Candidate({
  account,
  onAdded,
  onError,
}: {
  account: AccountOption;
  onAdded: (name: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const confirm = useConfirm<"add">();
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await addSiteAdmin(account.id);
      confirm.done();
      await onAdded(account.name);
    } catch (failure) {
      confirm.cancel();
      onError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Row>
      <RowText title={account.name} detail={account.email ?? "Signs in with GitHub"} />
      <RowActions>
        <Button size="sm" variant="outline" aria-label={`Add ${account.name}`} onClick={(event) => confirm.ask("add", event.currentTarget)}>
          Add
        </Button>
      </RowActions>
      {confirm.open === "add" && (
        <ConfirmRow action="Make site admin" danger={false} busy={busy} onConfirm={() => void add()} onCancel={confirm.cancel}>
          Make {account.name} a site admin? They can change anything in every league.
        </ConfirmRow>
      )}
    </Row>
  );
}
