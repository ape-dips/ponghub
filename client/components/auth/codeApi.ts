import { API_BASE_URL } from "@/lib/config";
import { readErrorMessage } from "@/lib/responseError";

/**
 * Trades the shared access code for a token (POST /backend/auth/login). The
 * token writes in the legacy league only (#263, #267). Throws an Error with
 * the server's reason, for the dialog to show.
 */
export async function requestCodeToken(code: string): Promise<string> {
  const trimmed = code.trim();
  if (!trimmed) throw new Error("Enter the access code");
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: trimmed }),
  });
  if (!response.ok) throw new Error(await readErrorMessage(response, "Unable to verify code"));
  const payload = (await response.json().catch(() => null)) as { token?: unknown } | null;
  if (typeof payload?.token !== "string" || !payload.token) throw new Error("Received an invalid response from the server");
  return payload.token;
}
