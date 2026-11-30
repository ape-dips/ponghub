import { expect, type APIRequestContext, type Page } from "@playwright/test";

// Thin HTTP helpers shared by global setup and fixtures. e2e tests create the
// data they assert on through the API, never by relying on the seed.

export const AUTH_STORAGE_KEY = "ponghub:auth-token";

export type ApiPlayer = { id: number; name: string };
export type ApiMatch = { id: number };

export const login = async (request: APIRequestContext): Promise<string> => {
  const secret = process.env.PONGHUB_SHARED_SECRET?.trim();
  if (!secret) throw new Error("PONGHUB_SHARED_SECRET is not set (playwright.config.ts sets a local default).");
  const response = await request.post("/backend/auth/login", { data: { code: secret } });
  if (!response.ok()) throw new Error(`Login failed (${response.status()}): ${await response.text()}`);
  const { token } = (await response.json()) as { token?: string };
  if (!token) throw new Error("Login response had no token.");
  return token;
};

export const authHeaders = (token: string) => ({ "X-Ponghub-Token": token });

/** Logs the browser in by putting the token where the app keeps it. */
export const loginPage = async (page: Page, token: string) => {
  await page.addInitScript(
    ([key, value]: [string, string]) => window.localStorage.setItem(key, value),
    [AUTH_STORAGE_KEY, token] as [string, string],
  );
};

export const listPlayers = async (request: APIRequestContext): Promise<ApiPlayer[]> => {
  const response = await request.get("/backend/players");
  await expect(response).toBeOK();
  return (await response.json()) as ApiPlayer[];
};

export const listMatches = async (request: APIRequestContext): Promise<ApiMatch[]> => {
  const response = await request.get("/backend/matches");
  await expect(response).toBeOK();
  return (await response.json()) as ApiMatch[];
};

export const createPlayer = async (request: APIRequestContext, token: string, name: string) => {
  const response = await request.post("/backend/players", { headers: authHeaders(token), data: { name } });
  await expect(response).toBeOK();
  return (await response.json()) as ApiPlayer;
};

type RecordMatch = { winner: ApiPlayer; loser: ApiPlayer; scores?: [number, number] };

/**
 * Records a match and confirms it was stored.
 *
 * WORKAROUND #140: storage is read-modify-write, so two workers recording at
 * the same moment can drop one match. Until #140 is fixed, re-record a lost
 * match once. Remove the retry when #140's KNOWN BUG test is green.
 */
export const recordMatch = async (
  request: APIRequestContext,
  token: string,
  { winner, loser, scores = [11, 7] }: RecordMatch,
): Promise<ApiMatch> => {
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await request.post("/backend/matches", {
      headers: authHeaders(token),
      data: { playerOneId: winner.id, playerTwoId: loser.id, winnerId: winner.id, scores },
    });
    await expect(response).toBeOK();
    const match = (await response.json()) as ApiMatch;
    if ((await listMatches(request)).some((m) => m.id === match.id)) return match;
  }
  throw new Error("Match was lost twice in a row: see #140.");
};
