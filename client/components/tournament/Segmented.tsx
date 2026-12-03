"use client";

type Option = { value: string; label: string; title?: string };

type SegmentedProps = {
  /** Accessible name of the group, e.g. "Round". */
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  className?: string;
};

/**
 * A row of mutually exclusive choices (a radio group drawn as a segmented
 * control): 44px tall below lg, the selected segment filled with primary.
 */
export function Segmented({ label, value, options, onChange, className = "" }: SegmentedProps) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex w-full gap-1 rounded-lg bg-muted p-1 ${className}`}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={option.title}
            title={option.title}
            onClick={() => onChange(option.value)}
            className={`h-11 min-w-0 flex-1 truncate rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-9 ${
              selected ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
