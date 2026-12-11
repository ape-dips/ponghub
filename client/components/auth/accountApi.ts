import { API_BASE_URL } from "@/lib/config";
import { readErrorMessage } from "@/lib/responseError";

/** What the account routes show of a user. `email` is null for accounts made with GitHub (#268). */
export type AccountUser = { id: string; name: string; email: string | null };

/**
 * The browser side of the account routes. The session lives in an HttpOnly
 * cookie the server sets, so nothing here touches localStorage. Each call
 * resolves with the result or throws an Error carrying the server's reason,
 * for the "Could not …" toast (design rubric §6).
 */

const isUser = (value: unknown): value is AccountUser => {
  if (!value || typeof value !== "object") return false;
  const { id, name, email } = value as Record<string, unknown>;
  return typeof id === "string" && typeof name === "string" && (email === null || typeof email === "string");
};

/** The user from a `{ user }` body, or null when it holds none. */
export function readUser(body: unknown): AccountUser | null {
  const user = body && typeof body === "object" ? (body as { user?: unknown }).user : null;
  return isUser(user) ? user : null;
}

const post = (path: string, body?: unknown) =>
  fetch(`${API_BASE_URL}/auth/${path}`, {
    method: "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });

async function userFrom(response: Response, fallback: string): Promise<AccountUser> {
  if (!response.ok) throw new Error(await readErrorMessage(response, fallback));
  const user = readUser(await response.json().catch(() => null));
  if (!user) throw new Error("Received an invalid response from the server");
  return user;
}

/** Who this browser is signed in as, or null. A failed request counts as signed out. */
export async function fetchSession(): Promise<AccountUser | null> {
  const response = await fetch(`${API_BASE_URL}/auth/session`, { cache: "no-store" });
  if (!response.ok) return null;
  return readUser(await response.json().catch(() => null));
}

export async function signInWithEmail(email: string, password: string): Promise<AccountUser> {
  return userFrom(await post("signin", { email, password }), "Check your email and password");
}

/** A blank invite code is left out, so the account joins no group. */
export async function createAccount(name: string, email: string, password: string, inviteCode = ""): Promise<AccountUser> {
  const code = inviteCode.trim();
  const body = code ? { name, email, password, inviteCode: code } : { name, email, password };
  return userFrom(await post("signup", body), "Check the details and try again");
}

/** Ends this browser's session, or with `everywhere` every session the user has. */
export async function signOutOfAccount(everywhere = false): Promise<void> {
  const response = await post(everywhere ? "signout?everywhere=1" : "signout");
  if (!response.ok) throw new Error(await readErrorMessage(response, "Try again"));
}
