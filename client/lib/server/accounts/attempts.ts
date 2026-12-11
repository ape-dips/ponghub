import "server-only";

import { AccountStorage } from "@/lib/server/accounts/storage";
import { LOGIN_FAILURE_WINDOW_MS, LoginAttempts, MAX_LOGIN_FAILURES } from "@/lib/server/services/loginAttempts";

// Sign-in attempt limits (#257). Wrong passwords count twice: against the IP
// (the same counter as wrong shared codes) and against the email, so neither
// guessing many passwords for one account from many IPs nor many accounts from
// one IP gets far. Each blocks for the window that started with its first
// wrong attempt; a correct sign-in clears both.

export class SignInAttempts {
  constructor(
    private readonly ips = new LoginAttempts(),
    private readonly accounts = new AccountStorage(),
  ) {}

  /** Milliseconds until this IP and email may try again, or 0 when they may try now. */
  async blockedFor(ip: string, email: string): Promise<number> {
    const [ipWait, { count, msLeft }] = await Promise.all([this.ips.blockedFor(ip), this.accounts.signInFailures(email)]);
    const emailWait = count >= MAX_LOGIN_FAILURES ? Math.max(msLeft, 1) : 0;
    return Math.max(ipWait, emailWait);
  }

  async failed(ip: string, email: string): Promise<void> {
    await Promise.all([this.ips.failed(ip), this.accounts.recordSignInFailure(email, LOGIN_FAILURE_WINDOW_MS)]);
  }

  async succeeded(ip: string, email: string): Promise<void> {
    await Promise.all([this.ips.succeeded(ip), this.accounts.clearSignInFailures(email)]);
  }
}
