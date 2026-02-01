import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ error: "Achievements have been removed." }, { status: 410 });
}
