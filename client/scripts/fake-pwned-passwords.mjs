// A fake Have I Been Pwned (#358) for the accounts e2e server, so e2e never asks
// the real service. e2e-server.mjs --accounts preloads it into `next start`
// (NODE_OPTIONS=--import): it answers Better Auth's range requests
// (GET https://api.pwnedpasswords.com/range/<5 hex chars>) the way the real API
// does, with E2E_LEAKED_PASSWORD as the only leaked password, and passes every
// other fetch on. tests/integration/harness/pwnedPasswords.ts is the same fake
// for the integration tests.
import { createHash } from "node:crypto";

/** The one password the fake says was in a breach (it is in the real list too). */
// Deliberately invalid (Better Auth refuses it as leaked), so it stays a literal (#398).
export const E2E_LEAKED_PASSWORD = "password1234";

const RANGE_URL = /^https:\/\/api\.pwnedpasswords\.com\/range\/([0-9A-F]{5})$/;
const leaked = createHash("sha1").update(E2E_LEAKED_PASSWORD).digest("hex").toUpperCase();

// Only when preloaded into the server, not when a spec imports the constant.
if (process.env.PONGHUB_FAKE_PWNED_PASSWORDS === "1") {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    const prefix = RANGE_URL.exec(url)?.[1];
    if (!prefix) return realFetch(input, init);
    const lines = ["0018A45C4D1DEF81644B54AB7F969B88D65:0"];
    if (leaked.startsWith(prefix)) lines.push(`${leaked.slice(5)}:52579`);
    return new Response(lines.join("\r\n"), { headers: { "Content-Type": "text/plain" } });
  };
}
