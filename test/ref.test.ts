import { describe, expect, it } from "vitest";
import { generateKeyPair } from "../src/keys.js";
import { publicKeyToDid } from "../src/did.js";
import {
  canonicalize,
  cosign,
  countValidSignatures,
  decodeRefUpdate,
  encodeRefUpdate,
  signRefUpdate,
  verifyRefUpdate,
  type RefUpdatePayload
} from "../src/ref.js";

function makePayload(): RefUpdatePayload {
  return {
    name: "react",
    did: "did:key:z6MkhaXgBZDvotDkL5257faiztiGiC2QtKLGpbnnEGta2doK",
    version: "18.2.0",
    ref: "refs/versions/18.2.0",
    cid: "bafkreib7smnbqfsybiaftgtfsoo5fk6tuuhetw3vbavjmyzlh3a23btsam",
    parent: null,
    ts: 1714914000000
  };
}

describe("canonicalize", () => {
  it("sorts object keys", () => {
    expect(canonicalize({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });
  it("recursively canonicalizes nested objects and arrays", () => {
    expect(canonicalize({ a: [{ y: 2, x: 1 }] })).toBe('{"a":[{"x":1,"y":2}]}');
  });
  it("is deterministic across input ordering", () => {
    const a = canonicalize({ x: 1, y: 2, z: 3 });
    const b = canonicalize({ z: 3, x: 1, y: 2 });
    expect(a).toBe(b);
  });
});

describe("signed ref-updates", () => {
  it("signs and verifies with threshold=1", () => {
    const kp = generateKeyPair();
    const did = publicKeyToDid(kp.publicKey);
    const ref = signRefUpdate(makePayload(), kp.secretKey, did);
    expect(verifyRefUpdate(ref, 1)).toBe(true);
  });

  it("supports cosignatures and meets threshold=2", () => {
    const a = generateKeyPair();
    const b = generateKeyPair();
    const didA = publicKeyToDid(a.publicKey);
    const didB = publicKeyToDid(b.publicKey);
    const signed = signRefUpdate(makePayload(), a.secretKey, didA);
    const cosigned = cosign(signed, b.secretKey, didB);
    expect(cosigned.signatures).toHaveLength(2);
    expect(verifyRefUpdate(cosigned, 2)).toBe(true);
  });

  it("ignores duplicate did entries (no double-counting)", () => {
    const a = generateKeyPair();
    const didA = publicKeyToDid(a.publicKey);
    const signed = signRefUpdate(makePayload(), a.secretKey, didA);
    // Manually add a duplicate signature with the same DID.
    const tampered = {
      ...signed,
      signatures: [...signed.signatures, signed.signatures[0]]
    };
    expect(countValidSignatures(tampered)).toBe(1);
  });

  it("rejects when threshold is not met", () => {
    const kp = generateKeyPair();
    const did = publicKeyToDid(kp.publicKey);
    const ref = signRefUpdate(makePayload(), kp.secretKey, did);
    expect(verifyRefUpdate(ref, 2)).toBe(false);
  });

  it("rejects when payload is mutated post-signing", () => {
    const kp = generateKeyPair();
    const did = publicKeyToDid(kp.publicKey);
    const ref = signRefUpdate(makePayload(), kp.secretKey, did);
    const tampered = {
      ...ref,
      payload: { ...ref.payload, version: "18.2.1" }
    };
    expect(verifyRefUpdate(tampered, 1)).toBe(false);
  });

  it("encodes and decodes as JSON", () => {
    const kp = generateKeyPair();
    const did = publicKeyToDid(kp.publicKey);
    const ref = signRefUpdate(makePayload(), kp.secretKey, did);
    const round = decodeRefUpdate(encodeRefUpdate(ref));
    expect(verifyRefUpdate(round, 1)).toBe(true);
  });
});
