"use client";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "./AuthContext";
import { useAccount } from "./AccountContext";
import AccountDialogBody from "./AccountDialogBody";
import { ACCESS_CODE_HINT, AccessCodeForm } from "./AccessCodeForm";

/**
 * Built on the Radix Dialog so it joins the same layer stack as other modals.
 * A plain fixed overlay can't be clicked while another Radix dialog is open,
 * because Radix disables pointer events outside its topmost layer.
 *
 * With the `accounts` toggle off it is the access-code dialog it always was.
 * With it on, it offers account sign-in and sign-up next to the code (#267).
 */
export default function AuthDialog() {
  const { isLoginOpen, closeLogin } = useAuth();
  const { enabled } = useAccount();

  return (
    <Dialog open={isLoginOpen} onOpenChange={(open) => (open ? undefined : closeLogin())}>
      <DialogContent className="max-w-sm rounded-2xl p-6 shadow-2xl">
        {isLoginOpen ? enabled ? <AccountDialogBody /> : <AccessCodeDialogBody /> : null}
      </DialogContent>
    </Dialog>
  );
}

function AccessCodeDialogBody() {
  return (
    <>
      <DialogTitle className="text-lg font-semibold text-foreground">Enter access code</DialogTitle>
      <DialogDescription className="mt-1 text-sm text-muted-foreground">{ACCESS_CODE_HINT}</DialogDescription>
      <AccessCodeForm />
    </>
  );
}
