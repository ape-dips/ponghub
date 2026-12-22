import "server-only";

import type { Metadata } from "next";
import { leaguePageTitle } from "@/lib/leagueTitle";
import { pageLeagueWithName } from "@/lib/server/pageLeagueName";
import { pageLeague, type PageParams } from "@/lib/server/pageLeague";

/** `generateMetadata` for a league's page (#425): "<League> <Page> | PongHub". 404 as pageLeague(). */
export const leagueTitle =
  (page: string) =>
  async ({ params }: { params: NonNullable<PageParams> }): Promise<Metadata> => ({
    title: leaguePageTitle(page, (await pageLeagueWithName(params)).name),
  });

/**
 * `generateMetadata` for a league page whose title stays as it is (settings, the voice page): it only makes an
 * unknown league a 404 with the 404 page's title (#449). Next.js resolves a page's metadata before the layout
 * throws notFound(), and a `generateMetadata` in the league layout doesn't get there, so each page does it.
 */
export const plainLeagueTitle =
  (title: string) =>
  async ({ params }: { params: NonNullable<PageParams> }): Promise<Metadata> => {
    await pageLeague(params);
    return { title };
  };
