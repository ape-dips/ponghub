import { test as base, expect } from "@playwright/test";
import { listPlayers, login, loginPage, recordMatch, type ApiMatch, type ApiPlayer } from "./api";
import { loadRivalry, type Rivalry } from "./rivalry";
import { PLAYERS_PER_WORKER, workerPlayerName } from "./global-setup";

type Fixtures = {
  /** Auth token for API writes. */
  token: string;
  /** Opens pages logged in. Use it before page.goto(). */
  loggedIn: () => Promise<void>;
  /** This worker's own players: no other test running at the same time uses them. */
  players: ApiPlayer[];
  /** Records a match between this worker's players and confirms it was stored. */
  /** The fixed league with a known history (see rivalry.ts): read-only, shared by all workers. */
  rivalry: Rivalry;
  record: (winner: ApiPlayer, loser: ApiPlayer, scores?: [number, number]) => Promise<ApiMatch>;
};

/**
 * Use this `test` in every e2e spec instead of `@playwright/test`'s.
 *
 * Tests get their own players, so they can assert exact names, records and
 * ratings no matter which other tests run alongside them or what the seed holds.
 * Anything that changes global state (seasons, settings) belongs in a
 * `*.serial.spec.ts` file, which runs alone after the parallel specs.
 */
export const test = base.extend<Fixtures>({
  token: async ({ request }, provide) => {
    await provide(await login(request));
  },
  loggedIn: async ({ page, token }, provide) => {
    await provide(() => loginPage(page, token));
  },
  players: async ({ request }, provide, testInfo) => {
    const all = await listPlayers(request);
    const mine = Array.from({ length: PLAYERS_PER_WORKER }, (_, slot) => {
      const name = workerPlayerName(testInfo.parallelIndex, slot);
      const player = all.find((p) => p.name === name);
      if (!player) throw new Error(`Missing e2e player "${name}": global setup didn't run?`);
      return player;
    });
    await provide(mine);
  },
  rivalry: async ({ request }, provide) => {
    await provide(await loadRivalry(request));
  },
  record: async ({ request, token }, provide) => {
    await provide((winner, loser, scores) => recordMatch(request, token, { winner, loser, scores }));
  },
});

export { expect };
