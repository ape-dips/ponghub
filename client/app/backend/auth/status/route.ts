import { NextResponse } from "next/server";
import { authEnabled } from "@/lib/server/auth";

export async function GET() {
  return NextResponse.json({ enabled: authEnabled() });
}
