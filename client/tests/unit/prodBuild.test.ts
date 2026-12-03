import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { holdBuild, otherHolders } from "@/scripts/build-holders.mjs";
import { fingerprint, isBuildInput, withDirLock, withSlot } from "@/scripts/prod-build.mjs";

describe("isBuildInput", () => {
  it.each([
    "app/page.tsx",
    "components/ui/button.tsx",
    "lib/server/storage.ts",
    "public/favicon.ico",
    "app/globals.css",
    "next.config.ts",
    "tsconfig.app.json",
    "package.json",
    "pnpm-lock.yaml",
    "postcss.config.mjs",
  ])("counts %s", (file) => {
    expect(isBuildInput(file)).toBe(true);
  });

  it.each([
    "tests/e2e/navigation.spec.ts",
    "tests/unit/elo.test.ts",
    "tests/visual/__screenshots__/desktop-dark/home.png",
    "scripts/seed-local-redis.mjs",
    "THEME.md",
    "docs/notes.md",
    "playwright.config.ts",
    "playwright.visual.config.ts",
    "vitest.config.ts",
    "eslint.config.mjs",
    ".pa11yci.cjs",
  ])("ignores %s", (file) => {
    expect(isBuildInput(file)).toBe(false);
  });
});

describe("fingerprint", () => {
  const files = { "app/page.tsx": "export default 1", "lib/a.ts": "a" };
  const base = { files: Object.keys(files), read: (f: string) => files[f as keyof typeof files], env: {}, extra: [] };

  it("is stable for the same inputs in any order", () => {
    expect(fingerprint(base)).toBe(fingerprint({ ...base, files: [...base.files].reverse() }));
  });

  it("changes when a file's content changes", () => {
    expect(fingerprint({ ...base, read: (f: string) => (f === "lib/a.ts" ? "b" : files[f as keyof typeof files]) })).not.toBe(
      fingerprint(base),
    );
  });

  it("changes when a file is added or deleted", () => {
    expect(fingerprint({ ...base, files: ["app/page.tsx"] })).not.toBe(fingerprint(base));
    expect(fingerprint({ ...base, read: (f: string) => (f === "lib/a.ts" ? null : "export default 1") })).not.toBe(
      fingerprint(base),
    );
  });

  it("changes with NEXT_PUBLIC_ variables, which are inlined into the build", () => {
    expect(fingerprint({ ...base, env: { NEXT_PUBLIC_SCREENSAVER: "1" } })).not.toBe(fingerprint(base));
  });

  it("ignores server-only variables, which are read at runtime", () => {
    expect(fingerprint({ ...base, env: { PONGHUB_KEY_PREFIX: "wt-x:", REDIS_URL: "redis://x" } })).toBe(fingerprint(base));
  });

  it("changes with .env file contents", () => {
    expect(fingerprint({ ...base, extra: [".env.local=NEXT_PUBLIC_X=1"] })).not.toBe(fingerprint(base));
  });
});

describe("locks", () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

  it("withDirLock runs holders one at a time", async () => {
    dir = mkdtempSync(path.join(tmpdir(), "lock-"));
    const lock = path.join(dir, "build.lock");
    const order: string[] = [];
    const holder = (name: string) =>
      withDirLock(lock, async () => {
        order.push(`${name} in`);
        await tick();
        order.push(`${name} out`);
      }, { pollMs: 5 });
    await Promise.all([holder("a"), holder("b")]);
    expect(order).toEqual(["a in", "a out", "b in", "b out"]);
  });

  it("withDirLock takes over a lock whose owner process is gone", async () => {
    dir = mkdtempSync(path.join(tmpdir(), "lock-"));
    const lock = path.join(dir, "build.lock");
    const { mkdirSync, writeFileSync } = await import("node:fs");
    mkdirSync(lock);
    writeFileSync(path.join(lock, "owner"), "999999999");
    await expect(withDirLock(lock, async () => "ran", { pollMs: 5 })).resolves.toBe("ran");
  });

  it("withSlot lets `slots` holders in at once and queues the rest", async () => {
    dir = mkdtempSync(path.join(tmpdir(), "slots-"));
    let running = 0;
    let peak = 0;
    const job = () =>
      withSlot(dir, 2, async () => {
        running++;
        peak = Math.max(peak, running);
        await tick();
        running--;
      }, { pollMs: 5 });
    await Promise.all([job(), job(), job(), job(), job()]);
    expect(peak).toBe(2);
  });
});

describe("build holders", () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("ignores this process's own hold, so a holder can still call ensureBuild", () => {
    dir = mkdtempSync(path.join(tmpdir(), "holders-"));
    const release = holdBuild(dir);
    expect(readdirSync(dir)).toEqual([String(process.pid)]);
    expect(otherHolders(dir)).toEqual([]);
    release();
    expect(readdirSync(dir)).toEqual([]);
  });

  it("doesn't wait for the holder that started this build (PONGHUB_BUILD_PARENT)", () => {
    dir = mkdtempSync(path.join(tmpdir(), "holders-"));
    writeFileSync(path.join(dir, String(process.ppid)), "");
    process.env.PONGHUB_BUILD_PARENT = String(process.ppid);
    try {
      expect(otherHolders(dir)).toEqual([]);
    } finally {
      delete process.env.PONGHUB_BUILD_PARENT;
    }
  });

  it("reports live holders and drops entries of exited processes", () => {
    dir = mkdtempSync(path.join(tmpdir(), "holders-"));
    const parent = process.ppid;
    writeFileSync(path.join(dir, String(parent)), "");
    writeFileSync(path.join(dir, "999999999"), "");
    expect(otherHolders(dir)).toEqual([parent]);
    expect(readdirSync(dir)).toEqual([String(parent)]);
  });
});
