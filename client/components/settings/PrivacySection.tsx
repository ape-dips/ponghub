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
import { deleteAccount, fetchAccountDetails, signedInTooLongAgo } from "./settingsApi";

const toastOptions = { className: "text-base", duration: 2000 };

/**
 * Settings > Privacy (#325): change your password (#358, only for accounts that
 * have one, not GitHub-only ones), sign out everywhere, download your data,
 * delete the account.
 */
export default function PrivacySection() {
  const { user, signOut } = useAccount();
  const details = useDeleteDetails();
  if (!user) return null;

  const signOutEverywhere = () =>
    void signOut({ everywhere: true }).catch((failure: unknown) =>
      toast.error("Could not sign out", { description: errorMessage(failure), className: "text-base" }),
    );

  return (
    <SettingsSection title="Privacy">
      <RowList>
        {user.email && details?.hasPassword === true && <ChangePasswordRow email={user.email} />}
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
      {details && <DeleteAccount name={user.name} {...details} />}
    </SettingsSection>
  );
}

type DeleteDetails = { hasPassword: boolean; signedInLongAgo: boolean };

/**
 * Whether the account signs in with a password, and whether this session signed
 * in more than a day ago (/auth/me's freshUntil, #455); null until /auth/me
 * answers. If it fails: no password, and the server decides about the session.
 */
function useDeleteDetails() {
  const [details, setDetails] = useState<DeleteDetails | null>(null);
  useEffect(() => {
    let live = true;
    fetchAccountDetails()
      .then(
        (details) =>
          live &&
          setDetails({ hasPassword: details.signInMethods.includes("password"), signedInLongAgo: signedInTooLongAgo(details.freshUntil) }),
      )
      .catch(() => live && setDetails({ hasPassword: false, signedInLongAgo: false }));
    return () => {
      live = false;
    };
  }, []);
  return details;
}

/**
 * Better Auth deletes it (#433): with the password, or for an account without
 * one, from a session signed in within the last day. From an older one the form
 * offers Sign in again, which comes back here (#455), as the sign-in methods do.
 */
function DeleteAccount({ name, hasPassword, signedInLongAgo }: { name: string } & DeleteDetails) {
  const { replaceUser, signInAgain } = useAccount();
  const { logout } = useAuth();
  const router = useRouter();

  const remove = async (typed: string) => {
    await deleteAccount(hasPassword ? typed : undefined);
    replaceUser(null);
    logout();
    toast.success("Account deleted", toastOptions);
    router.push("/");
  };

  return (
    <DeleteForm
      title="Delete account"
      name={name}
      busyLabel="Deleting…"
      password={hasPassword}
      signInFirst={hasPassword ? undefined : { needed: signedInLongAgo, reason: "Sign in again to delete your account.", onSignIn: signInAgain }}
      onDelete={remove}
    >
      Your sign-in, email and name are deleted, and you leave every league. The matches you played stay, so nobody&apos;s rating changes.
    </DeleteForm>
  );
}
