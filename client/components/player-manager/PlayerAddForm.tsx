"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type PlayerAddFormProps = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  isAdding: boolean;
};

/** One row: the name field and its button, no card around them. */
export default function PlayerAddForm({ value, onChange, onSubmit, isAdding }: PlayerAddFormProps) {
  return (
    <form onSubmit={onSubmit} className="flex gap-2">
      <label className="min-w-0 flex-1">
        <span className="sr-only">Add a new player</span>
        <Input
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="New player name…"
          className="h-12 px-3 lg:h-11"
        />
      </label>
      {/* Not disabled while adding: a disabled button drops the keyboard focus (#298). */}
      <Button type="submit" className="h-12 shrink-0 lg:h-11" aria-busy={isAdding}>
        {isAdding ? "Adding…" : "Add player"}
      </Button>
    </form>
  );
}
