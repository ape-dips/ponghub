import { NextResponse } from "next/server";
import { authEnabled, generateAuthToken, sharedSecretMatches } from "@/lib/server/auth";

export async function POST(request: Request) {
  if (!authEnabled()) {
    return NextResponse.json({ error: "Shared secret authentication is not configured" }, { status: 503 });
  }

  const payload = (await request.json().catch(() => ({}))) as { code?: string };
  const rawCode = payload.code;
  if (typeof rawCode !== "string" || !rawCode.trim()) {
    return NextResponse.json({ error: "Missing code" }, { status: 400 });
  }

  const candidate = rawCode.trim();
  if (!sharedSecretMatches(candidate)) {
    return NextResponse.json({ error: "Invalid code" }, { status: 401 });
  }

  const token = generateAuthToken();
  return NextResponse.json({ token });
}
