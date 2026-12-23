import "server-only";

import { headers } from "next/headers";
import { accountsAvailable, currentUser } from "@/lib/server/accounts/session";
import { GroupService } from "@/lib/server/groupService";

/** A league the signed-in user is in, and the league player they play as. */
export type PageMembership = { leagueId: string; playerId?: number };

/**
 * The signed-in user's leagues, read by a page while it renders (#476), so the
 * HTML already has the right content and nothing jumps once the browser loads
 * the session. Route handlers get a Request; a server component gets the
 * request's headers from next/headers, and Better Auth reads its cookie from
 * those. Null when accounts are off, nobody is signed in or the session can't
 * be read: the page then shows what a visitor sees.
 */
export async function pageMemberships(): Promise<PageMembership[] | null> {
  if (!accountsAvailable()) return null;
  try {
    const user = await currentUser(new Request("http://ponghub.invalid/", { headers: await headers() }));
    if (!user) return null;
    const { memberships } = await new GroupService().sessionUser(user);
    return memberships.map(({ leagueId, playerId }) => ({ leagueId, ...(playerId === undefined ? {} : { playerId }) }));
  } catch (error) {
    console.error("Could not read the session for the page", error);
    return null;
  }
}
