import { NextResponse } from "next/server";
import { authEnabled, generateAuthToken, sharedSecretMatches } from "@/lib/server/auth";
import { applyNoStore, jsonNoStore } from "@/lib/server/http";
import { clientIp, LoginAttempts } from "@/lib/server/services/loginAttempts";

export async function POST(request: Request) {
  if (!authEnabled()) {
    return jsonNoStore(
      { error: "Shared secret authentication is not configured" },
      { status: 503 },
    );
  }

  const payload = (await request.json().catch(() => ({}))) as { code?: string };
  const rawCode = payload.code;
  if (typeof rawCode !== "string" || !rawCode.trim()) {
    return jsonNoStore({ error: "Missing code" }, { status: 400 });
  }

  // Checked before the code, so a blocked IP learns nothing from its guesses.
  const ip = clientIp(request);
  const attempts = new LoginAttempts();
  const waitMs = await attempts.blockedFor(ip);
  if (waitMs > 0) {
    const minutes = Math.ceil(waitMs / 60_000);
    const response = jsonNoStore(
      { error: `Too many wrong codes. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.` },
      { status: 429 },
    );
    response.headers.set("Retry-After", String(Math.ceil(waitMs / 1000)));
    return response;
  }

  const candidate = rawCode.trim();
  if (!sharedSecretMatches(candidate)) {
    await attempts.failed(ip);
    return jsonNoStore({ error: "Invalid code" }, { status: 401 });
  }

  await attempts.succeeded(ip);
  const token = generateAuthToken();
  return applyNoStore(NextResponse.json({ token }));
}
