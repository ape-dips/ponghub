import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NORA, browser, type AuthErrorBody } from "./harness/accounts";
import { createLeague, siteAdmin, signedUp, LARS } from "./harness/leagues";
import { fakeMail } from "./harness/mail";

// The email that tells you your account was deleted (#472), sent from Better
// Auth's afterDelete once the deletion went through.

const SUBJECT = "Your PongHub account was deleted";
const deleteAccount = (who: ReturnType<typeof browser>, password: string) =>
  who.send<AuthErrorBody>("POST", "/backend/auth/delete-user", { password });

let mail: ReturnType<typeof fakeMail>;
const deletions = () => mail.sent.filter((message) => message.subject === SUBJECT);

beforeEach(() => {
  mail = fakeMail();
});
afterEach(() => {
  mail.restore();
  vi.restoreAllMocks();
});

describe("the email after deleting your account", () => {
  it("goes to the deleted account's address, once, and says what happened", async () => {
    const nora = await signedUp(NORA);

    expect((await deleteAccount(nora, NORA.password)).status).toBe(200);

    expect(deletions()).toHaveLength(1);
    const [message] = deletions();
    expect(message.to).toEqual([NORA.email]);
    expect(message.from).toBe("PongHub <noreply@ponghub.no>");
    expect(message.text).toContain("Your PongHub account was deleted on ");
    expect(message.text).toContain("no longer list it");
    expect(message.text).toContain("The matches you played stay in");
    expect(message.text).toContain("/issues");
    expect(message.html).toContain("<a href=");
  });

  it("is not sent when the deletion is refused (wrong password, last league admin)", async () => {
    const nora = await signedUp(NORA);
    expect((await deleteAccount(nora, `${NORA.password}x`)).status).toBe(400);

    const lars = await siteAdmin();
    await createLeague(lars, { name: "Harstad" });
    vi.stubEnv("PONGHUB_SITE_ADMINS", "");
    expect((await deleteAccount(lars, LARS.password)).status).toBe(409);

    expect(deletions()).toEqual([]);
  });

  it("doesn't undo or fail the deletion when the send fails, and logs it", async () => {
    const nora = await signedUp(NORA);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mail.set({ fail: { status: 422, name: "validation_error", message: "The ponghub.no domain is not verified." } });

    const res = await deleteAccount(nora, NORA.password);

    expect(res.status).toBe(200);
    expect((await nora.session()).body.user).toBeNull();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("deleted-account email"), expect.anything());
  });
});
