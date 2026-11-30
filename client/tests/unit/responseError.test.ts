import { describe, expect, it } from "vitest";
import { readErrorMessage } from "@/lib/responseError";

const response = (body: string, status = 400) => new Response(body, { status });

describe("readErrorMessage", () => {
  it("reads the error field of a JSON body (#195)", async () => {
    const body = JSON.stringify({ error: "Player name must be 100 characters or less" });
    expect(await readErrorMessage(response(body), "Could not add player")).toBe("Player name must be 100 characters or less");
  });

  it("uses a plain-text body as it is", async () => {
    expect(await readErrorMessage(response("Service unavailable", 503), "Could not add player")).toBe("Service unavailable");
  });

  it("falls back when the body is empty", async () => {
    expect(await readErrorMessage(response(""), "Could not add player")).toBe("Could not add player");
  });

  it("falls back when the JSON has no usable error field", async () => {
    expect(await readErrorMessage(response(JSON.stringify({ error: "  " })), "Could not delete match")).toBe("Could not delete match");
    expect(await readErrorMessage(response(JSON.stringify({ ok: false })), "Could not delete match")).toBe("Could not delete match");
  });
});
