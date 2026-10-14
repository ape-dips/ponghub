// Shared helpers for the Claude Code hooks in this folder (see settings.json).
// Tools are run as `node <bin>` rather than via pnpm/npx so the hooks behave
// the same on Windows (no .cmd shims, no shell quoting) and Linux.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const projectDir =
  process.env.CLAUDE_PROJECT_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const clientDir = path.join(projectDir, "client");
export const hasDeps = existsSync(path.join(clientDir, "node_modules", "vitest"));

export const BIN = {
  eslint: path.join(clientDir, "node_modules/eslint/bin/eslint.js"),
  tsc: path.join(clientDir, "node_modules/typescript/bin/tsc"),
  vitest: path.join(clientDir, "node_modules/vitest/vitest.mjs"),
};

export const LINTABLE = /\.(ts|tsx|mts|js|mjs|cjs)$/;

export function readHookInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    return {};
  }
}

/** Path relative to client/ (forward slashes), or null if outside it. */
export function clientRelative(file) {
  if (!file) return null;
  const rel = path.relative(clientDir, path.resolve(projectDir, file));
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join("/");
}

/** Runs `node <bin> ...args` in client/ and resolves with { ok, output }. */
export function runNode(bin, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [bin, ...args], {
      cwd: clientDir,
      env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1", CI: "1" },
    });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("close", (code) => resolve({ ok: code === 0, output }));
    child.on("error", (error) => resolve({ ok: false, output: String(error) }));
  });
}

/** Keeps the useful end of long tool output so the agent isn't flooded. */
export function tail(text, maxLines) {
  const lines = text.trimEnd().split(/\r?\n/);
  return lines.length <= maxLines ? lines.join("\n") : ["…", ...lines.slice(-maxLines)].join("\n");
}

const cacheDir = path.join(clientDir, "node_modules", ".cache", "claude-hooks");

export function readState(name, fallback) {
  try {
    return JSON.parse(readFileSync(path.join(cacheDir, `${name}.json`), "utf8"));
  } catch {
    return fallback;
  }
}

export function writeState(name, value) {
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(path.join(cacheDir, `${name}.json`), JSON.stringify(value));
}

/** Prints a message for the agent and exits 2, which feeds it back to Claude. */
export function feedBack(message) {
  process.stderr.write(`${message.trim()}\n`);
  process.exit(2);
}
