import "server-only";

import { UpstashRedisClient, type RedisClient } from "@/lib/server/redis-client";
import { envKey } from "@/lib/server/storage";
import { LOGIN_FAILURE_WINDOW_MS, MAX_LOGIN_FAILURES } from "@/lib/server/services/loginAttempts";

// Attempt limits for invite codes (#262), the same fixed-window counters as
// wrong sign-in codes (services/loginAttempts.ts): the first hit starts the
// window, and at the limit the caller waits until it ends. Sign-up and sign-in
// limits are Better Auth's (lib/server/accounts/betterAuth.ts, since #356).
//
//   invite-failures:ip:<ip>     wrong invite codes from an IP, at join or sign-up
//   invite-failures:user:<id>   wrong invite codes from an account, from any IP
//
// A right invite code clears nothing: one group's code must not buy more
// guesses at another's.

class WindowCounter {
  constructor(
    private readonly client: RedisClient,
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** Milliseconds until `key` may try again, or 0 when it may try now. */
  async blockedFor(key: string): Promise<number> {
    const { count, msLeft } = await this.client.readCounter(envKey(key));
    return count >= this.max ? Math.max(msLeft, 1) : 0;
  }

  async hit(key: string): Promise<void> {
    await this.client.countHit(envKey(key), this.windowMs);
  }
}

export class InviteAttempts {
  private readonly counter: WindowCounter;

  constructor(client: RedisClient = new UpstashRedisClient()) {
    this.counter = new WindowCounter(client, MAX_LOGIN_FAILURES, LOGIN_FAILURE_WINDOW_MS);
  }

  /** How long this IP (and account, when signed in) must wait before trying a code, or 0. */
  async blockedFor(ip: string, userId?: string): Promise<number> {
    const waits = await Promise.all([
      this.counter.blockedFor(`invite-failures:ip:${ip}`),
      userId ? this.counter.blockedFor(`invite-failures:user:${userId}`) : 0,
    ]);
    return Math.max(...waits);
  }

  async failed(ip: string, userId?: string): Promise<void> {
    await Promise.all([
      this.counter.hit(`invite-failures:ip:${ip}`),
      userId ? this.counter.hit(`invite-failures:user:${userId}`) : undefined,
    ]);
  }
}

