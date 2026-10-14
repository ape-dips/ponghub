import { afterEach, beforeEach, vi } from "vitest";
import { SHARED_SECRET } from "./harness/api";
import { fakeRedisStore } from "./harness/fakeRedis";

vi.mock("@/lib/server/redis", () => import("./harness/fakeRedis"));

beforeEach(() => {
  fakeRedisStore.clear();
  vi.stubEnv("PONGHUB_SHARED_SECRET", SHARED_SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
