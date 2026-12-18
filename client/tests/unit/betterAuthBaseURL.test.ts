import { describe, expect, it } from "vitest";
import { authBaseURL } from "@/lib/server/accounts/betterAuthBaseURL";

const BRANCH = "ponghub-git-task-373-st-baseurl-ape-dips.vercel.app";
const DEPLOYMENT = "ponghub-k7f2abc-ape-dips.vercel.app";

describe("authBaseURL (#373)", () => {
  it("is BETTER_AUTH_URL in production: email links always point at ponghub.no", () => {
    expect(authBaseURL({ VERCEL_ENV: "production", BETTER_AUTH_URL: "https://ponghub.no", VERCEL_URL: DEPLOYMENT })).toBe(
      "https://ponghub.no",
    );
  });

  it("is BETTER_AUTH_URL locally, as before", () => {
    expect(authBaseURL({ BETTER_AUTH_URL: " http://127.0.0.1:3412 " })).toBe("http://127.0.0.1:3412");
  });

  it("is left to Better Auth when nothing is set", () => {
    expect(authBaseURL({ BETTER_AUTH_URL: " " })).toBeUndefined();
  });

  it("on a preview follows the host the request came to, the branch or the deployment URL, else the deployment", () => {
    expect(authBaseURL({ VERCEL_ENV: "preview", VERCEL_BRANCH_URL: BRANCH, VERCEL_URL: DEPLOYMENT, BETTER_AUTH_URL: "https://old.example" })).toEqual({
      allowedHosts: [BRANCH, DEPLOYMENT],
      fallback: `https://${DEPLOYMENT}`,
      protocol: "https",
    });
  });

  it("on a preview without a branch URL allows only the deployment", () => {
    expect(authBaseURL({ VERCEL_ENV: "preview", VERCEL_URL: DEPLOYMENT })).toEqual({
      allowedHosts: [DEPLOYMENT],
      fallback: `https://${DEPLOYMENT}`,
      protocol: "https",
    });
  });
});
