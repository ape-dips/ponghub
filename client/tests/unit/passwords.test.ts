import { describe, expect, it } from "vitest";
import {
  ARGON2ID_POLICY,
  MAX_PASSWORD_LENGTH,
  SCRYPT_POLICY,
  hashPassword,
  verifyPassword,
  type HashPolicy,
} from "@/lib/server/accounts/passwords";

// Cheap parameters keep the suite fast; the format and checks are the same.
const FAST_ARGON2: HashPolicy = { algorithm: "argon2id", memory: 256, passes: 2, parallelism: 1 };
const FAST_SCRYPT: HashPolicy = { algorithm: "scrypt", ln: 10, r: 8, p: 1 };
// A valid-looking 16-byte salt and 32-byte hash, so only the part under test is wrong.
const SALT = "c2FsdHNhbHRzYWx0c2FsdA";
const HASH = "A".repeat(43);

describe("password hashing policy", () => {
  it("defaults to the OWASP Argon2id baseline: 19 MiB, 2 passes, 1 lane", () => {
    expect(ARGON2ID_POLICY).toEqual({ algorithm: "argon2id", memory: 19456, passes: 2, parallelism: 1 });
  });

  it("falls back to the OWASP scrypt baseline: N=2^17, r=8, p=1", () => {
    expect(SCRYPT_POLICY).toEqual({ algorithm: "scrypt", ln: 17, r: 8, p: 1 });
  });

  it("hashes with the default policy", async () => {
    const stored = await hashPassword("correct horse battery staple");
    expect(stored).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
    expect(await verifyPassword("correct horse battery staple", stored)).toEqual({ ok: true, needsRehash: false });
  });
});

describe.each([
  ["argon2id", FAST_ARGON2, /^\$argon2id\$v=19\$m=256,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/],
  ["scrypt", FAST_SCRYPT, /^\$scrypt\$ln=10,r=8,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/],
] as const)("%s", (_name, policy, format) => {
  it("stores a PHC string with its parameters, salt and hash, never the password", async () => {
    const stored = await hashPassword("hunter2hunter2", policy);
    expect(stored).toMatch(format);
    expect(stored).not.toContain("hunter2");
  });

  it("uses a fresh salt every time", async () => {
    const [a, b] = await Promise.all([hashPassword("same password", policy), hashPassword("same password", policy)]);
    expect(a).not.toBe(b);
  });

  it("accepts the right password", async () => {
    const stored = await hashPassword("hunter2hunter2", policy);
    expect(await verifyPassword("hunter2hunter2", stored, policy)).toEqual({ ok: true, needsRehash: false });
  });

  it("rejects a wrong password", async () => {
    const stored = await hashPassword("hunter2hunter2", policy);
    expect(await verifyPassword("hunter2hunter3", stored, policy)).toEqual({ ok: false, needsRehash: false });
  });
});

describe("verifying", () => {
  it("treats passwords that differ only in Unicode composition as the same (NFKC)", async () => {
    const composed = "Påssord-123"; // å as one code point
    const decomposed = "Påssord-123"; // a + combining ring
    expect(composed).not.toBe(decomposed);
    const stored = await hashPassword(composed, FAST_ARGON2);
    expect(await verifyPassword(decomposed, stored, FAST_ARGON2)).toEqual({ ok: true, needsRehash: false });
  });

  it("asks for a rehash when the stored hash used older parameters", async () => {
    const stored = await hashPassword("hunter2hunter2", FAST_ARGON2);
    const stronger: HashPolicy = { ...FAST_ARGON2, memory: 512 };
    expect(await verifyPassword("hunter2hunter2", stored, stronger)).toEqual({ ok: true, needsRehash: true });
  });

  it("asks for a rehash when the stored hash used the other algorithm", async () => {
    const stored = await hashPassword("hunter2hunter2", FAST_SCRYPT);
    expect(await verifyPassword("hunter2hunter2", stored, FAST_ARGON2)).toEqual({ ok: true, needsRehash: true });
  });

  it("never asks for a rehash after a wrong password", async () => {
    const stored = await hashPassword("hunter2hunter2", FAST_SCRYPT);
    expect(await verifyPassword("wrong", stored, FAST_ARGON2)).toEqual({ ok: false, needsRehash: false });
  });

  it.each([
    "",
    "plaintext",
    `$argon2i$v=19$m=256,t=2,p=1$${SALT}$${HASH}`,
    `$argon2id$v=16$m=256,t=2,p=1$${SALT}$${HASH}`,
    `$argon2id$v=19$m=999999999,t=2,p=1$${SALT}$${HASH}`,
    `$argon2id$v=19$m=256,t=2,p=1$${SALT}$aGFzaA`,
    `$scrypt$ln=40,r=8,p=1$${SALT}$${HASH}`,
    `$scrypt$ln=10,r=8$${SALT}$${HASH}`,
    "$bcrypt$whatever",
  ])("rejects a malformed or unsupported stored hash %j without computing anything huge", async (stored) => {
    expect(await verifyPassword("hunter2hunter2", stored, FAST_ARGON2)).toEqual({ ok: false, needsRehash: false });
  });

  it("refuses to hash a password over the length limit", async () => {
    await expect(hashPassword("x".repeat(MAX_PASSWORD_LENGTH + 1), FAST_ARGON2)).rejects.toThrow(
      `Passwords can be at most ${MAX_PASSWORD_LENGTH} characters`,
    );
  });

  it("rejects an over-long password without hashing it", async () => {
    const stored = await hashPassword("hunter2hunter2", FAST_ARGON2);
    expect(await verifyPassword("x".repeat(MAX_PASSWORD_LENGTH + 1), stored, FAST_ARGON2)).toEqual({
      ok: false,
      needsRehash: false,
    });
  });
});
