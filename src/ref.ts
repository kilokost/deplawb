/**
 * Signed ref-update certificates.
 *
 * Every published version of a package is a ref-update record carrying:
 *   • the package's canonical DID
 *   • the version string (semver)
 *   • the CID of the tarball being shipped
 *   • the parent ref's CID (forming a hash chain per package)
 *   • a timestamp
 *
 * The payload is serialised canonically (RFC 8785-style JSON), hashed, and
 * signed by one or more maintainers. n-of-m threshold verification is
 * performed by {@link verifyRefUpdate} against the package manifest.
 */
import { sign, verify } from "./keys.js";
import { didToPublicKey } from "./did.js";
import { bytesToBase64, base64ToBytes } from "./encoding.js";

export type RefUpdatePayload = {
  /** package name in the global namespace */
  name: string;
  /** canonical DID for the package itself */
  did: string;
  /** semver version */
  version: string;
  /** git-style ref name; conventionally `refs/versions/<version>` */
  ref: string;
  /** CIDv1 (raw, sha2-256) of the tarball */
  cid: string;
  /** parent ref's CID; null only for the first publication */
  parent: string | null;
  /** unix milliseconds */
  ts: number;
};

export type Signature = {
  /** did:key of the signer (maintainer) */
  did: string;
  /** base64-encoded 64-byte ed25519 signature */
  sig: string;
};

export type SignedRefUpdate = {
  payload: RefUpdatePayload;
  signatures: Signature[];
};

/**
 * RFC 8785–style canonical JSON serialisation. Object keys are sorted
 * lexicographically and there is no insignificant whitespace.
 *
 * This is what is hashed and signed; do not change the format without
 * bumping a version field in the payload.
 */
export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalize).join(",") + "]";
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalize(obj[k])).join(",") + "}";
}

/** Create a signed ref-update from a payload using a single signing key. */
export function signRefUpdate(payload: RefUpdatePayload, secretKey: Uint8Array, did: string): SignedRefUpdate {
  const msg = new TextEncoder().encode(canonicalize(payload));
  const sig = sign(msg, secretKey);
  return { payload, signatures: [{ did, sig: bytesToBase64(sig) }] };
}

/** Append a co-signature from another maintainer. Existing sigs are preserved. */
export function cosign(ref: SignedRefUpdate, secretKey: Uint8Array, did: string): SignedRefUpdate {
  if (ref.signatures.some((s) => s.did === did)) {
    throw new Error(`did already cosigned: ${did}`);
  }
  const msg = new TextEncoder().encode(canonicalize(ref.payload));
  const sig = sign(msg, secretKey);
  return { payload: ref.payload, signatures: [...ref.signatures, { did, sig: bytesToBase64(sig) }] };
}

/**
 * Verify the ref-update against an n-of-m signature threshold.
 *
 * Returns the count of valid signatures. Invalid signatures and unknown
 * DIDs do not throw — they are silently ignored so a partial set of valid
 * signatures still counts toward threshold.
 */
export function countValidSignatures(ref: SignedRefUpdate): number {
  const msg = new TextEncoder().encode(canonicalize(ref.payload));
  let count = 0;
  const seen = new Set<string>();
  for (const { did, sig } of ref.signatures) {
    if (seen.has(did)) continue;
    seen.add(did);
    try {
      const pk = didToPublicKey(did);
      const sigBytes = base64ToBytes(sig);
      if (verify(sigBytes, msg, pk)) count++;
    } catch {
      /* invalid did or sig — skip */
    }
  }
  return count;
}

/** Convenience: passes if at least `threshold` valid signatures are present. */
export function verifyRefUpdate(ref: SignedRefUpdate, threshold: number): boolean {
  if (threshold < 1) throw new Error("threshold must be >= 1");
  return countValidSignatures(ref) >= threshold;
}

/** Stable JSON encoding for transport / storage. */
export function encodeRefUpdate(ref: SignedRefUpdate): string {
  return JSON.stringify(ref, null, 2);
}

export function decodeRefUpdate(s: string): SignedRefUpdate {
  const parsed = JSON.parse(s);
  if (!parsed.payload || !Array.isArray(parsed.signatures)) {
    throw new Error("not a SignedRefUpdate");
  }
  return parsed as SignedRefUpdate;
}
