import { afterEach, describe, expect, it, vi } from "vitest";
import { requestCodeToken } from "@/components/auth/codeApi";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("requestCodeToken", () => {
  it("posts the trimmed code and returns the token", async () => {
    const fetch = vi.fn(async () => json({ token: "t1" }));
    vi.stubGlobal("fetch", fetch);
    expect(await requestCodeToken("  secret ")).toBe("t1");
    expect(fetch).toHaveBeenCalledWith("/backend/auth/login", expect.objectContaining({ method: "POST", body: JSON.stringify({ code: "secret" }) }));
  });

  it("asks for a code before sending an empty one", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(requestCodeToken("   ")).rejects.toThrow("Enter the access code");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("throws the server's reason, or says the answer was invalid", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "Wrong code" }, 401)));
    await expect(requestCodeToken("nope")).rejects.toThrow("Wrong code");
    vi.stubGlobal("fetch", vi.fn(async () => json({})));
    await expect(requestCodeToken("ok")).rejects.toThrow("Received an invalid response from the server");
  });
});
