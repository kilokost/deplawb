/**
 * Ed25519 key operations.
 *
 * Wraps @noble/curves/ed25519. Keys are kept as raw 32-byte secret keys and
 * 32-byte public keys throughout the codebase — encoding to did:key happens
 * in {@link ./did} only when a caller needs the canonical string form.
 */
import { ed25519 } from "@noble/curves/ed25519";
import { randomBytes } from "@noble/hashes/utils";

export type Ed25519KeyPair = {
  /** raw 32-byte secret key (RFC 8032) */
  secretKey: Uint8Array;
  /** raw 32-byte public key */
  publicKey: Uint8Array;
};

/** Generate a fresh Ed25519 keypair from a CSPRNG. */
export function generateKeyPair(): Ed25519KeyPair {
  const secretKey = randomBytes(32);
  const publicKey = ed25519.getPublicKey(secretKey);
  return { secretKey, publicKey };
}

/** Derive a public key from a raw 32-byte secret key. */
export function publicKeyFromSecret(secretKey: Uint8Array): Uint8Array {
  assertLen(secretKey, 32, "secretKey");
  return ed25519.getPublicKey(secretKey);
}

/** Sign an arbitrary byte message with the given secret key. */
export function sign(message: Uint8Array, secretKey: Uint8Array): Uint8Array {
  assertLen(secretKey, 32, "secretKey");
  return ed25519.sign(message, secretKey);
}

/** Verify a signature against a public key. Returns `false` on any failure. */
export function verify(signature: Uint8Array, message: Uint8Array, publicKey: Uint8Array): boolean {
  try {
    assertLen(publicKey, 32, "publicKey");
    if (signature.length !== 64) return false;
    return ed25519.verify(signature, message, publicKey);
  } catch {
    return false;
  }
}

function assertLen(b: Uint8Array, n: number, label: string): void {
  if (b.length !== n) throw new Error(`${label} must be ${n} bytes (got ${b.length})`);
}
