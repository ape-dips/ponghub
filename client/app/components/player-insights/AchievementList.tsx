"use client";

import type { ReactNode } from "react";
import type { PlayerAchievement } from "@/lib/achievements";
import { dateFormatter } from "@/app/components/player-insights/formatters";

type AchievementListProps = {
  achievements: PlayerAchievement[];
};

const achievementIcons: Record<string, ReactNode> = {
  "paddle-slapper": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="3" y="3" width="6" height="6" fill="#22c55e" />
      <rect x="4" y="4" width="4" height="4" fill="#bbf7d0" />
      <rect x="9" y="6" width="4" height="2" fill="#f97316" />
      <rect x="10" y="8" width="2" height="2" fill="#ea580c" />
    </svg>
  ),
  "edge-lord": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="2" y="2" width="12" height="12" fill="#1e293b" />
      <rect x="2" y="2" width="12" height="2" fill="#facc15" />
      <rect x="2" y="12" width="12" height="2" fill="#facc15" />
      <rect x="2" y="4" width="2" height="8" fill="#facc15" />
      <rect x="12" y="4" width="2" height="8" fill="#facc15" />
      <rect x="6" y="6" width="4" height="4" fill="#38bdf8" />
    </svg>
  ),
  "deuce-goose": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="3" y="3" width="10" height="10" fill="#1d4ed8" />
      <rect x="4" y="4" width="2" height="4" fill="#bfdbfe" />
      <rect x="10" y="8" width="2" height="4" fill="#bfdbfe" />
      <rect x="6" y="6" width="4" height="4" fill="#f8fafc" />
    </svg>
  ),
  "hot-streak": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="4" y="9" width="8" height="4" fill="#f97316" />
      <rect x="5" y="5" width="2" height="4" fill="#facc15" />
      <rect x="7" y="3" width="2" height="6" fill="#f59e0b" />
      <rect x="9" y="6" width="2" height="3" fill="#fb923c" />
      <rect x="6" y="8" width="4" height="3" fill="#fed7aa" />
    </svg>
  ),
  "revenge-smash": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="3" y="5" width="6" height="6" fill="#f87171" />
      <rect x="4" y="6" width="4" height="4" fill="#fee2e2" />
      <rect x="9" y="4" width="3" height="3" fill="#1f2937" />
      <rect x="11" y="6" width="2" height="6" fill="#facc15" />
      <rect x="8" y="9" width="3" height="3" fill="#f97316" />
    </svg>
  ),
  "night-pong": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#020617" />
      <rect x="2" y="2" width="12" height="12" fill="#0f172a" />
      <rect x="4" y="4" width="2" height="2" fill="#38bdf8" />
      <rect x="10" y="6" width="2" height="2" fill="#38bdf8" />
      <rect x="6" y="8" width="4" height="4" fill="#f8fafc" />
      <rect x="3" y="11" width="10" height="1" fill="#1d4ed8" />
    </svg>
  ),
  "century-club": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="2" y="4" width="12" height="8" fill="#334155" />
      <rect x="3" y="5" width="3" height="6" fill="#22c55e" />
      <rect x="6" y="5" width="7" height="6" fill="#475569" />
      <rect x="7" y="6" width="5" height="1" fill="#bae6fd" />
      <rect x="7" y="8" width="5" height="1" fill="#bae6fd" />
      <rect x="7" y="10" width="5" height="1" fill="#bae6fd" />
    </svg>
  ),
  "match-maker": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="3" y="3" width="4" height="4" fill="#f472b6" />
      <rect x="9" y="9" width="4" height="4" fill="#60a5fa" />
      <rect x="3" y="9" width="4" height="4" fill="#f97316" />
      <rect x="9" y="3" width="4" height="4" fill="#22c55e" />
      <rect x="6" y="6" width="4" height="4" fill="#facc15" />
    </svg>
  ),
  "streak-breaker": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="2" y="8" width="12" height="2" fill="#f97316" />
      <rect x="2" y="5" width="3" height="2" fill="#f97316" />
      <rect x="11" y="11" width="3" height="2" fill="#f97316" />
      <rect x="6" y="3" width="4" height="2" fill="#22d3ee" />
      <rect x="6" y="11" width="4" height="2" fill="#22d3ee" />
    </svg>
  ),
  "trophy-hoarder": (
    <svg viewBox="0 0 16 16" className="h-12 w-12" shapeRendering="crispEdges">
      <rect width="16" height="16" fill="#0f172a" />
      <rect x="4" y="3" width="8" height="7" fill="#facc15" />
      <rect x="5" y="4" width="6" height="5" fill="#fde68a" />
      <rect x="6" y="10" width="4" height="2" fill="#facc15" />
      <rect x="5" y="12" width="6" height="2" fill="#c2410c" />
      <rect x="6" y="14" width="4" height="1" fill="#92400e" />
    </svg>
  ),
};

function AchievementIcon({ id }: { id: string }) {
  const icon = achievementIcons[id];
  return (
    <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-100 shadow-inner">
      {icon ?? (
        <svg viewBox="0 0 16 16" className="h-10 w-10" shapeRendering="crispEdges">
          <rect width="16" height="16" fill="#0f172a" />
          <rect x="5" y="5" width="6" height="6" fill="#38bdf8" />
          <rect x="6" y="6" width="4" height="4" fill="#e0f2fe" />
        </svg>
      )}
    </div>
  );
}

export default function AchievementList({ achievements }: AchievementListProps) {
  if (achievements.length === 0) {
    return <p className="text-sm text-zinc-600">No achievements tracked yet.</p>;
  }

  const visibleAchievements = achievements
    .filter((achievement) => achievement.unlocked)
    .sort((a, b) => {
      const aUnlockedAt = a.unlockedAt ? new Date(a.unlockedAt).getTime() : 0;
      const bUnlockedAt = b.unlockedAt ? new Date(b.unlockedAt).getTime() : 0;
      return bUnlockedAt - aUnlockedAt;
    });

  if (visibleAchievements.length === 0) {
    return (
      <p className="text-sm text-zinc-600">
        No badges earned yet. Locked achievements stay hidden until you snag one.
      </p>
    );
  }

  return (
    <div className="grid gap-4">
      {visibleAchievements.map((achievement) => {
        const progressTarget = achievement.progressTarget;
        const rawProgressCurrent = achievement.progressCurrent ?? 0;
        const progressCurrent = typeof progressTarget === "number"
          ? Math.min(rawProgressCurrent, progressTarget)
          : rawProgressCurrent;
        const showProgress =
          typeof progressTarget === "number" || (rawProgressCurrent > 0 && !Number.isNaN(rawProgressCurrent));
        const progressLabel = typeof progressTarget === "number" ? "Progress" : "Times achieved";
        const unlockedOn = achievement.unlockedAt
          ? dateFormatter.format(new Date(achievement.unlockedAt))
          : null;

        return (
          <article
            key={achievement.id}
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm transition"
          >
            <div className="flex items-start gap-4">
              <AchievementIcon id={achievement.id} />
              <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-[0.3em] text-emerald-600">
                    Unlocked
                  </p>
                  <h4 className="text-lg font-semibold text-zinc-900">{achievement.name}</h4>
                  <p className="text-sm text-zinc-600">{achievement.description}</p>
                  {showProgress && (
                    <p className="text-xs text-zinc-500">
                      {progressLabel}: {progressCurrent}
                      {typeof progressTarget === "number" ? `/${progressTarget}` : ""}
                    </p>
                  )}
                </div>
                {unlockedOn ? (
                  <p className="text-xs font-medium text-zinc-500">Unlocked {unlockedOn}</p>
                ) : null}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
