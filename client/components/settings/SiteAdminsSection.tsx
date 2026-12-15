"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/components/auth/AccountContext";
import { errorMessage } from "@/components/auth/formErrors";
import { AddSiteAdmin } from "./AddSiteAdmin";
import { SiteAdminsOnly } from "./PersonalSettingsShell";
import { SettingsSection } from "./SettingsFrame";
import { focusSectionHeading } from "./focus";
import { Badge, ConfirmRow, HELP, Reason, Row, RowActions, RowList, RowText, Status, useConfirm } from "./parts";
import { fetchSiteAdmins, removeSiteAdmin, type SiteAdminRow } from "./settingsApi";

type Notice = { message: string; error: boolean } | null;

/** Settings > Site > Site admins (#325): who they are, adding one from the accounts, removing one. */
export default function SiteAdminsSection() {
  return (
    <SettingsSection title="Site admins">
      <SiteAdminsOnly>
        <SiteAdmins />
      </SiteAdminsOnly>
    </SettingsSection>
  );
}

function SiteAdmins() {
  const [admins, setAdmins] = useState<SiteAdminRow[] | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const load = useCallback(async () => {
    try {
      setAdmins(await fetchSiteAdmins());
    } catch (failure) {
      setNotice({ message: errorMessage(failure), error: true });
    }
  }, []);

  useEffect(() => {
    let live = true;
    fetchSiteAdmins()
      .then((list) => live && setAdmins(list))
      .catch((failure: unknown) => live && setNotice({ message: errorMessage(failure), error: true }));
    return () => {
      live = false;
    };
  }, []);

  return (
    <>
      <p className={HELP}>Site admins create leagues and can change anything in every league.</p>
      <Status message={notice?.message ?? null} error={notice?.error} />
      {!admins && !notice && <p className={HELP}>Loading…</p>}
      {admins && (
        <RowList>
          {admins.map((admin) => (
            <AdminRow
              key={admin.userId}
              admin={admin}
              onRemoved={async () => {
                setNotice({ message: `${admin.name} is no longer a site admin.`, error: false });
                await load();
                focusSectionHeading();
              }}
              onError={(message) => setNotice({ message, error: true })}
            />
          ))}
        </RowList>
      )}
      {admins && (
        <AddSiteAdmin
          adminIds={admins.map((admin) => admin.userId)}
          onAdded={async (name) => {
            setNotice({ message: `${name} is now a site admin.`, error: false });
            await load();
          }}
        />
      )}
    </>
  );
}

function AdminRow({ admin, onRemoved, onError }: { admin: SiteAdminRow; onRemoved: () => Promise<void>; onError: (message: string) => void }) {
  const { user } = useAccount();
  const confirm = useConfirm<"remove">();
  const you = admin.userId === user?.id;
  const reasonId = `site-admin-reason-${admin.userId}`;
  const blocked = admin.fromEnv || you;

  const remove = async () => {
    try {
      await removeSiteAdmin(admin.userId);
      confirm.done();
      await onRemoved();
    } catch (failure) {
      confirm.cancel();
      onError(errorMessage(failure));
    }
  };

  return (
    <Row>
      <RowText
        title={you ? `${admin.name} (you)` : admin.name}
        detail={admin.email ?? "Signs in with GitHub"}
        badge={admin.fromEnv ? <Badge>Set on the server</Badge> : undefined}
      />
      {!admin.fromEnv && (
        <RowActions>
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Remove ${admin.name}`}
            aria-disabled={blocked || undefined}
            aria-describedby={blocked ? reasonId : undefined}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            onClick={(event) => !blocked && confirm.ask("remove", event.currentTarget)}
          >
            Remove
          </Button>
        </RowActions>
      )}
      {admin.fromEnv && <Reason id={reasonId}>Set in the server config, so nobody can lock the site out from here.</Reason>}
      {!admin.fromEnv && you && <Reason id={reasonId}>Another site admin has to remove you.</Reason>}
      {confirm.open === "remove" && (
        <ConfirmRow action="Remove" onConfirm={() => void remove()} onCancel={confirm.cancel}>
          Remove {admin.name} as site admin? They stay in their leagues.
        </ConfirmRow>
      )}
    </Row>
  );
}
