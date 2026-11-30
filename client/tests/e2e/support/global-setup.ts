import { request as playwrightRequest, type FullConfig } from "@playwright/test";
import { prepareRivalry } from "./rivalry";
import { createPlayer, listPlayers, login } from "./api";

// Players are created here, one at a time, rather than inside tests: player
// writes aren't atomic yet (#140), so parallel creation could lose players.
// Each Playwright worker gets its own players (see fixtures.ts), and names are
// stable so repeated local runs reuse them instead of piling up new ones.

export const PLAYERS_PER_WORKER = 6;
const LETTERS = ["Alfa", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot"];

export const workerPlayerName = (worker: number, slot: number) => `E2E w${worker} ${LETTERS[slot]}`;

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  const request = await playwrightRequest.newContext({ baseURL });
  try {
    const token = await login(request);
    const existing = new Set((await listPlayers(request)).map((p) => p.name));
    for (let worker = 0; worker < config.workers; worker++) {
      for (let slot = 0; slot < PLAYERS_PER_WORKER; slot++) {
        const name = workerPlayerName(worker, slot);
        if (!existing.has(name)) await createPlayer(request, token, name);
      }
    }
    await prepareRivalry(request, token);
  } finally {
    await request.dispose();
  }
}
