import { describe, expect, it, vi, beforeEach } from "vitest";
// Static imports: vi.mock is hoisted above them, so they get the mocks, and the
// route's cold module load happens at collection, not inside one test's 5s budget
// (it timed out under `pnpm verify`'s parallel load).
import { POST } from "@/app/backend/players/route";
import { withWriteLock } from "@/lib/server/services/factory";

vi.mock("@/lib/server/accounts/permissions", () => ({
  requireRole: vi.fn(),
}));

vi.mock("@/lib/server/services/factory", () => ({
  getServices: vi.fn(),
  withWriteLock: vi.fn(),
}));

vi.mock("@/lib/server/http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/server/http")>();
  return actual;
});

const makeRequest = (body: unknown): Request =>
  new Request("http://localhost/backend/players", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

// What Next passes for a route without dynamic segments.
const noParams = { params: Promise.resolve({}) };

describe("POST /backend/players name validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 when name exceeds 100 characters", async () => {
    const longName = "a".repeat(101);
    const response = await POST(makeRequest({ name: longName }), noParams);
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("Player name must be 100 characters or less");
  });

  it("returns 400 when trimmed name exceeds 100 characters", async () => {
    const longName = "  " + "a".repeat(101) + "  ";
    const response = await POST(makeRequest({ name: longName }), noParams);
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("Player name must be 100 characters or less");
  });

  it("returns 400 when name is empty", async () => {
    const response = await POST(makeRequest({ name: "" }), noParams);
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("Name must be provided");
  });

  it("returns 400 when name is missing", async () => {
    const response = await POST(makeRequest({}), noParams);
    expect(response.status).toBe(400);
  });

  it("accepts a name of exactly 100 characters", async () => {
    const services = {
      playerService: {
        createPlayer: vi.fn().mockResolvedValue({ id: 1, name: "a".repeat(100) }),
      },
    };
    vi.mocked(withWriteLock).mockImplementation((write) => write(services as never));

    const response = await POST(makeRequest({ name: "a".repeat(100) }), noParams);
    expect(response.status).toBe(201);
  });
});
