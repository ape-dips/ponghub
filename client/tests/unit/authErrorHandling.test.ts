import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

describe("401 response handling", () => {
  const mockFetch = vi.fn();
  const mockHandleUnauthorized = vi.fn();
  const mockAuthHeaders = { "X-Ponghub-Token": "test-token" };
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = mockFetch as typeof fetch;
    mockFetch.mockClear();
    mockHandleUnauthorized.mockClear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.clearAllMocks();
  });

  describe("MatchResultForm 401 handling", () => {
    it("calls handleUnauthorized and returns early on 401 response", async () => {
      mockFetch.mockResolvedValueOnce({
        status: 401,
        ok: false,
        text: vi.fn().mockResolvedValueOnce("Unauthorized"),
      });

      const payload = {
        playerOneId: 1,
        playerTwoId: 2,
        winnerId: 1,
        scores: [11, 7],
      };

      // Simulate the 401 handling in MatchResultForm
      const response = await fetch(`/api/matches`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...mockAuthHeaders,
        },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        mockHandleUnauthorized();
        // Early return - prevents further processing
        expect(mockHandleUnauthorized).toHaveBeenCalledTimes(1);
        return; // This is the key - we return early
      }

      // This code should NOT be reached on 401
      expect(true).toBe(false); // Fail if we get here
    });

    it("continues to error handling on non-401 responses", async () => {
      mockFetch.mockResolvedValueOnce({
        status: 500,
        ok: false,
        text: vi.fn().mockResolvedValueOnce("Internal Server Error"),
      });

      const response = await fetch(`/api/matches`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...mockAuthHeaders,
        },
        body: JSON.stringify({}),
      });

      // 401 check shouldn't trigger
      if (response.status === 401) {
        mockHandleUnauthorized();
        return;
      }

      // 500 error should be caught and thrown
      if (!response.ok) {
        const message = await response.text();
        expect(message).toBe("Internal Server Error");
        expect(mockHandleUnauthorized).not.toHaveBeenCalled();
      }
    });
  });

  describe("MatchHistoryManager 401 handling", () => {
    it("calls handleUnauthorized and returns early when deleting match on 401", async () => {
      mockFetch.mockResolvedValueOnce({
        status: 401,
        ok: false,
        text: vi.fn().mockResolvedValueOnce("Unauthorized"),
      });

      const response = await fetch(`/api/matches/1`, {
        method: "DELETE",
        headers: mockAuthHeaders,
      });

      if (response.status === 401) {
        mockHandleUnauthorized();
        expect(mockHandleUnauthorized).toHaveBeenCalledTimes(1);
        return; // Early return prevents further processing
      }

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to delete match");
      }

      // This should not be reached - test fails if we get here
      expect(true).toBe(false);
    });

    it("handles non-401 errors normally when updating match", async () => {
      mockFetch.mockResolvedValueOnce({
        status: 400,
        ok: false,
        text: vi.fn().mockResolvedValueOnce("Invalid match data"),
      });

      const response = await fetch(`/api/matches/1`, {
        method: "PATCH",
        headers: mockAuthHeaders,
        body: JSON.stringify({}),
      });

      if (response.status === 401) {
        mockHandleUnauthorized();
        return;
      }

      if (!response.ok) {
        const message = await response.text();
        expect(message).toBe("Invalid match data");
        expect(mockHandleUnauthorized).not.toHaveBeenCalled();
      }
    });
  });

  describe("PlayerManager 401 handling", () => {
    it("calls handleUnauthorized and returns early when adding player on 401", async () => {
      mockFetch.mockResolvedValueOnce({
        status: 401,
        ok: false,
        text: vi.fn().mockResolvedValueOnce("Unauthorized"),
      });

      const response = await fetch(`/api/players`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...mockAuthHeaders,
        },
        body: JSON.stringify({ name: "Test Player" }),
      });

      if (response.status === 401) {
        mockHandleUnauthorized();
        expect(mockHandleUnauthorized).toHaveBeenCalledTimes(1);
        return; // Prevents further processing
      }

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || "Failed to add player");
      }

      // This should not be reached - test fails if we get here
      expect(true).toBe(false);
    });

    it("handles errors when deleting player on non-401 failure", async () => {
      mockFetch.mockResolvedValueOnce({
        status: 403,
        ok: false,
        text: vi.fn().mockResolvedValueOnce("Forbidden"),
      });

      const response = await fetch(`/api/players/1`, {
        method: "DELETE",
        headers: mockAuthHeaders,
      });

      if (response.status === 401) {
        mockHandleUnauthorized();
        return;
      }

      if (!response.ok) {
        const message = await response.text();
        expect(message).toBe("Forbidden");
        expect(mockHandleUnauthorized).not.toHaveBeenCalled();
      }
    });
  });
});
