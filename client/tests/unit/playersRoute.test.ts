import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@/lib/server/auth", () => ({
  requireAuthToken: vi.fn(),
}));

vi.mock("@/lib/server/services/factory", () => ({
  getServices: vi.fn(),
  invalidateServices: vi.fn(),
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

describe("POST /backend/players name validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 when name exceeds 100 characters", async () => {
    const { POST } = await import("@/app/backend/players/route");
    const longName = "a".repeat(101);
    const response = await POST(makeRequest({ name: longName }));
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("Player name must be 100 characters or less");
  });

  it("returns 400 when trimmed name exceeds 100 characters", async () => {
    const { POST } = await import("@/app/backend/players/route");
    const longName = "  " + "a".repeat(101) + "  ";
    const response = await POST(makeRequest({ name: longName }));
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("Player name must be 100 characters or less");
  });

  it("returns 400 when name is empty", async () => {
    const { POST } = await import("@/app/backend/players/route");
    const response = await POST(makeRequest({ name: "" }));
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("Name must be provided");
  });

  it("returns 400 when name is missing", async () => {
    const { POST } = await import("@/app/backend/players/route");
    const response = await POST(makeRequest({}));
    expect(response.status).toBe(400);
  });

  it("accepts a name of exactly 100 characters", async () => {
    const { getServices, invalidateServices } = await import("@/lib/server/services/factory");
    vi.mocked(getServices).mockResolvedValue({
      playerService: {
        createPlayer: vi.fn().mockResolvedValue({ id: 1, name: "a".repeat(100) }),
      },
    } as never);
    vi.mocked(invalidateServices).mockResolvedValue(undefined);

    const { POST } = await import("@/app/backend/players/route");
    const response = await POST(makeRequest({ name: "a".repeat(100) }));
    expect(response.status).toBe(201);
  });
});
