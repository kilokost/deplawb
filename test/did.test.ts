import { describe, expect, it } from "vitest";
import { generateKeyPair } from "../src/keys.js";
import { didToPublicKey, isDidKey, publicKeyToDid, shortDid } from "../src/did.js";
import { hexToBytes } from "../src/encoding.js";

describe("did:key codec (ed25519)", () => {
  it("round-trips a freshly generated key", () => {
    const kp = generateKeyPair();
    const did = publicKeyToDid(kp.publicKey);
    expect(did.startsWith("did:key:z")).toBe(true);
    expect(didToPublicKey(did)).toEqual(kp.publicKey);
  });

  it("frozen regression vector for a fixed public key", () => {
    // Deterministic encoding under multicodec 0xed 0x01 + base58btc.
    // Generated once and frozen here as a regression check.
    const pk = hexToBytes("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
    const did = publicKeyToDid(pk);
    expect(did).toBe("did:key:z6MktwupdmLXVVqTzCw4i46r4uGyosGXRnR3XjN4Zq7oMMsw");
  });

  it("rejects non-did strings", () => {
    expect(isDidKey("not-a-did")).toBe(false);
    expect(isDidKey("did:web:example.com")).toBe(false);
    expect(isDidKey("did:key:abc")).toBe(false);
  });

  it("rejects bad public key lengths", () => {
    expect(() => publicKeyToDid(new Uint8Array(31))).toThrow();
    expect(() => publicKeyToDid(new Uint8Array(33))).toThrow();
  });

  it("shortDid abbreviates long forms", () => {
    const kp = generateKeyPair();
    const did = publicKeyToDid(kp.publicKey);
    const short = shortDid(did);
    expect(short).toMatch(/^did:key:z6Mk.{0,5}…\w{4}$/);
  });
});
