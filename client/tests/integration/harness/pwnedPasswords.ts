// A fake Have I Been Pwned (#358) for Better Auth's haveIBeenPwned plugin, which
// asks GET https://api.pwnedpasswords.com/range/<first 5 SHA-1 hex chars> on every
// sign-up, password change and reset and looks for the rest of the hash in the
// answer. setup.ts puts it in front of fetch for every test (nearly all of them
// sign up), and fakeMail()/fakeGitHub() pass its URLs on to it, so no test reaches
// the real service. Only LEAKED_PASSWORD is in its breach list.
import { createHash } from "node:crypto";

const RANGE_URL = /^https:\/\/api\.pwnedpasswords\.com\/range\/([0-9A-F]{5})$/;

/** A password the fake says was in a breach (it is in the real list too). */
// Deliberately invalid (Better Auth refuses it as leaked), so it stays a literal (#398).
export const LEAKED_PASSWORD = "password1234";

const sha1 = (text: string) => createHash("sha1").update(text).digest("hex").toUpperCase();

const state = { down: false, requests: [] as { url: string; headers: Headers }[] };

export const pwnedPasswords = {
  /** Every range request, oldest first: what left the app. */
  get requests() {
    return state.requests;
  },
  /** From now on the service answers 503, as when it is down. */
  goDown() {
    state.down = true;
  },
  reset() {
    state.down = false;
    state.requests = [];
  },
};

/**
 * The range API's answer for a request to it, or null for any other URL. Like
 * the real one with Add-Padding, it lists suffixes with their breach counts and
 * pads with zero counts.
 */
export function answerPwnedPasswords(input: RequestInfo | URL, init?: RequestInit): Response | null {
  const url = input instanceof Request ? input.url : String(input);
  const prefix = RANGE_URL.exec(url)?.[1];
  if (!prefix) return null;
  state.requests.push({ url, headers: new Headers(init?.headers) });
  if (state.down) return new Response("Service Unavailable", { status: 503 });
  const leaked = sha1(LEAKED_PASSWORD);
  const lines = ["0018A45C4D1DEF81644B54AB7F969B88D65:0", "00D4F6E8FA6EECAD2A3AA415EEC418D38EC:2"];
  if (leaked.startsWith(prefix)) lines.push(`${leaked.slice(5)}:52579`);
  return new Response(lines.join("\r\n"), { headers: { "Content-Type": "text/plain" } });
}
