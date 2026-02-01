"use client";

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
      className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:gap-4"
    >
      <div className="flex-1">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-zinc-700">Add a new player</span>
          <input
            type="text"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Player name"
            className="h-11 rounded-lg border border-zinc-300 px-4 text-base text-zinc-900 shadow-sm focus:border-zinc-900 focus:outline-none"
          />
        </label>
      </div>
      <button
        type="submit"
        className="inline-flex items-center justify-center rounded-full bg-zinc-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
        disabled={isAdding}
      >
        {isAdding ? "Adding…" : "Add player"}
      </button>
    </form>
  );
}
