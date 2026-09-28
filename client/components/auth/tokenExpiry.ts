/**
 * Reads the `exp` claim (seconds since epoch) from a session token without
 * verifying the signature. The server still validates every write; this only
 * lets the client drop tokens it already knows are stale.
 */
export function getTokenExpiry(token: string): number | null {
  const [payloadPart] = token.split(".");
  if (!payloadPart) {
    return null;
  }
  try {
    const base64 = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "===".slice((base64.length + 3) % 4);
    const decoded = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof decoded.exp === "number" ? decoded.exp : null;
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string, nowMs: number = Date.now()): boolean {
  const exp = getTokenExpiry(token);
  return exp === null || exp * 1000 <= nowMs;
}
