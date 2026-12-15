"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount } from "@/components/auth/AccountContext";
import { useAuth } from "@/components/auth/AuthContext";
import { FieldError } from "@/components/auth/FieldError";
import { errorMessage } from "@/components/auth/formErrors";
import { API_BASE_URL } from "@/lib/config";
import { SettingsSection } from "./SettingsFrame";
import { Row, RowActions, RowList, RowText } from "./parts";
import { deleteAccount } from "./settingsApi";

const toastOptions = { className: "text-base", duration: 2000 };

/** Settings > Privacy (#325): download your data, sign out everywhere, delete the account. */
export default function PrivacySection() {
  const { user, signOut } = useAccount();
  if (!user) return null;

  const signOutEverywhere = () =>
    void signOut({ everywhere: true }).catch((failure: unknown) =>
      toast.error("Could not sign out", { description: errorMessage(failure), className: "text-base" }),
    );

  return (
    <SettingsSection title="Privacy">
      <RowList>
        <Row>
          <RowText title="Download your data" detail="Your account, your leagues and how you sign in, as JSON." />
          <RowActions>
            <Button asChild size="sm" variant="outline">
              <a href={`${API_BASE_URL}/auth/me/export`} download>
                Download
              </a>
            </Button>
          </RowActions>
        </Row>
        <Row>
          <RowText title="Sign out everywhere" detail="Ends your session on every phone and computer, this one too." />
          <RowActions>
            <Button size="sm" variant="outline" onClick={signOutEverywhere}>
              Sign out everywhere
            </Button>
          </RowActions>
        </Row>
      </RowList>
      <DeleteAccount name={user.name} />
    </SettingsSection>
  );
}

function DeleteAccount({ name }: { name: string }) {
  const { replaceUser } = useAccount();
  const { logout } = useAuth();
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const ready = typed.trim() === name;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) {
      input.current?.focus();
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      await deleteAccount(typed.trim());
      replaceUser(null);
      logout();
      toast.success("Account deleted", toastOptions);
      router.push("/");
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
      input.current?.focus();
    }
  };

  return (
    <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-3 rounded-xl border border-destructive/60 p-4">
      <h3 className="text-base font-semibold text-destructive">Delete account</h3>
      <p className="max-w-prose text-sm">
        Your sign-in, email and name are deleted, and you leave every league. The matches you played stay, so nobody&apos;s rating changes.
      </p>
      <div className="flex max-w-md flex-col gap-1.5">
        <label htmlFor="delete-confirm" id="delete-confirm-label" className="text-sm font-medium">
          Type <span className="font-stats">{name}</span> to confirm
        </label>
        <Input
          ref={input}
          id="delete-confirm"
          value={typed}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setTyped(event.target.value);
            setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "delete-confirm-error" : undefined}
          className="lg:h-10 lg:text-sm"
        />
        <FieldError id="delete-confirm-error" message={error} />
      </div>
      <div>
        <Button
          type="submit"
          variant="destructive"
          aria-disabled={!ready || undefined}
          aria-describedby={ready ? undefined : "delete-confirm-label"}
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50 max-sm:w-full"
        >
          {busy ? "Deleting…" : "Delete account"}
        </Button>
      </div>
    </form>
  );
}
