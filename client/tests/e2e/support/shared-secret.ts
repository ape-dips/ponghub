import { readFileSync } from "node:fs";
import path from "node:path";
import { extractEnvValue } from "../../../lib/env";
import { LOCAL_SHARED_SECRET } from "../../../scripts/worktree-env.mjs";

/**
 * The access code e2e signs in with: PONGHUB_SHARED_SECRET from the environment
 * or .env.local, else the local default scripts/dev.mjs gives the dev server.
 * Sets process.env.PONGHUB_SHARED_SECRET, so tests and servers agree.
 */
export const loadSharedSecret = (): string => {
  const fromEnv = process.env.PONGHUB_SHARED_SECRET?.trim();
  if (fromEnv) {
    return fromEnv;
  }

  const clientDir = path.resolve(__dirname, "..", "..", "..");
  const envPaths = [
    path.resolve(process.cwd(), ".env.local"),
    path.resolve(process.cwd(), "client", ".env.local"),
    path.resolve(clientDir, ".env.local"),
  ];

  for (const envPath of envPaths) {
    try {
      const value = extractEnvValue(readFileSync(envPath, "utf8"), "PONGHUB_SHARED_SECRET");
      if (value) {
        process.env.PONGHUB_SHARED_SECRET = value;
        return value;
      }
    } catch {
      continue;
    }
  }

  process.env.PONGHUB_SHARED_SECRET = LOCAL_SHARED_SECRET;
  return LOCAL_SHARED_SECRET;
};
