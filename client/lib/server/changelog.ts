import "server-only";

import { readFileSync } from "node:fs";
import type { ChangelogEntry } from "@/lib/changelog";

/**
 * The What's New entries, newest first. Built into the app from the git
 * history (next.config.ts), unless PONGHUB_CHANGELOG_FILE names a JSON file of
 * entries: the e2e and visual servers point it at a fixed list, so their
 * results don't change with every merge.
 */
export function loadChangelog(): ChangelogEntry[] {
  const file = process.env.PONGHUB_CHANGELOG_FILE;
  try {
    const parsed: unknown = JSON.parse((file ? readFileSync(file, "utf8") : process.env.PONGHUB_CHANGELOG) || "[]");
    return Array.isArray(parsed) ? (parsed as ChangelogEntry[]) : [];
  } catch {
    return [];
  }
}
