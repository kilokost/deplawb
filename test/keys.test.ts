import { describe, expect, it } from "vitest";
import { generateKeyPair, publicKeyFromSecret, sign, verify } from "../src/keys.js";

describe("ed25519 keys", () => {
  it("generates 32-byte secret + 32-byte public keys", () => {
    const kp = generateKeyPair();
    expect(kp.secretKey).toHaveLength(32);
    expect(kp.publicKey).toHaveLength(32);
  });

  it("derives the same public key from the same secret deterministically", () => {
    const kp = generateKeyPair();
    const pk = publicKeyFromSecret(kp.secretKey);
    expect(pk).toEqual(kp.publicKey);
  });

  it("signs and verifies a message", () => {
    const kp = generateKeyPair();
    const msg = new TextEncoder().encode("hello deplawb");
    const sig = sign(msg, kp.secretKey);
    expect(sig).toHaveLength(64);
    expect(verify(sig, msg, kp.publicKey)).toBe(true);
  });

  it("rejects a tampered message", () => {
    const kp = generateKeyPair();
    const msg = new TextEncoder().encode("hello deplawb");
    const sig = sign(msg, kp.secretKey);
    const bad = new TextEncoder().encode("hello deplawbX");
    expect(verify(sig, bad, kp.publicKey)).toBe(false);
  });

  it("rejects a signature from a different key", () => {
    const kp = generateKeyPair();
    const other = generateKeyPair();
    const msg = new TextEncoder().encode("hello");
    const sig = sign(msg, kp.secretKey);
    expect(verify(sig, msg, other.publicKey)).toBe(false);
  });

  it("rejects malformed signatures and keys without throwing", () => {
    expect(verify(new Uint8Array(10), new Uint8Array(1), new Uint8Array(32))).toBe(false);
  });
});
