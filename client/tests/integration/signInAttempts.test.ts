import { describe, expect, it, vi } from "vitest";
import { NORA, browser } from "./harness/accounts";

// Sign-in attempt limits: 10 wrong passwords for one email, or 10 wrong
// attempts from one IP, block it for 15 minutes from the first one. A correct
// sign-in clears the count.

const wrong = async (times: number, { email = NORA.email, ip = "203.0.113.20" } = {}) => {
  for (let i = 0; i < times; i++) {
    expect((await browser({ ip }).signIn(email, `wrong-${i}`)).status).toBe(401);
  }
};

describe("sign-in attempt limits", () => {
  it("blocks an email after 10 wrong passwords from anywhere, even the right one, and says how long", async () => {
    // Frozen, so the hashing time doesn't eat into the window being checked.
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    await browser().signUp();
    for (let i = 0; i < 10; i++) await wrong(1, { ip: `198.51.100.${i}` });

    const blocked = await browser({ ip: "192.0.2.99" }).signIn();
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: "Too many wrong attempts. Try again in 15 minutes." });
    expect(blocked.headers.get("Retry-After")).toBe("900");
    expect(blocked.headers.get("set-cookie")).toBeNull();
  });

  it("only blocks that email", async () => {
    await browser().signUp();
    await browser().signUp({ email: "henrik@nordlys.test", name: "Henrik" });
    for (let i = 0; i < 10; i++) await wrong(1, { ip: `198.51.100.${i}` });

    expect((await browser({ ip: "192.0.2.99" }).signIn("henrik@nordlys.test")).status).toBe(200);
  });

  it("blocks an IP after 10 wrong attempts, whichever emails it tries", async () => {
    await browser().signUp();
    for (let i = 0; i < 10; i++) await wrong(1, { email: `guess${i}@nordlys.test`, ip: "203.0.113.66" });

    expect((await browser({ ip: "203.0.113.66" }).signIn()).status).toBe(429);
    expect((await browser({ ip: "203.0.113.67" }).signIn()).status).toBe(200);
  });

  it("lets the email try again 15 minutes after its first wrong password", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T12:00:00Z"), toFake: ["Date"] });
    await browser().signUp();
    for (let i = 0; i < 10; i++) await wrong(1, { ip: `198.51.100.${i}` });
    expect((await browser({ ip: "192.0.2.99" }).signIn()).status).toBe(429);

    vi.setSystemTime(new Date("2026-12-10T12:15:00Z"));
    expect((await browser({ ip: "192.0.2.99" }).signIn()).status).toBe(200);
  });

  it("clears an email's count on a correct sign-in", async () => {
    await browser().signUp();
    for (let i = 0; i < 9; i++) await wrong(1, { ip: `198.51.100.${i}` });
    expect((await browser({ ip: "192.0.2.99" }).signIn()).status).toBe(200);
    for (let i = 0; i < 9; i++) await wrong(1, { ip: `198.51.100.${i}` });
    expect((await browser({ ip: "192.0.2.99" }).signIn()).status).toBe(200);
  });
});
