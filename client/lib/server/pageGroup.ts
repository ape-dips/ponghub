import "server-only";

import { notFound } from "next/navigation";
import { isFeatureEnabled } from "@/lib/featureToggles";
import { NotFoundError } from "@/lib/server/errors";
import { LEGACY_GROUP, type GroupRef } from "@/lib/server/groups";
import { groupBySlug } from "@/lib/server/routes/groupScope";

// The league pages per group (#266), mirroring the routes' scopes (#265). Each
// page has one implementation, at its old URL. app/group/[group]/... re-exports
// it, so there `params` carries the group's slug:
// - no `group` param (the old URLs): the legacy league, exactly as before groups;
// - `group` with the accounts toggle off: 404, so production has no group pages;
// - `group` = "office": the legacy league; any other known slug: that group;
//   an unknown slug: 404.

export type PageParams = Promise<Record<string, string | string[] | undefined>> | undefined;

/** The group a page shows, from its route params. Calls notFound() for an unknown slug or with the toggle off. */
export async function pageGroup(params: PageParams): Promise<GroupRef> {
  const slug = (await params)?.group;
  if (slug === undefined) return LEGACY_GROUP;
  if (!isFeatureEnabled("accounts") || typeof slug !== "string") notFound();
  try {
    return await groupBySlug(slug);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}
