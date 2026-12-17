import { afterEach, describe, expect, it, vi } from "vitest";
import { databaseUrl, extractEnvValue } from "@/lib/env";

describe("extractEnvValue", () => {
  it("reads quoted secrets with special characters", () => {
    // A made-up value with every awkward character: ^ # $ * and mixed case.
    const content = "PONGHUB_SHARED_SECRET='x^Ab^#C1defg2$H34^Ij567KlMn8OpQr$St9u0*vWx1YzA2bC3dE4f'";
    const value = extractEnvValue(content, "PONGHUB_SHARED_SECRET");
    expect(value).toBe("x^Ab^#C1defg2$H34^Ij567KlMn8OpQr$St9u0*vWx1YzA2bC3dE4f");
  });

  it("preserves # symbols inside quotes", () => {
    const content = "PONGHUB_SHARED_SECRET=\"abc#def#ghi\"";
    const value = extractEnvValue(content, "PONGHUB_SHARED_SECRET");
    expect(value).toBe("abc#def#ghi");
  });

  it("drops inline comments for unquoted values", () => {
    const content = "PONGHUB_SHARED_SECRET=plain-value # comment";
    const value = extractEnvValue(content, "PONGHUB_SHARED_SECRET");
    expect(value).toBe("plain-value");
  });

  it("handles values with spaces when quoted", () => {
    const content = "PONGHUB_SHARED_SECRET=\"value with spaces !@#$%^&*()\"";
    const value = extractEnvValue(content, "PONGHUB_SHARED_SECRET");
    expect(value).toBe("value with spaces !@#$%^&*()");
  });

  it("parses quoted values with trailing comments", () => {
    const content = "PONGHUB_SHARED_SECRET=\"quoted-value\" # trailing comment";
    const value = extractEnvValue(content, "PONGHUB_SHARED_SECRET");
    expect(value).toBe("quoted-value");
  });
});
describe("databaseUrl (#351)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads DATABASE_URL, trimmed", () => {
    vi.stubEnv("DATABASE_URL", " postgres://u:p@db:5432/x ");
    expect(databaseUrl()).toBe("postgres://u:p@db:5432/x");
  });

  it("is null when DATABASE_URL is unset or blank, as in production until #350", () => {
    vi.stubEnv("DATABASE_URL", "");
    expect(databaseUrl()).toBeNull();
    vi.stubEnv("DATABASE_URL", "   ");
    expect(databaseUrl()).toBeNull();
  });
});
