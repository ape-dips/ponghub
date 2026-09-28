import { describe, expect, it } from "vitest";
import { getTokenExpiry, isTokenExpired } from "@/components/auth/tokenExpiry";

const encode = (payload: unknown) =>
  Buffer.from(JSON.stringify(payload)).toString("base64url");

describe("tokenExpiry", () => {
  it("reads the exp claim from the token payload", () => {
    expect(getTokenExpiry(`${encode({ type: "session", exp: 1_900_000_000 })}.sig`)).toBe(1_900_000_000);
  });

  it("returns null for malformed tokens", () => {
    expect(getTokenExpiry("")).toBeNull();
    expect(getTokenExpiry("not-base64!.sig")).toBeNull();
    expect(getTokenExpiry(`${encode({ type: "session" })}.sig`)).toBeNull();
  });

  it("treats tokens past their exp as expired", () => {
    const token = `${encode({ type: "session", exp: 1_000 })}.sig`;
    expect(isTokenExpired(token, 999_000)).toBe(false);
    expect(isTokenExpired(token, 1_000_000)).toBe(true);
  });

  it("treats unreadable tokens as expired", () => {
    expect(isTokenExpired("garbage")).toBe(true);
  });
});
