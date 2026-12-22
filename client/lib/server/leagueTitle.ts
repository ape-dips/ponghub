import "server-only";

import type { Metadata } from "next";
import { leaguePageTitle } from "@/lib/leagueTitle";
import { pageLeagueWithName } from "@/lib/server/pageLeagueName";
import type { PageParams } from "@/lib/server/pageLeague";

/** `generateMetadata` for a league's page (#425): "<League> <Page> | PongHub". 404 as pageLeague(). */
export const leagueTitle =
  (page: string) =>
  async ({ params }: { params: NonNullable<PageParams> }): Promise<Metadata> => ({
    title: leaguePageTitle(page, (await pageLeagueWithName(params)).name),
  });
