"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { changePassword } from "@/components/auth/accountApi";
import { AccountFormError } from "@/components/auth/authErrors";
import { Field } from "@/components/auth/Field";
import { FieldError } from "@/components/auth/FieldError";
import { errorMessage } from "@/components/auth/formErrors";
import { Row, RowActions, RowText, Status } from "./parts";

const CHANGED = "Password changed. You are signed out on every other device.";

/**
 * Settings > Privacy's Password row (#358): Change password opens a form under
 * the row for the current password and a new one. Saving ends every other
 * session; this browser stays signed in. Better Auth's reasons (a wrong current
 * password, a short or leaked new one) show under the field at fault (#298).
 */
export function ChangePasswordRow({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [changed, setChanged] = useState(false);
  // Closing the form puts Change password back, and focus on it once it's in the page.
  const returnFocus = useRef(false);
  const focusOnReturn = (button: HTMLButtonElement | null) => {
    if (button && returnFocus.current) {
      returnFocus.current = false;
      button.focus();
    }
  };

  const close = (done: boolean) => {
    returnFocus.current = true;
    setOpen(false);
    setChanged(done);
  };

  return (
    <Row>
      <RowText title="Password" detail="Changing it signs you out on every other device." />
      {!open && (
        <RowActions>
          <Button
            ref={focusOnReturn}
            size="sm"
            variant="outline"
            onClick={() => {
              setChanged(false);
              setOpen(true);
            }}
          >
            Change password
          </Button>
        </RowActions>
      )}
      {open && <ChangePasswordForm email={email} onDone={() => close(true)} onCancel={() => close(false)} />}
      <Status message={changed ? CHANGED : null} className="w-full" />
    </Row>
  );
}

function ChangePasswordForm({ email, onDone, onCancel }: { email: string; onDone: () => void; onCancel: () => void }) {
  const formErrorId = useId();
  const [values, setValues] = useState({ currentPassword: "", password: "" });
  const [error, setError] = useState<AccountFormError | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    setSaving(true);
    try {
      await changePassword(values.currentPassword, values.password);
      onDone();
    } catch (caught) {
      const reason = caught instanceof AccountFormError ? caught : new AccountFormError(errorMessage(caught), null);
      setError(reason);
      setSaving(false);
      if (reason.field) (form.elements.namedItem(reason.field) as HTMLInputElement | null)?.focus();
    }
  };

  const field = (name: keyof typeof values) => ({
    name,
    type: "password",
    value: values[name],
    readOnly: saving,
    error: error?.field === name ? error.message : null,
    onChange: (event: { target: { value: string } }) => {
      setValues((current) => ({ ...current, [name]: event.target.value }));
      if (error?.field === name) setError(null);
    },
  });

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label="Change password"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onCancel();
        }
      }}
      className="flex w-full max-w-md flex-col gap-4 pt-1"
    >
      {/* For password managers: whose password this is. */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <Field label="Current password" autoComplete="current-password" autoFocus {...field("currentPassword")} />
      <Field label="New password" autoComplete="new-password" hint="At least 8 characters." {...field("password")} />
      <FieldError id={formErrorId} message={error && !error.field ? error.message : null} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" aria-disabled={saving || undefined}>
          {saving ? "Saving…" : "Save password"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
