import "server-only";

import { NextResponse } from "next/server";
import { HttpError, ServerError } from "@/lib/server/errors";

export function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export function handleApiError(error: unknown) {
  if (error instanceof HttpError) {
    return jsonError(error.message, error.status);
  }

  const message = error instanceof Error ? error.message : "Unexpected error";
  const serverError = new ServerError(message);
  return jsonError(serverError.message, serverError.status);
}
