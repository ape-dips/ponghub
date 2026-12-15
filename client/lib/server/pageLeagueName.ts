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
