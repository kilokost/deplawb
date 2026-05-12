/**
 * UCAN-style delegation tokens.
 *
 * A simplified, deterministic encoding of UCAN v0.10:
 *
 *   payload = { iss, aud, exp, nbf?, att, prf, fct? }
 *
 * Capability strings follow `with` + `can` semantics:
 *   with: deplawb:pkg:<name>
 *   can : publish/major | publish/minor | publish/patch | publish/*
 *
 * Tokens are encoded as a single self-contained JSON object for transport;
 * production deployments will move to UCAN v1.0's JWT envelope once that
 * spec stabilises. For now the wire format is documented in
 * {@link encodeUcan}.
 */
import { sign, verify } from "./keys.js";
import { didToPublicKey } from "./did.js";
import { bytesToBase64, base64ToBytes } from "./encoding.js";

export type Capability = {
  /** resource URI, e.g. `deplawb:pkg:react` */
  with: string;
  /** action verb, e.g. `publish/minor` */
  can: string;
};

export type UcanPayload = {
  /** issuer did:key */
  iss: string;
  /** audience did:key (the delegatee) */
  aud: string;
  /** expiry, unix seconds */
  exp: number;
  /** not-before, unix seconds */
  nbf?: number;
  /** capabilities granted */
  att: Capability[];
  /** parent tokens (base64-encoded UCANs), for chain validation */
  prf: string[];
  /** free-form facts */
  fct?: unknown[];
};

export type Ucan = {
  payload: UcanPayload;
  /** base64 ed25519 signature over `canonicalize(payload)` */
  signature: string;
};

import { canonicalize } from "./ref.js";

/** Issue a fresh UCAN signed by `secretKey`. The issuer DID is taken from the payload. */
export function issueUcan(payload: UcanPayload, secretKey: Uint8Array): Ucan {
  const msg = new TextEncoder().encode(canonicalize(payload));
  const sig = sign(msg, secretKey);
  return { payload, signature: bytesToBase64(sig) };
}

/**
 * Verify the UCAN's signature, expiry, and not-before constraints. Does *not*
 * descend into `prf` chain validation — pass-through to {@link verifyDelegationChain}
 * for that.
 */
export function verifyUcan(token: Ucan, now: number = Math.floor(Date.now() / 1000)): boolean {
  if (now >= token.payload.exp) return false;
  if (token.payload.nbf !== undefined && now < token.payload.nbf) return false;
  try {
    const pk = didToPublicKey(token.payload.iss);
    const msg = new TextEncoder().encode(canonicalize(token.payload));
    return verify(base64ToBytes(token.signature), msg, pk);
  } catch {
    return false;
  }
}

/**
 * Check whether a capability is granted by the token's `att` set, applying
 * the standard implication rules:
 *
 *   publish/major   implies publish/minor and publish/patch
 *   publish/minor   implies publish/patch
 *   publish/*       implies any publish/<x>
 *   *               implies anything
 */
export function hasCapability(token: Ucan, requested: Capability): boolean {
  return token.payload.att.some((granted) =>
    resourceMatches(granted.with, requested.with) && actionImplies(granted.can, requested.can)
  );
}

function resourceMatches(granted: string, requested: string): boolean {
  if (granted === requested) return true;
  if (granted === "*") return true;
  // glob suffix: deplawb:pkg:*
  if (granted.endsWith(":*") && requested.startsWith(granted.slice(0, -1))) return true;
  return false;
}

function actionImplies(granted: string, requested: string): boolean {
  if (granted === requested) return true;
  if (granted === "*") return true;
  // glob suffix: publish/*
  if (granted.endsWith("/*")) {
    const prefix = granted.slice(0, -1);
    return requested.startsWith(prefix);
  }
  if (granted === "publish/major" && (requested === "publish/minor" || requested === "publish/patch")) return true;
  if (granted === "publish/minor" && requested === "publish/patch") return true;
  return false;
}

/** Encode a UCAN as a single-line JSON string. */
export function encodeUcan(t: Ucan): string {
  return JSON.stringify(t);
}

export function decodeUcan(s: string): Ucan {
  const parsed = JSON.parse(s);
  if (!parsed.payload || typeof parsed.signature !== "string") {
    throw new Error("not a UCAN");
  }
  return parsed as Ucan;
}

/**
 * Validate the entire delegation chain — every token in `token.payload.prf`
 * must be a valid UCAN whose audience equals the parent's issuer, ending in
 * a root token signed by the resource owner.
 *
 * Each link in the chain must also grant capabilities that *cover* what the
 * child token re-grants (the principle of attenuation).
 */
export function verifyDelegationChain(
  token: Ucan,
  rootOwnerDid: string,
  now: number = Math.floor(Date.now() / 1000)
): boolean {
  if (!verifyUcan(token, now)) return false;

  if (token.payload.prf.length === 0) {
    // Root token: issuer must be the resource owner.
    return token.payload.iss === rootOwnerDid;
  }

  for (const prf of token.payload.prf) {
    let parent: Ucan;
    try {
      parent = decodeUcan(prf);
    } catch {
      return false;
    }
    // Audience of parent must be issuer of child.
    if (parent.payload.aud !== token.payload.iss) return false;
    // Parent must cover each capability re-granted by child.
    const covers = token.payload.att.every((cap) => hasCapability(parent, cap));
    if (!covers) return false;
    // Recurse into parent's chain.
    if (!verifyDelegationChain(parent, rootOwnerDid, now)) return false;
  }
  return true;
}
