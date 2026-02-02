import { NextResponse } from "next/server";
import { authEnabled, generateAuthToken, sharedSecretMatches } from "@/lib/server/auth";
import { applyNoStore, jsonNoStore } from "@/lib/server/http";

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

  const candidate = rawCode.trim();
  if (!sharedSecretMatches(candidate)) {
    return jsonNoStore({ error: "Invalid code" }, { status: 401 });
  }

  const token = generateAuthToken();
  return applyNoStore(NextResponse.json({ token }));
}
