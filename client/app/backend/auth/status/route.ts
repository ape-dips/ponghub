import { NextResponse } from "next/server";
import { authEnabled } from "@/lib/server/auth";
import { applyNoStore } from "@/lib/server/http";

export async function GET() {
  return applyNoStore(NextResponse.json({ enabled: authEnabled() }));
}
