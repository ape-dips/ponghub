import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { constants, tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { localWorkers, lowerPriority, vitestPool, vitestWorkers } from "@/scripts/local-load.mjs";
import { endTree, playwrightArgs, withBrowserSlot } from "@/scripts/run-playwright.mjs";

describe("playwrightArgs", () => {
  it("drops the -- pnpm passes through, so `pnpm test:e2e -- <spec>` runs only that spec", () => {
    expect(playwrightArgs(["test", "--", "tests/e2e/security-headers.spec.ts"])).toEqual([
      "test",
      "tests/e2e/security-headers.spec.ts",
    ]);
  });

  it("drops a leading --", () => {
    expect(playwrightArgs(["--", "test", "-c", "playwright.layout.config.ts"])).toEqual([
      "test",
      "-c",
      "playwright.layout.config.ts",
    ]);
  });

  it("drops only the first --", () => {
    expect(playwrightArgs(["test", "-c", "playwright.accounts.config.ts", "--", "a.spec.ts", "--", "b"])).toEqual([
      "test",
      "-c",
      "playwright.accounts.config.ts",
      "a.spec.ts",
      "--",
      "b",
    ]);
  });

  it("leaves arguments without -- alone", () => {
    expect(playwrightArgs(["test", "--ui"])).toEqual(["test", "--ui"]);
  });
});

describe("localWorkers", () => {
  it("is 2 locally by default", () => {
    expect(localWorkers({})).toBe(2);
  });

  it("takes PONGHUB_LOCAL_WORKERS", () => {
    expect(localWorkers({ PONGHUB_LOCAL_WORKERS: "3" })).toBe(3);
  });

  it.each(["0", "-1", "two", ""])("ignores PONGHUB_LOCAL_WORKERS=%j", (value) => {
    expect(localWorkers({ PONGHUB_LOCAL_WORKERS: value })).toBe(2);
  });

  it("leaves CI to the config", () => {
    expect(localWorkers({ CI: "true", PONGHUB_LOCAL_WORKERS: "3" })).toBeUndefined();
  });
});

describe("vitestWorkers", () => {
  it("is 6 locally by default (#407: a thread per core peaked at 8.8 GB)", () => {
    expect(vitestWorkers({})).toBe(6);
  });

  it("takes PONGHUB_VITEST_WORKERS", () => {
    expect(vitestWorkers({ PONGHUB_VITEST_WORKERS: "10" })).toBe(10);
  });

  it.each(["0", "-1", "six", ""])("ignores PONGHUB_VITEST_WORKERS=%j", (value) => {
    expect(vitestWorkers({ PONGHUB_VITEST_WORKERS: value })).toBe(6);
  });

  it("leaves CI to Vitest's default", () => {
    expect(vitestWorkers({ CI: "true", PONGHUB_VITEST_WORKERS: "3" })).toBeUndefined();
  });
});

describe("vitestPool", () => {
  it("is worker threads locally, for speed (12s instead of 60s on Windows)", () => {
    expect(vitestPool({})).toEqual({ pool: "threads", execArgv: [] });
  });

  it("is forks without wasm code GC in CI (Node 24's V8 crashes on PGlite's wasm, nodejs/node#66366)", () => {
    expect(vitestPool({ CI: "true" })).toEqual({ pool: "forks", execArgv: ["--no-wasm-code-gc"] });
  });
});

describe("lowerPriority", () => {
  const recorder = () => {
    const calls: [number, number][] = [];
    return { calls, set: (pid: number, priority: number) => void calls.push([pid, priority]) };
  };

  it("sets the process to below normal", () => {
    const { calls, set } = recorder();
    expect(lowerPriority(0, {}, set)).toBe(true);
    expect(calls).toEqual([[0, constants.priority.PRIORITY_BELOW_NORMAL]]);
  });

  it("can lower another process", () => {
    const { calls, set } = recorder();
    lowerPriority(4321, {}, set);
    expect(calls).toEqual([[4321, constants.priority.PRIORITY_BELOW_NORMAL]]);
  });

  it.each([{ PONGHUB_PRIORITY: "normal" }, { CI: "true" }])("does nothing with %j", (env) => {
    const { calls, set } = recorder();
    expect(lowerPriority(0, env, set)).toBe(false);
    expect(calls).toEqual([]);
  });

  it("carries on when the OS refuses", () => {
    const refuse = () => {
      throw new Error("EACCES");
    };
    expect(lowerPriority(0, {}, refuse)).toBe(false);
  });
});

describe("withBrowserSlot", () => {
  let root = "";
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it("runs one at a time and marks the slot as held for nested runs", async () => {
    root = mkdtempSync(path.join(tmpdir(), "ponghub-browser-"));
    const env: Record<string, string | undefined> = {};
    const events: string[] = [];
    let release = () => {};
    const first = withBrowserSlot(
      async () => {
        events.push(`first holds: ${env.PONGHUB_BROWSER_SLOT}`);
        // verify runs Playwright inside its slot: a nested run must not wait for itself.
        await withBrowserSlot(async () => events.push("nested ran"), { root, env, slots: 1 });
        await new Promise<void>((resolve) => (release = resolve));
        events.push("first done");
      },
      { root, env, slots: 1 },
    );
    const otherEnv: Record<string, string | undefined> = {};
    const second = withBrowserSlot(async () => events.push("second ran"), {
      root,
      env: otherEnv,
      slots: 1,
      pollMs: 20,
      onWait: () => events.push("second waits"),
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    release();
    await Promise.all([first, second]);
    expect(events).toEqual(["first holds: held", "nested ran", "second waits", "first done", "second ran"]);
    expect(env.PONGHUB_BROWSER_SLOT).toBeUndefined();
  });

  it("doesn't queue in CI", async () => {
    root = mkdtempSync(path.join(tmpdir(), "ponghub-browser-"));
    const env = { CI: "true" };
    const order: string[] = [];
    await Promise.all([
      withBrowserSlot(async () => {
        order.push("a start");
        await new Promise((resolve) => setTimeout(resolve, 50));
        order.push("a end");
      }, { root, env, slots: 1 }),
      withBrowserSlot(async () => order.push("b"), { root, env, slots: 1 }),
    ]);
    expect(order).toEqual(["a start", "b", "a end"]);
  });
});

describe("endTree", () => {
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };

  it("ends the child and the processes it started", async () => {
    // A child that starts a grandchild (like Playwright starting browsers) and prints its pid.
    const grandchild = `require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" })`;
    const script = `const g = ${grandchild}; console.log(g.pid); setInterval(() => {}, 1000);`;
    const child = spawn(process.execPath, ["-e", script], {
      stdio: ["ignore", "pipe", "ignore"],
      detached: process.platform !== "win32",
    });
    const grandchildPid = await new Promise<number>((resolve) =>
      child.stdout.once("data", (data: Buffer) => resolve(Number(String(data).trim()))),
    );
    expect(alive(grandchildPid)).toBe(true);

    endTree(child);

    const deadline = Date.now() + 20_000;
    while ((alive(grandchildPid) || alive(child.pid!)) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(alive(grandchildPid)).toBe(false);
    expect(alive(child.pid!)).toBe(false);
  }, 40_000); // Starting processes and taskkill take seconds on a loaded Windows machine.
});
