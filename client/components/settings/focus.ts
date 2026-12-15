// Focus on the settings pages (#325). The side menu (from `lg`) and the list
// with a back button (below it) are both in the page, with CSS hiding one, so
// focus always goes to the first element that is actually shown.

/** Marks a section's heading: focus goes there on navigation, and the skip link skips to it. */
export const SECTION_HEADING = "data-skip-target";

// checkVisibility: false under display:none (the other breakpoint's copy). Absent in jsdom.
const isShown = (el: Element): el is HTMLElement => el instanceof HTMLElement && el.isConnected && (el.checkVisibility?.() ?? true);

/** Focuses the first shown element matching `selector`. False when none is shown. */
export function focusFirstShown(selector: string, root: ParentNode = document): boolean {
  const target = [...root.querySelectorAll(selector)].find(isShown);
  if (!target) return false;
  target.focus();
  return true;
}

/** Focuses the shown section heading. */
export const focusSectionHeading = () => focusFirstShown(`[${SECTION_HEADING}]`);
