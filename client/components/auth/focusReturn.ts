/**
 * Where keyboard focus goes when the sign-in dialog closes or the header's
 * sign-in control changes (#298). The dialog opens from code, not a Radix
 * Trigger, so Radix has nothing to return focus to. And signing in or out
 * swaps the header's control for a new element, which would leave focus on
 * `<body>`. The header's control (Sign in, or the account menu's trigger)
 * carries `ref={accountControlRef}`; desktop and phone both render one and
 * CSS hides the other, so only a visible one takes focus.
 */

let opener: HTMLElement | null = null;
let focusNextControl = false;

// checkVisibility: false under display:none (the other breakpoint's control). Absent in jsdom.
const isVisible = (el: HTMLElement) => el.isConnected && (el.checkVisibility?.() ?? true);

const controls = new Set<HTMLElement>();

function focusAccountControl() {
  [...controls].find(isVisible)?.focus();
}

/** Call when opening the dialog: remembers what had focus, to return to it. */
export function rememberOpener() {
  const active = document.activeElement;
  opener = active instanceof HTMLElement && active !== document.body ? active : null;
}

/**
 * Call when the dialog closes: back to the opener, or, when that is gone (the
 * header's Sign in became the account menu), to the header's control.
 */
export function returnFocus() {
  const target = opener;
  opener = null;
  if (target && isVisible(target)) target.focus();
  else focusAccountControl();
}

/** Call before signing out: the header's next control (Sign in) takes focus as it appears. */
export function focusAccountControlWhenItAppears(want = true) {
  focusNextControl = want;
}

/** The ref for the header's sign-in control. */
export function accountControlRef(el: HTMLElement | null) {
  for (const control of controls) if (!control.isConnected) controls.delete(control);
  if (!el) return;
  controls.add(el);
  if (focusNextControl && isVisible(el)) {
    focusNextControl = false;
    // After this commit's effect clean-ups: the phone sheet's focus trap is still
    // listening while the new control mounts, and would pull focus back into the
    // sheet being removed. Only if focus really fell to <body>, so a user who moved on keeps theirs.
    setTimeout(() => {
      const active = document.activeElement;
      if (!active || active === document.body || !active.isConnected) el.focus();
    });
  }
  return () => {
    controls.delete(el);
  };
}
