import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { VERCEL_ENV_FILES, vercelEnvFor } from "@/lib/vercelEnv";

const files = (contents: Record<string, string>) => (name: string) => {
  if (!(name in contents)) throw new Error(`ENOENT: ${name}`);
  return contents[name];
};

const both = files({
  ".env.vercel.production": "FEATURE=prod\nMODEL=gpt\n",
  ".env.vercel.preview": "# preview only\nFEATURE=preview\nDAYS=99999\n",
});

describe("vercelEnvFor", () => {
  it("reads the production file on a production deploy", () => {
    expect(vercelEnvFor({ VERCEL_ENV: "production" }, both)).toEqual({ FEATURE: "prod", MODEL: "gpt" });
  });

  it("reads only the preview file on a preview deploy", () => {
    expect(vercelEnvFor({ VERCEL_ENV: "preview" }, both)).toEqual({ FEATURE: "preview", DAYS: "99999" });
  });

  it("reads nothing outside Vercel, so local builds keep using .env.local", () => {
    expect(vercelEnvFor({}, both)).toEqual({});
    expect(vercelEnvFor({ VERCEL_ENV: "development" }, both)).toEqual({});
  });

  it("lets a value set in the Vercel project win over the file", () => {
    expect(vercelEnvFor({ VERCEL_ENV: "production", FEATURE: "dashboard", MODEL: "" }, both)).toEqual({});
  });

  it("treats a missing file as empty", () => {
    expect(vercelEnvFor({ VERCEL_ENV: "preview" }, files({}))).toEqual({});
  });

  it.each(["AZURE_SPEECH_KEY", "KV_REST_API_TOKEN", "PONGHUB_SHARED_SECRET", "DB_PASSWORD", "API_KEY_2"])(
    "refuses %s, which looks like a secret",
    (name) => {
      const read = files({ ".env.vercel.production": `${name}=x\n` });
      expect(() => vercelEnvFor({ VERCEL_ENV: "production" }, read)).toThrow(
        `.env.vercel.production: ${name} looks like a secret. Set it in the Vercel project instead.`,
      );
    },
  );

  it("refuses a URL with credentials in it", () => {
    const read = files({ ".env.vercel.preview": "REDIS_URL=rediss://default:abc@eu1.upstash.io:6379\n" });
    expect(() => vercelEnvFor({ VERCEL_ENV: "preview" }, read)).toThrow(
      ".env.vercel.preview: REDIS_URL has credentials in it. Set it in the Vercel project instead.",
    );
  });
});

describe("the committed files", () => {
  const read = (name: string) => readFileSync(join(__dirname, "../..", name), "utf8");

  it.each(Object.entries(VERCEL_ENV_FILES))("%s (%s) holds no secrets", (vercelEnv) => {
    expect(() => vercelEnvFor({ VERCEL_ENV: vercelEnv }, read)).not.toThrow();
  });

  // Better Auth's base URL (#373): production's links point at ponghub.no; a
  // preview builds them from its own URLs (lib/server/accounts/betterAuthBaseURL.ts).
  it("sets production's BETTER_AUTH_URL to ponghub.no, and none on previews", () => {
    expect(vercelEnvFor({ VERCEL_ENV: "production" }, read).BETTER_AUTH_URL).toBe("https://ponghub.no");
    expect(vercelEnvFor({ VERCEL_ENV: "preview" }, read).BETTER_AUTH_URL).toBeUndefined();
  });

  // next.config.ts `env` only replaces `process.env.NAME` written out in full:
  // a value read as process.env[name] would be missing on Vercel.
  const appCode = ["app", "components", "features", "lib"]
    .flatMap((dir) => readdirSync(join(__dirname, "../..", dir), { recursive: true, encoding: "utf8" }).map((file) => join(dir, file)))
    .filter((file) => /\.tsx?$/.test(file))
    .map(read)
    .join("\n");

  it.each(Object.entries(VERCEL_ENV_FILES))("%s (%s): the app reads every value as process.env.NAME", (vercelEnv) => {
    const names = Object.keys(vercelEnvFor({ VERCEL_ENV: vercelEnv }, read));
    expect(names.filter((name) => !appCode.includes(`process.env.${name}`))).toEqual([]);
  });
});
