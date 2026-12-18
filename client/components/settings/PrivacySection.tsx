"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/components/auth/AccountContext";
import { useAuth } from "@/components/auth/AuthContext";
import { errorMessage } from "@/components/auth/formErrors";
import { API_BASE_URL } from "@/lib/config";
import { ChangePasswordRow } from "./ChangePasswordRow";
import { DeleteForm } from "./DeleteForm";
import { SettingsSection } from "./SettingsFrame";
import { Row, RowActions, RowList, RowText } from "./parts";
import { deleteAccount, fetchAccountDetails } from "./settingsApi";

const toastOptions = { className: "text-base", duration: 2000 };

/**
 * Settings > Privacy (#325): change your password (#358, only for accounts that
 * have one, not GitHub-only ones), sign out everywhere, download your data,
 * delete the account.
 */
export default function PrivacySection() {
  const { user, signOut } = useAccount();
  const hasPassword = useHasPassword();
  if (!user) return null;

  const signOutEverywhere = () =>
    void signOut({ everywhere: true }).catch((failure: unknown) =>
      toast.error("Could not sign out", { description: errorMessage(failure), className: "text-base" }),
    );

  return (
    <SettingsSection title="Privacy">
      <RowList>
        {user.email && hasPassword && <ChangePasswordRow email={user.email} />}
        <Row>
          <RowText title="Sign out everywhere" detail="Ends your session on every phone and computer, this one too." />
          <RowActions>
            <Button size="sm" variant="outline" onClick={signOutEverywhere}>
              Sign out everywhere
            </Button>
          </RowActions>
        </Row>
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
      </RowList>
      <DeleteAccount name={user.name} />
    </SettingsSection>
  );
}

/** Whether the account signs in with a password; false until /auth/me answers. */
function useHasPassword() {
  const [hasPassword, setHasPassword] = useState(false);
  useEffect(() => {
    let live = true;
    fetchAccountDetails()
      .then((details) => live && setHasPassword(details.signInMethods.includes("password")))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return hasPassword;
}

function DeleteAccount({ name }: { name: string }) {
  const { replaceUser } = useAccount();
  const { logout } = useAuth();
  const router = useRouter();

  const remove = async (typed: string) => {
    await deleteAccount(typed);
    replaceUser(null);
    logout();
    toast.success("Account deleted", toastOptions);
    router.push("/");
  };

  return (
    <DeleteForm title="Delete account" name={name} busyLabel="Deleting…" onDelete={remove}>
      Your sign-in, email and name are deleted, and you leave every league. The matches you played stay, so nobody&apos;s rating changes.
    </DeleteForm>
  );
}
