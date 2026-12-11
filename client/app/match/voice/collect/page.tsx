import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CollectSession } from "@/components/voice/collect/CollectSession";
import { getServices } from "@/lib/server/services/factory";
import { LEGACY_GROUP } from "@/lib/server/groups";
import { clipsDir } from "@/lib/server/voice/collectClip";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Collect Voice Clips | PongHub",
  robots: { index: false },
};

/**
 * Local only (PONGHUB_VOICE_CLIPS_DIR set, not on Vercel): people take turns
 * reading results, and every reading is saved for `pnpm voice:eval`.
 */
export default async function CollectPage() {
  if (!clipsDir()) notFound();
  const { playerService } = await getServices(LEGACY_GROUP);
  const names = playerService.listPlayers().map((player) => player.name);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col items-center gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="font-display text-4xl uppercase tracking-wide text-foreground lg:text-6xl">Collect Voice Clips</h1>
      <CollectSession names={names} />
    </main>
  );
}
