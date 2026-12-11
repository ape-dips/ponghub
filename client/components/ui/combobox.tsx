"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

type ComboboxContextValue<T> = {
  items: T[];
  filteredItems: T[];
  query: string;
  setQuery: (value: string) => void;
  isOpen: boolean;
  setIsOpen: (value: boolean) => void;
  highlightedIndex: number;
  setHighlightedIndex: (value: number) => void;
  selectedItem: T | null;
  selectItem: (item: T) => void;
  getItemLabel: (item: T) => string;
  disabled: boolean;
  listboxId: string;
};

const ComboboxContext = React.createContext<ComboboxContextValue<unknown> | null>(null);

const useComboboxContext = <T,>() => {
  const context = React.useContext(ComboboxContext);
  if (!context) {
    throw new Error("Combobox components must be used within Combobox");
  }
  return context as ComboboxContextValue<T>;
};

type ComboboxProps<T> = {
  items: readonly T[];
  value?: T | null;
  onValueChange?: (value: T) => void;
  getItemLabel?: (item: T) => string;
  disabled?: boolean;
  children: React.ReactNode;
};

export function Combobox<T>({
  items,
  value,
  onValueChange,
  getItemLabel,
  disabled = false,
  children,
}: ComboboxProps<T>) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [highlightedIndex, setHighlightedIndex] = React.useState(0);
  const [internalValue, setInternalValue] = React.useState<T | null>(null);
  const listboxId = React.useId();

  const resolvedSelected = value ?? internalValue;
  const resolveLabel = React.useCallback(
    (item: T) => (getItemLabel ? getItemLabel(item) : String(item)),
    [getItemLabel],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const filteredItems = React.useMemo(() => {
    const list = [...items];
    if (!normalizedQuery) {
      return list;
    }
    return list.filter((item) => resolveLabel(item).toLowerCase().includes(normalizedQuery));
  }, [items, normalizedQuery, resolveLabel]);

  // Opening always starts at the first item. Every caller that opens the list
  // also sets the query, and while closed the input shows the selected label
  // (see displayValue), so no state needs resetting from an effect.
  const setOpen = React.useCallback(
    (open: boolean) => {
      if (open && !isOpen) {
        setHighlightedIndex(0);
      }
      setIsOpen(open);
    },
    [isOpen],
  );
  // Kept inside the filtered list as it shrinks.
  const activeIndex = Math.min(highlightedIndex, Math.max(filteredItems.length - 1, 0));

  const selectItem = React.useCallback(
    (item: T) => {
      if (disabled) {
        return;
      }
      if (onValueChange) {
        onValueChange(item);
      } else {
        setInternalValue(item);
      }
      setIsOpen(false);
    },
    [disabled, onValueChange],
  );

  const contextValue = React.useMemo<ComboboxContextValue<T>>(
    () => ({
      items: [...items],
      filteredItems,
      query,
      setQuery,
      isOpen,
      setIsOpen: setOpen,
      highlightedIndex: activeIndex,
      setHighlightedIndex,
      selectedItem: resolvedSelected ?? null,
      selectItem,
      getItemLabel: resolveLabel,
      disabled,
      listboxId,
    }),
    [items, filteredItems, query, isOpen, setOpen, activeIndex, resolvedSelected, selectItem, resolveLabel, disabled, listboxId],
  );

  return (
    <ComboboxContext.Provider value={contextValue as ComboboxContextValue<unknown>}>
      <div className="relative w-full">
        {children}
      </div>
    </ComboboxContext.Provider>
  );
}

type ComboboxInputProps = React.ComponentPropsWithoutRef<"input"> & {
  showClear?: boolean;
};

export const ComboboxInput = React.forwardRef<HTMLInputElement, ComboboxInputProps>(
  ({ className, onChange, onFocus, onBlur, onKeyDown, onMouseDown, showClear = false, ...props }, ref) => {
    const {
      items,
      query,
      setQuery,
      isOpen,
      setIsOpen,
      filteredItems,
      highlightedIndex,
      setHighlightedIndex,
      selectItem,
      selectedItem,
      getItemLabel,
      disabled,
      listboxId,
    } = useComboboxContext<unknown>();

    const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (disabled) {
        return;
      }
      if (!isOpen && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        setQuery("");
        setIsOpen(true);
        return;
      }
      if (!isOpen) {
        onKeyDown?.(event);
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (filteredItems.length === 0) {
          setHighlightedIndex(0);
          return;
        }
        setHighlightedIndex(Math.max(0, Math.min(highlightedIndex + 1, filteredItems.length - 1)));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (filteredItems.length === 0) {
          setHighlightedIndex(0);
          return;
        }
        setHighlightedIndex(Math.max(highlightedIndex - 1, 0));
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (filteredItems.length === 0) {
          onKeyDown?.(event);
          return;
        }
        event.stopPropagation();
        const clampedIndex = Math.min(
          Math.max(highlightedIndex, 0),
          filteredItems.length - 1,
        );
        const target = filteredItems[clampedIndex];
        if (target) {
          selectItem(target);
        }
      } else if (event.key === "Escape") {
        setIsOpen(false);
      }
      onKeyDown?.(event);
    };

    const displayValue = isOpen ? query : selectedItem ? getItemLabel(selectedItem) : "";

    return (
      <div className="relative w-full">
        <input
          ref={ref}
          value={displayValue}
          disabled={disabled}
          onMouseDown={(event) => {
            if (!disabled) {
              setQuery("");
              setIsOpen(true);
            }
            onMouseDown?.(event);
          }}
          onChange={(event) => {
            if (!isOpen) {
              // When the combobox opens via typing, event.target.value contains
              // the previously-displayed selected-item label plus the new
              // keystrokes. Strip the label so the query starts fresh.
              const prevDisplay = selectedItem ? getItemLabel(selectedItem) : "";
              const newInput = event.target.value.startsWith(prevDisplay)
                ? event.target.value.slice(prevDisplay.length)
                : event.target.value;
              setQuery(newInput);
            } else {
              setQuery(event.target.value);
            }
            setIsOpen(true);
            onChange?.(event);
          }}
          onFocus={(event) => {
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setIsOpen(false);
            onBlur?.(event);
          }}
          onKeyDown={handleKeyDown}
          className={cn(
            "h-11 w-full truncate rounded-lg border border-border px-4 text-sm text-foreground shadow-sm focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:bg-muted",
            showClear && selectedItem != null && "pr-12 lg:pr-10", className, // room for the clear button (#232)
          )}
          aria-controls={listboxId}
          aria-expanded={isOpen}
          aria-activedescendant={isOpen && filteredItems.length > 0 ? optionId(listboxId, highlightedIndex) : undefined}
          aria-autocomplete="list"
          role="combobox"
          {...props}
        />
        {showClear && selectedItem != null && (
          <button
            type="button"
            tabIndex={-1}
            className="absolute right-0.5 top-1/2 flex size-11 -translate-y-1/2 lg:right-1 lg:size-9 items-center justify-center rounded-md text-lg text-muted-foreground hover:text-foreground"
            onClick={() => {
              // Clear the selection by selecting the first item (which should be the empty option if available)
              if (filteredItems.length > 0) {
                selectItem(filteredItems[0]);
              } else if (items.length > 0) {
                selectItem(items[0]);
              }
              setIsOpen(false);
            }}
            aria-label="Clear selection"
          >
            ×
          </button>
        )}
      </div>
    );
  },
);
ComboboxInput.displayName = "ComboboxInput";

type ComboboxContentProps = React.HTMLAttributes<HTMLDivElement>;

export function ComboboxContent({ className, children, ...props }: ComboboxContentProps) {
  const { isOpen, disabled } = useComboboxContext<unknown>();

  if (!isOpen || disabled) {
    return null;
  }

  return (
    <div
      // The list scrolls, not this box: axe accepts a scrolling listbox owned by a combobox.
      className={cn(
        "absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-lg border border-border bg-card shadow-lg",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

type ComboboxEmptyProps = React.HTMLAttributes<HTMLDivElement>;

export function ComboboxEmpty({ className, children, ...props }: ComboboxEmptyProps) {
  const { filteredItems } = useComboboxContext<unknown>();
  if (filteredItems.length > 0) {
    return null;
  }
  return (
    <div className={cn("px-4 py-3 text-sm text-muted-foreground", className)} {...props}>
      {children}
    </div>
  );
}

type ComboboxListProps<T> = {
  children: (item: T, index: number) => React.ReactNode;
};

export function ComboboxList<T>({ children }: ComboboxListProps<T>) {
  const { filteredItems, listboxId } = useComboboxContext<T>();
  return (
    // tabIndex -1: Chrome makes scroll containers with no focusable children tabbable, so Tab
    // from the input would land here, close the list and drop focus. Options are picked via the input.
    <ul role="listbox" id={listboxId} tabIndex={-1} className="max-h-60 overflow-y-auto">
      {filteredItems.map((item, index) => (
        <React.Fragment key={`${index}-${String(item)}`}>
          {children(item, index)}
        </React.Fragment>
      ))}
    </ul>
  );
}

type ComboboxItemProps<T> = Omit<React.LiHTMLAttributes<HTMLLIElement>, "value"> & {
  value: T;
};

/** Option ids, so the input can point at the highlighted one (aria-activedescendant). */
const optionId = (listboxId: string, index: number) => `${listboxId}-option-${index}`;

// The option itself is the interactive element (#182): no button nested in
// role="option". It is picked with the mouse or via the input's keyboard handling.
export function ComboboxItem<T>({ value, className, children, ...props }: ComboboxItemProps<T>) {
  const { filteredItems, highlightedIndex, setHighlightedIndex, selectItem, selectedItem, getItemLabel, listboxId } =
    useComboboxContext<T>();

  const index = filteredItems.findIndex((item) => item === value);
  const isHighlighted = index === highlightedIndex;
  const isSelected = selectedItem === value;

  return (
    <li
      role="option"
      id={optionId(listboxId, index)}
      aria-selected={isSelected}
      className={cn(
        "flex w-full cursor-pointer items-center justify-between px-4 py-2 text-left text-sm transition",
        isHighlighted ? "bg-muted text-foreground" : "text-muted-foreground",
        isSelected ? "font-semibold" : "",
        className,
      )}
      onMouseEnter={() => setHighlightedIndex(index)}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => selectItem(value)}
      {...props}
    >
      {children ?? getItemLabel(value)}
      {isSelected ? <span className="text-xs text-muted-foreground">Selected</span> : null}
    </li>
  );
}
