import "server-only";

import { NextResponse } from "next/server";
import { GoneError, HttpError, ServerError, TooManyRequestsError } from "@/lib/server/errors";

export function applyNoStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export function jsonNoStore(data: unknown, init?: ResponseInit): NextResponse {
  const response = NextResponse.json(data, init);
  return applyNoStore(response);
}

export function jsonError(message: string, status: number) {
  return jsonNoStore({ error: message }, { status });
}

export function handleApiError(error: unknown) {
  if (error instanceof TooManyRequestsError) {
    const response = jsonError(error.message, error.status);
    response.headers.set("Retry-After", String(error.retryAfterSeconds));
    return response;
  }
  if (error instanceof GoneError) {
    return jsonNoStore({ error: error.message, league: error.league }, { status: error.status });
  }
  if (error instanceof HttpError) {
    return jsonError(error.message, error.status);
  }

  const message = error instanceof Error ? error.message : "Unexpected error";
  const serverError = new ServerError(message);
  return jsonError(serverError.message, serverError.status);
}
