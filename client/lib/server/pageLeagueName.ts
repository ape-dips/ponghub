import "server-only";

import { notFound } from "next/navigation";
import { GroupRegistry } from "@/lib/server/groupRegistry";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";

/** A league page's league with its display name (#326), for headings such as "<League> settings". 404 as pageLeague(). */
export async function pageLeagueWithName(params: PageParams): Promise<{ id: string; name: string }> {
  const group = await pageLeague(params);
  const record = await new GroupRegistry().findById(group.id);
  if (!record) notFound();
  return { id: record.id, name: record.name };
}

/**
 * The league's name for a page on a league's own URL (`/league/<id>/...`, #425), or null at the
 * old URLs, which don't name their league. The page's heading and `<title>` take it. 404 as pageLeague().
 */
export async function pageLeagueNameOrNull(params: PageParams): Promise<string | null> {
  if ((await params)?.league === undefined) return null;
  return (await pageLeagueWithName(params)).name;
}
