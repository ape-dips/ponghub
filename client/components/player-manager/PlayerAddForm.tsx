"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type PlayerAddFormProps = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  isAdding: boolean;
};

export default function PlayerAddForm({ value, onChange, onSubmit, isAdding }: PlayerAddFormProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:gap-4"
    >
      <div className="flex-1">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-muted-foreground">Add a new player</span>
          <Input
            type="text"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Player name"
          />
        </label>
      </div>
      <Button type="submit" disabled={isAdding}>
        {isAdding ? "Adding…" : "Add player"}
      </Button>
    </form>
  );
}
