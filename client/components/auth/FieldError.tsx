/**
 * A field's error under it (#298). `role="alert"` makes screen readers read it
 * as it appears; toasts can't, because the open dialog hides everything else
 * from them. The field points at it with `aria-describedby`.
 */
export function FieldError({ id, message }: { id: string; message: string | null }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}
