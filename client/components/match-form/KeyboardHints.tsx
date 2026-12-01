const KEY = "rounded bg-muted px-1.5 py-0.5 font-semibold text-muted-foreground";

/** Shortcuts for the record-match form. Only shown with a mouse or trackpad. */
export default function KeyboardHints() {
  return (
    <p className="hidden text-center text-xs text-muted-foreground pointer-fine:block">
      <kbd className={KEY}>←</kbd> <kbd className={KEY}>→</kbd> gap &middot; <kbd className={KEY}>Space</kbd> swap winner
      &middot; <kbd className={KEY}>Enter</kbd> submit
    </p>
  );
}
