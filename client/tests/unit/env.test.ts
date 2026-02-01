import { describe, expect, it } from "vitest";
import { extractEnvValue } from "@/lib/env";

describe("extractEnvValue", () => {
  it("reads quoted secrets with special characters", () => {
    const content = "PONGHUB_SHARED_SECRET='d^sE^#M4hqmu9$P89^Kp504GeVB0SNeYvn$Ktcp4*eHG1PWYe8fvxB5dzRhJqzAh'";
    const value = extractEnvValue(content, "PONGHUB_SHARED_SECRET");
    expect(value).toBe("d^sE^#M4hqmu9$P89^Kp504GeVB0SNeYvn$Ktcp4*eHG1PWYe8fvxB5dzRhJqzAh");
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