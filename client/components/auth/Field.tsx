"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { FieldError } from "./FieldError";

type FieldProps = {
  label: string;
  hint?: string;
  error?: string | null;
  /** `settings`: the look of the settings pages' fields (#358), a smaller input from lg and a foreground label. */
  look?: "dialog" | "settings";
} & InputHTMLAttributes<HTMLInputElement>;

/**
 * A labelled input of the account forms, with an optional hint and its error
 * under it (#298): the input points at both with aria-describedby. A password
 * field (#391) gets a button inside it that shows what was typed: the one place
 * every form's password fields share. Submitting hides it again.
 */
export function Field({ label, hint, error, look = "dialog", ...input }: FieldProps) {
  const settings = look === "settings";
  const id = useId();
  const isPassword = input.type === "password";
  const field = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState(false);
  // Chrome puts the caret at the start a frame after the type changes: put it back where it was.
  const selection = useRef<[number, number, "forward" | "backward" | "none"] | null>(null);
  useLayoutEffect(() => {
    const el = field.current;
    const saved = selection.current;
    selection.current = null;
    if (!el || !saved) return;
    const restore = () => el.setSelectionRange(...saved);
    restore();
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [shown]);
  // A submitted password goes back to dots, even when the form stays open on an error.
  useEffect(() => {
    const form = field.current?.form;
    if (!isPassword || !form) return;
    const hide = () => setShown(false);
    form.addEventListener("submit", hide);
    return () => form.removeEventListener("submit", hide);
  }, [isPassword]);
  const toggle = (event: { detail: number }) => {
    const el = field.current;
    if (el && el.selectionStart !== null && el.selectionEnd !== null) {
      selection.current = [el.selectionStart, el.selectionEnd, el.selectionDirection ?? "none"];
    }
    setShown((current) => !current);
    // A tap or click keeps you typing; the keyboard stays on the button you pressed.
    if (event.detail > 0) el?.focus();
  };
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ");
  return (
    <div className={cn("flex flex-col", settings ? "gap-1.5" : "gap-2")}>
      <label htmlFor={id} className={cn("text-sm font-medium", !settings && "text-muted-foreground")}>
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          ref={field}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={cn("aria-invalid:border-destructive", settings && "lg:h-10 lg:text-sm", isPassword && "pr-12")}
          {...input}
          type={isPassword && shown ? "text" : input.type}
        />
        {isPassword ? (
          <button
            type="button"
            aria-pressed={shown}
            aria-label={`Show ${label.toLowerCase()}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={toggle}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {shown ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
          </button>
        ) : null}
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-pretty text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`} message={error ?? null} />
    </div>
  );
}
