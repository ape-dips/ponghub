import "server-only";

import crypto from "node:crypto";
import { BadRequestError, ServerError } from "@/lib/server/errors";

// Password hashing (#257). Argon2id from node:crypto (Node 24.7+), scrypt where
// that's missing. Both are memory-hard hashes, so they're already as safe against
// quantum computers as anything else: Grover's algorithm only square-roots a
// brute force, which these costs absorb. Hashes are PHC strings that record
// their own parameters, so raising the cost upgrades each hash at its next sign-in.

export type HashPolicy =
  | { algorithm: "argon2id"; memory: number; passes: number; parallelism: number }
  | { algorithm: "scrypt"; ln: number; r: number; p: number };

/** OWASP's baseline for Argon2id: 19 MiB, 2 passes, 1 lane. */
export const ARGON2ID_POLICY: HashPolicy = Object.freeze({ algorithm: "argon2id", memory: 19456, passes: 2, parallelism: 1 });
/** OWASP's baseline for scrypt: N=2^17, r=8, p=1. */
export const SCRYPT_POLICY: HashPolicy = Object.freeze({ algorithm: "scrypt", ln: 17, r: 8, p: 1 });

/** Longer passwords are refused before hashing, so nobody can make the server hash megabytes. */
export const MAX_PASSWORD_LENGTH = 1024;

export type PasswordCheck = { ok: boolean; needsRehash: boolean };

const SALT_BYTES = 16;
const HASH_BYTES = 32;
const ARGON2_VERSION = 19;
const REJECTED: PasswordCheck = Object.freeze({ ok: false, needsRehash: false });

const hasArgon2 = typeof crypto.argon2 === "function";

/** The policy new hashes use on this runtime. */
export function defaultPolicy(): HashPolicy {
  return hasArgon2 ? ARGON2ID_POLICY : SCRYPT_POLICY;
}

export async function hashPassword(password: string, policy: HashPolicy = defaultPolicy()): Promise<string> {
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new BadRequestError(`Passwords can be at most ${MAX_PASSWORD_LENGTH} characters`);
  }
  const salt = crypto.randomBytes(SALT_BYTES);
  const hash = await derive(password, salt, policy, HASH_BYTES);
  return encode(policy, salt, hash);
}

/**
 * Checks `password` against a stored hash in constant time. `needsRehash` is true
 * when it matched but was hashed with another algorithm or parameters than `policy`:
 * save a fresh `hashPassword()` then. Anything malformed or unsupported just fails.
 */
export async function verifyPassword(
  password: string,
  stored: string,
  policy: HashPolicy = defaultPolicy(),
): Promise<PasswordCheck> {
  if (password.length > MAX_PASSWORD_LENGTH) return REJECTED;
  const parsed = parse(stored);
  if (!parsed) return REJECTED;
  const actual = await derive(password, parsed.salt, parsed.policy, parsed.hash.length);
  if (!crypto.timingSafeEqual(actual, parsed.hash)) return REJECTED;
  const current = samePolicy(parsed.policy, policy) && parsed.hash.length === HASH_BYTES;
  return { ok: true, needsRehash: !current };
}

function derive(password: string, salt: Buffer, policy: HashPolicy, length: number): Promise<Buffer> {
  // NFKC, as NIST SP 800-63B recommends: the same password typed on another keyboard still matches.
  const message = password.normalize("NFKC");
  return new Promise((resolve, reject) => {
    const done = (error: Error | null, key: Buffer) => (error ? reject(error) : resolve(key));
    if (policy.algorithm === "argon2id") {
      if (!hasArgon2) {
        reject(new ServerError("This password was hashed with Argon2id, which needs Node 24.7 or later"));
        return;
      }
      const { memory, passes, parallelism } = policy;
      crypto.argon2("argon2id", { message, nonce: salt, memory, passes, parallelism, tagLength: length }, done);
    } else {
      const N = 2 ** policy.ln;
      // Node caps scrypt at 32 MiB by default; N=2^17, r=8 needs 128 MiB.
      crypto.scrypt(message, salt, length, { N, r: policy.r, p: policy.p, maxmem: 256 * N * policy.r }, done);
    }
  });
}

const b64 = (bytes: Buffer) => bytes.toString("base64").replace(/=+$/, "");

function encode(policy: HashPolicy, salt: Buffer, hash: Buffer): string {
  const params = policy.algorithm === "argon2id"
    ? `v=${ARGON2_VERSION}$m=${policy.memory},t=${policy.passes},p=${policy.parallelism}`
    : `ln=${policy.ln},r=${policy.r},p=${policy.p}`;
  return `$${policy.algorithm}$${params}$${b64(salt)}$${b64(hash)}`;
}

const B64 = "([A-Za-z0-9+/]+)";
const ARGON2_HASH = new RegExp(`^\\$argon2id\\$v=${ARGON2_VERSION}\\$m=(\\d+),t=(\\d+),p=(\\d+)\\$${B64}\\$${B64}$`);
const SCRYPT_HASH = new RegExp(`^\\$scrypt\\$ln=(\\d+),r=(\\d+),p=(\\d+)\\$${B64}\\$${B64}$`);

const within = (value: number, min: number, max: number) => Number.isSafeInteger(value) && value >= min && value <= max;

// Bounds keep a corrupt or planted hash from making one sign-in allocate gigabytes.
function parse(stored: string): { policy: HashPolicy; salt: Buffer; hash: Buffer } | null {
  let policy: HashPolicy;
  let match = ARGON2_HASH.exec(stored);
  if (match) {
    const [memory, passes, parallelism] = match.slice(1, 4).map(Number);
    if (!within(parallelism, 1, 16) || !within(memory, 8 * parallelism, 262_144) || !within(passes, 1, 10)) return null;
    policy = { algorithm: "argon2id", memory, passes, parallelism };
  } else {
    match = SCRYPT_HASH.exec(stored);
    if (!match) return null;
    const [ln, r, p] = match.slice(1, 4).map(Number);
    if (!within(ln, 1, 20) || !within(r, 1, 32) || !within(p, 1, 16)) return null;
    policy = { algorithm: "scrypt", ln, r, p };
  }
  const salt = Buffer.from(match[4], "base64");
  const hash = Buffer.from(match[5], "base64");
  if (salt.length < 8 || hash.length < 16 || hash.length > 64) return null;
  return { policy, salt, hash };
}

function samePolicy(a: HashPolicy, b: HashPolicy): boolean {
  if (a.algorithm === "argon2id" && b.algorithm === "argon2id") {
    return a.memory === b.memory && a.passes === b.passes && a.parallelism === b.parallelism;
  }
  if (a.algorithm === "scrypt" && b.algorithm === "scrypt") {
    return a.ln === b.ln && a.r === b.r && a.p === b.p;
  }
  return false;
}
