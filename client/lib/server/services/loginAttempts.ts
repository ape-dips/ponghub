import "server-only";

import { KvStorage } from "@/lib/server/storage";

// The login attempt limit (docs/how-it-works.md, "Who can change what"). Only
// wrong codes count: after MAX_FAILURES from one IP, that IP can't sign in,
// not even with the right code, until the window that started with its first
// wrong code ends. A correct sign-in clears the count, so an office sharing
// one IP doesn't pile up everyone's typos.

export const MAX_LOGIN_FAILURES = 10;
export const LOGIN_FAILURE_WINDOW_MS = 15 * 60 * 1000;

/** The visitor's IP. Vercel sets x-real-ip and x-forwarded-for itself, so clients can't spoof them there. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return request.headers.get("x-real-ip")?.trim() || forwarded || "unknown";
}

export class LoginAttempts {
  constructor(private readonly storage = new KvStorage()) {}

  /** Milliseconds until `ip` may try again, or 0 when it may try now. */
  async blockedFor(ip: string): Promise<number> {
    const { count, msLeft } = await this.storage.loginFailures(ip);
    return count >= MAX_LOGIN_FAILURES ? Math.max(msLeft, 1) : 0;
  }

  async failed(ip: string): Promise<void> {
    await this.storage.recordLoginFailure(ip, LOGIN_FAILURE_WINDOW_MS);
  }

  async succeeded(ip: string): Promise<void> {
    await this.storage.clearLoginFailures(ip);
  }
}
