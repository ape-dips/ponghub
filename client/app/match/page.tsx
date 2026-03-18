import MatchResultForm from "./report/MatchResultForm";
import { createServices } from "@/lib/server/services/factory";

export const dynamic = "force-dynamic";
import type { MmrConfig } from "@/lib/types";

export default async function MatchPage() {
  const { playerService, seasonsService } = await createServices();
  const [players, season] = await Promise.all([
    playerService.listPlayers(),
    seasonsService.getActiveSeason(),
  ]);
  const mmrConfig: MmrConfig | undefined = season?.mmr;

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-12 px-6 py-16">
        <MatchResultForm players={players} mmrConfig={mmrConfig} />
      </main>
    </div>
  );
}
