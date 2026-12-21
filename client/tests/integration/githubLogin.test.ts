import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { browser } from "./harness/accounts";
import { LARS, configureGitHub, connectGitHub, fakeGitHub, signInWithGitHub } from "./harness/github";

// Which GitHub account is connected (#392): GET /backend/auth/me adds `githubLogin`,
// asked of GitHub with the stored access token (Better Auth's accountInfo), so a
// login renamed on GitHub shows up. When GitHub doesn't answer it is null and the
// page says "Connected".

let github: ReturnType<typeof fakeGitHub>;

beforeEach(() => {
  configureGitHub();
  github = fakeGitHub();
});

afterEach(() => github.restore());

type Browser = ReturnType<typeof browser>;
type Me = { signInMethods: string[]; githubLogin: string | null };
const me = async (b: Browser) => (await b.get<Me>("/backend/auth/me")).body;

describe("GET /backend/auth/me githubLogin", () => {
  it("is the login of the GitHub account the account signs in with", async () => {
    const lars = browser();
    await signInWithGitHub(lars);

    expect(await me(lars)).toMatchObject({ signInMethods: ["github"], githubLogin: LARS.login });
  });

  it("is there after connecting GitHub to an account with a password", async () => {
    const nora = browser();
    await nora.signUp();
    expect((await me(nora)).githubLogin).toBeNull();
    await connectGitHub(nora);

    expect(await me(nora)).toMatchObject({ signInMethods: ["password", "github"], githubLogin: LARS.login });
  });

  it("follows a login renamed on GitHub, as the id stays the same", async () => {
    const lars = browser();
    await signInWithGitHub(lars);
    github.set({ user: { ...LARS, login: "lars-renamed" } });

    expect((await me(lars)).githubLogin).toBe("lars-renamed");
  });

  it("is null without a GitHub account, and GitHub isn't asked", async () => {
    const nora = browser();
    await nora.signUp();
    const before = github.profileRequests;

    expect(await me(nora)).toMatchObject({ signInMethods: ["password"], githubLogin: null });
    expect(github.profileRequests).toBe(before);
  });

  it("is null while GitHub refuses the token, with GitHub still listed as a sign-in method", async () => {
    const lars = browser();
    await signInWithGitHub(lars);
    github.set({ profileFailure: 401 });

    expect(await me(lars)).toMatchObject({ signInMethods: ["github"], githubLogin: null });
  });

  it("is null when GitHub doesn't answer in time, instead of making Settings wait", async () => {
    const lars = browser();
    await signInWithGitHub(lars);
    github.set({ profileFailure: "hang" });
    const started = Date.now();

    expect(await me(lars)).toMatchObject({ signInMethods: ["github"], githubLogin: null });
    expect(Date.now() - started).toBeLessThan(5000);
  }, 10_000);

  it("keeps Better Auth's own /account-info off", async () => {
    const lars = browser();
    await signInWithGitHub(lars);

    expect((await lars.get("/backend/auth/account-info")).status).toBe(404);
  });
});
