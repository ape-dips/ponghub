"use client";

import { useRef } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "./AuthContext";
import { useAccount } from "./AccountContext";
import AccountDialogBody from "./AccountDialogBody";
import { ACCESS_CODE_HINT, AccessCodeForm } from "./AccessCodeForm";
import { returnFocus } from "./focusReturn";

/**
 * Built on the Radix Dialog so it joins the same layer stack as other modals.
 * A plain fixed overlay can't be clicked while another Radix dialog is open,
 * because Radix disables pointer events outside its topmost layer.
 *
 * With the `accounts` toggle off it is the access-code dialog it always was.
 * With it on, it offers account sign-in and sign-up next to the code (#267).
 *
 * Keyboard (#298): it opens with focus in the open tab's first field (the one
 * marked `data-autofocus`; React's autoFocus would also fire on every tab
 * switch and pull focus off the tabs). It opens from code, not a Radix
 * Trigger, so closing it would leave focus on `<body>`; it goes back to
 * whatever opened it instead (focusReturn.ts).
 */
export default function AuthDialog() {
  const { isLoginOpen, closeLogin } = useAuth();
  const { enabled } = useAccount();
  const content = useRef<HTMLDivElement>(null);

  return (
    <Dialog open={isLoginOpen} onOpenChange={(open) => (open ? undefined : closeLogin())}>
      <DialogContent
        ref={content}
        className="max-w-sm rounded-2xl p-6 shadow-2xl"
        onOpenAutoFocus={(event) => {
          const field = content.current?.querySelector<HTMLElement>("[data-autofocus]");
          if (!field) return;
          event.preventDefault();
          field.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
      >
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
