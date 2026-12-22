// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionNotFreshError, deleteAccount } from "@/components/settings/settingsApi";

// Settings > Privacy deletes the account through Better Auth's deleteUser (#433):
// what it sends, and our copy for each refusal. The endpoint itself is tested in
// tests/integration/deleteAccount.test.ts.

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// One fetch for the whole file: Better Auth's client keeps the fetch it found when it loaded.
const fetchMock = vi.fn<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>();
vi.stubGlobal("fetch", fetchMock);

const answer = (response: Response) => fetchMock.mockResolvedValueOnce(response);
const sent = () => {
  const [input, init] = fetchMock.mock.calls.at(-1)!;
  const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost:3000");
  return { path: url.pathname, method: init?.method, body: JSON.parse(String(init?.body)) as unknown };
};

beforeEach(() => fetchMock.mockReset());

describe("deleteAccount", () => {
  it("sends the password to Better Auth's delete-user", async () => {
    answer(json({ success: true, message: "User deleted" }));

    await deleteAccount("the password");

    expect(sent()).toEqual({ path: "/backend/auth/delete-user", method: "POST", body: { password: "the password" } });
  });

  it("sends no password for an account without one", async () => {
    answer(json({ success: true, message: "User deleted" }));

    await deleteAccount();

    expect(sent().body).toEqual({});
  });

  it.each([
    [json({ code: "INVALID_PASSWORD", message: "Invalid password" }, 400), "Wrong password"],
    [json({ code: "ACCOUNT_STILL_NEEDED", message: "Make someone else admin of Harstad first" }, 409), "Make someone else admin of Harstad first"],
    [json({ code: "UNAUTHORIZED", message: "Unauthorized" }, 401), "You are signed out. Sign in again."],
    [json({ message: "boom" }, 500), "Could not delete the account. Try again."],
  ])("turns a refusal into our copy: %#", async (response, message) => {
    answer(response);

    await expect(deleteAccount("the password")).rejects.toThrow(new Error(message));
  });

  it("throws SessionNotFreshError for a session signed in more than a day ago, so the form asks to sign in again (#455)", async () => {
    answer(json({ code: "SESSION_EXPIRED", message: "Session expired" }, 400));

    const failure = await deleteAccount().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(SessionNotFreshError);
    expect(failure).toHaveProperty("message", "You signed in more than a day ago.");
  });
});
