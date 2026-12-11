import type { Metadata } from "next";
import { VoiceRecorder } from "@/components/voice/VoiceRecorder";
import { getServices } from "@/lib/server/services/factory";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Record by Voice | PongHub",
};

/** The wall tablet by the table: full screen, no site header or nav (AppShell leaves them out here). */
export default async function VoicePage() {
  const { playerService, seasonsService } = await getServices();
  const [players, season] = await Promise.all([playerService.listPlayers(), seasonsService.getActiveSeason()]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col items-center gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="font-display text-4xl uppercase tracking-wide text-foreground lg:text-6xl">Record by Voice</h1>
      <VoiceRecorder players={players} mmrConfig={season?.mmr} />
    </main>
  );
}
