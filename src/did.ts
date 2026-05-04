/**
 * did:key codec for Ed25519, per W3C CCG did-method-key v0.7.
 *
 *   did:key:z<base58btc(0xed 0x01 ‖ publicKey)>
 *
 * The 0xed 0x01 prefix is the unsigned-varint multicodec for "ed25519-pub".
 * Base encoding is multibase 'z' = base58btc.
 *
 * Specification:
 *   https://w3c-ccg.github.io/did-method-key/#ed25519-x25519
 */
import { base58btc } from "multiformats/bases/base58";

/** Multicodec varint for ed25519-pub (0xed = 237). */
export const ED25519_PUB_MULTICODEC = new Uint8Array([0xed, 0x01]);

const DID_KEY_PREFIX = "did:key:";

/** Encode a raw 32-byte Ed25519 public key as a `did:key:z…` string. */
export function publicKeyToDid(publicKey: Uint8Array): string {
  if (publicKey.length !== 32) {
    throw new Error(`ed25519 public key must be 32 bytes (got ${publicKey.length})`);
  }
  const buf = new Uint8Array(ED25519_PUB_MULTICODEC.length + publicKey.length);
  buf.set(ED25519_PUB_MULTICODEC, 0);
  buf.set(publicKey, ED25519_PUB_MULTICODEC.length);
  return DID_KEY_PREFIX + base58btc.encode(buf);
}

/** Decode a `did:key:z…` string to a raw 32-byte Ed25519 public key. */
export function didToPublicKey(did: string): Uint8Array {
  if (!did.startsWith(DID_KEY_PREFIX)) {
    throw new Error(`not a did:key — got ${did.slice(0, 20)}…`);
  }
  const mb = did.slice(DID_KEY_PREFIX.length);
  if (!mb.startsWith("z")) {
    throw new Error(`did:key must use multibase z (base58btc), got ${mb[0]}`);
  }
  const decoded = base58btc.decode(mb);
  if (decoded.length !== ED25519_PUB_MULTICODEC.length + 32) {
    throw new Error(`unexpected did:key payload length ${decoded.length}`);
  }
  if (decoded[0] !== ED25519_PUB_MULTICODEC[0] || decoded[1] !== ED25519_PUB_MULTICODEC[1]) {
    throw new Error(`did:key is not ed25519-pub (multicodec mismatch)`);
  }
  return decoded.slice(ED25519_PUB_MULTICODEC.length);
}

/** Returns true if the string is a syntactically valid ed25519 did:key. */
export function isDidKey(s: string): boolean {
  try {
    didToPublicKey(s);
    return true;
  } catch {
    return false;
  }
}

/** Render a shortened form: `did:key:z6Mk…abcd` */
export function shortDid(did: string, headChars = 8, tailChars = 4): string {
  if (did.length <= DID_KEY_PREFIX.length + headChars + tailChars + 1) return did;
  const body = did.slice(DID_KEY_PREFIX.length);
  return DID_KEY_PREFIX + body.slice(0, headChars) + "…" + body.slice(-tailChars);
}
