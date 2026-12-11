import { parseEnv } from "node:util";

/**
 * Non-secret settings for Vercel deploys, committed so anyone can change them
 * with a PR instead of needing access to the Vercel project. next.config.ts
 * builds the file for the deploy's VERCEL_ENV into the app (`env`). Local
 * builds (VERCEL_ENV unset) read neither and keep using .env.local.
 */
export const VERCEL_ENV_FILES: Readonly<Record<string, string>> = {
  production: ".env.vercel.production",
  preview: ".env.vercel.preview",
};

const SECRET_NAME = /(^|_)(KEY|TOKEN|SECRET|PASSWORD)(_|$)/;
const URL_WITH_CREDENTIALS = /:\/\/[^/\s@]+@/;

/**
 * The values from this deploy's file that the Vercel project doesn't set
 * itself: a value set there (even empty) wins, so secrets and temporary
 * overrides stay in the project. Throws on anything that looks like a secret,
 * so a slip fails the unit tests (which read the committed files) and the build.
 */
export function vercelEnvFor(
  env: Readonly<Record<string, string | undefined>>,
  read: (file: string) => string,
): Record<string, string> {
  const file = env.VERCEL_ENV ? VERCEL_ENV_FILES[env.VERCEL_ENV] : undefined;
  if (!file) return {};

  let content: string;
  try {
    content = read(file);
  } catch {
    return {};
  }

  const values: Record<string, string> = {};
  for (const [name, value = ""] of Object.entries(parseEnv(content))) {
    if (SECRET_NAME.test(name)) {
      throw new Error(`${file}: ${name} looks like a secret. Set it in the Vercel project instead.`);
    }
    if (URL_WITH_CREDENTIALS.test(value)) {
      throw new Error(`${file}: ${name} has credentials in it. Set it in the Vercel project instead.`);
    }
    if (env[name] === undefined) values[name] = value;
  }
  return values;
}
